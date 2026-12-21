import {
  accountSettingsPath,
  passwordLength,
  socialProviderSchema,
} from "@probu/contracts";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import {
  addOAuthServerContext,
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
  getOAuthState,
} from "better-auth/api";
import { z } from "zod";
import { eq } from "drizzle-orm";

import type { createDatabase } from "../db/client.js";
import * as schema from "../db/schema/auth.js";
import type { AuthMail } from "./email.js";

type Provider = { clientId: string; clientSecret: string };
type AuthConfig = {
  origin: string;
  webOrigin?: string;
  secret: string;
  google?: Provider;
  github?: Provider;
  mail?: AuthMail;
};

export const vaultReauthReturn = "/vault-reauthenticated";
const vaultReauthIntent = z.object({
  kind: z.literal("vault-reauth"),
  provider: socialProviderSchema,
  sessionId: z.string(),
  userId: z.string(),
});

export const accountChangeWindowMs = 10 * 60 * 1000;

export function isRecentAuthentication(createdAt: Date) {
  return Date.now() - createdAt.getTime() < accountChangeWindowMs;
}

const linkIntent = z.object({
  provider: socialProviderSchema,
  sessionId: z.string(),
});
const linkRequest = z.strictObject({
  provider: socialProviderSchema,
  callbackURL: z.string(),
  errorCallbackURL: z.string(),
});

export function createHumanAuth(
  db: ReturnType<typeof createDatabase>["db"],
  config: AuthConfig,
) {
  const { origin, mail, webOrigin = origin } = config;
  const oneDay = 86400;
  const verifyCallback = "/verify-email?checked=1";
  const resetCallback = "/set-new-password";

  function exactDestination(value: unknown, path: string) {
    return (
      value === webOrigin + path || (webOrigin === origin && value === path)
    );
  }

  return betterAuth({
    appName: "ProBu",
    baseURL: origin,
    secret: config.secret,
    trustedOrigins: webOrigin === origin ? [origin] : [origin, webOrigin],
    telemetry: { enabled: false },
    logger: { disabled: true },
    onAPIError: { errorURL: webOrigin + "/sign-in?error=oauth" },
    database: drizzleAdapter(db, { provider: "pg", schema, transaction: true }),
    session: {
      expiresIn: 30 * oneDay,
      updateAge: oneDay,
      cookieCache: { enabled: false },
    },
    advanced: {
      useSecureCookies: origin.startsWith("https://"),
      defaultCookieAttributes: { sameSite: "lax", httpOnly: true },
      ipAddress: { ipAddressHeaders: [] },
      backgroundTasks: {
        handler: (task) => {
          void task.catch(() =>
            console.error("Authentication background task failed."),
          );
        },
      },
    },
    // Express owns request throttling, including routes outside Better Auth.
    rateLimit: { enabled: false },
    account: {
      encryptOAuthTokens: true,
      storeAccountCookie: false,
      accountLinking: {
        enabled: true,
        disableImplicitLinking: true,
        allowDifferentEmails: false,
        allowUnlinkingAll: false,
        updateUserInfoOnLink: false,
      },
    },
    user: {
      async validateUserInfo({ user, source }, ctx) {
        if (source.action !== "link-account") return;
        const oauth = await getOAuthState();
        const intent = linkIntent.safeParse(oauth?.serverContext);
        const current = await getAuthoritativeSessionFromCtx(ctx);
        if (
          !intent.success ||
          !oauth?.link ||
          !current ||
          !isRecentAuthentication(current.session.createdAt) ||
          current.session.id !== intent.data.sessionId ||
          current.user.id !== oauth.link.userId ||
          current.user.id !== user.id ||
          source.oauth?.providerId !== intent.data.provider ||
          ctx.path !== "/callback/:id" ||
          ctx.params?.id !== intent.data.provider
        )
          return { error: "link_session_invalid" };
        if (
          !current.user.emailVerified ||
          user.emailVerified !== true ||
          current.user.email.toLowerCase() !== user.email?.toLowerCase()
        )
          return { error: "link_email_mismatch" };
        return undefined;
      },
    },
    socialProviders: { google: config.google, github: config.github },
    emailAndPassword: {
      enabled: Boolean(mail),
      autoSignIn: false,
      requireEmailVerification: true,
      minPasswordLength: passwordLength.min,
      maxPasswordLength: passwordLength.max,
      resetPasswordTokenExpiresIn: 1800,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword:
        mail &&
        (async ({ user, token }) => {
          const link = new URL(resetCallback, webOrigin);
          link.hash = new URLSearchParams({ token }).toString();
          await mail({ to: user.email, purpose: "reset", url: link.href });
        }),
    },
    emailVerification: {
      sendOnSignUp: Boolean(mail),
      autoSignInAfterVerification: false,
      expiresIn: 3600,
      sendVerificationEmail:
        mail &&
        (async ({ user, url }) => {
          const link = new URL(url);
          link.searchParams.set("callbackURL", webOrigin + verifyCallback);
          await mail({ to: user.email, purpose: "verify", url: link.href });
        }),
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session, ctx) => {
            const [principal] = await db
              .select({ kind: schema.user.principalKind })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            if (principal?.kind !== "human")
              throw APIError.fromStatus("FORBIDDEN", {
                message: "Human account required.",
              });
            if (!ctx || ctx.path !== "/callback/:id") return;
            const intent = vaultReauthIntent.safeParse(
              (await getOAuthState())?.serverContext,
            );
            if (!intent.success) return;
            const current = await getAuthoritativeSessionFromCtx(ctx);
            if (
              !current ||
              intent.data.sessionId !== current.session.id ||
              intent.data.userId !== current.user.id ||
              session.userId !== current.user.id ||
              intent.data.provider !== ctx.params?.id
            )
              throw APIError.fromStatus("FORBIDDEN", {
                message: "The same account is required.",
              });
          },
        },
      },
      verification: {
        create: {
          before: async (verification, context) => {
            if (context?.path !== "/request-password-reset") return;
            const accounts = await context.context.internalAdapter.findAccounts(
              verification.value,
            );
            return accounts.some(
              (account) => account.providerId === "credential",
            );
          },
        },
      },
      user: {
        create: {
          before: async (user, context) => {
            if (user.email.toLowerCase().endsWith("@agents.probu.invalid"))
              throw APIError.fromStatus("BAD_REQUEST", {
                message: "Invalid email address.",
              });
            if (
              context?.path.startsWith("/callback/") &&
              vaultReauthIntent.safeParse(
                (await getOAuthState())?.serverContext,
              ).success
            )
              throw APIError.fromStatus("FORBIDDEN", {
                message: "The existing account is required.",
              });
            if (context?.path.startsWith("/callback/") && !user.emailVerified) {
              throw APIError.fromStatus("BAD_REQUEST", {
                message: "Provider email must be verified.",
              });
            }
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = ctx.body;
        let allowed = true;
        if (ctx.path === "/sign-in/social") {
          const vaultReauth = exactDestination(
            body?.callbackURL,
            vaultReauthReturn,
          );
          if (vaultReauth) {
            const provider = socialProviderSchema.safeParse(body?.provider);
            const current = await getAuthoritativeSessionFromCtx(ctx);
            if (
              !provider.success ||
              !current ||
              !config[provider.data] ||
              !exactDestination(
                body?.errorCallbackURL,
                `${vaultReauthReturn}?result=failed`,
              ) ||
              body?.newUserCallbackURL ||
              body?.idToken ||
              body?.additionalData ||
              body?.requestSignUp
            )
              throw APIError.fromStatus("FORBIDDEN", {
                message: "Vault sign-in is unavailable.",
              });
            const linked = await ctx.context.internalAdapter.findAccounts(
              current.user.id,
            );
            if (!linked.some((account) => account.providerId === provider.data))
              throw APIError.fromStatus("FORBIDDEN", {
                message: "Use a connected sign-in method.",
              });
            await addOAuthServerContext({
              kind: "vault-reauth",
              provider: provider.data,
              sessionId: current.session.id,
              userId: current.user.id,
            });
            return;
          }
          allowed =
            exactDestination(body?.callbackURL, "/onboarding") &&
            (!body?.newUserCallbackURL ||
              exactDestination(body.newUserCallbackURL, "/onboarding")) &&
            (!body?.errorCallbackURL ||
              exactDestination(
                body.errorCallbackURL,
                "/sign-in?error=oauth",
              )) &&
            !body?.idToken &&
            !body?.additionalData &&
            !body?.requestSignUp;
        } else if (ctx.path === "/link-social") {
          const input = linkRequest.safeParse(body);
          if (
            !input.success ||
            !config[input.data.provider] ||
            !exactDestination(
              input.data.callbackURL,
              `${accountSettingsPath}?linked=${input.data.provider}`,
            ) ||
            !exactDestination(
              input.data.errorCallbackURL,
              `${accountSettingsPath}?link=failed`,
            )
          )
            throw APIError.fromStatus("BAD_REQUEST", {
              message: "Invalid account link request.",
            });
          const current = await getAuthoritativeSessionFromCtx(ctx);
          if (!current || !isRecentAuthentication(current.session.createdAt))
            throw APIError.from("FORBIDDEN", {
              code: "RECENT_SIGN_IN_REQUIRED",
              message: "Sign in again before linking.",
            });
          if (!current.user.emailVerified)
            throw APIError.from("FORBIDDEN", {
              code: "EMAIL_NOT_VERIFIED",
              message: "Verify your email before linking.",
            });
          await addOAuthServerContext({
            provider: input.data.provider,
            sessionId: current.session.id,
          });
        } else if (ctx.path === "/sign-up/email") {
          allowed =
            !body?.image &&
            (!body?.callbackURL ||
              exactDestination(body.callbackURL, verifyCallback));
        } else if (ctx.path === "/sign-in/email") {
          allowed = !body?.callbackURL && body?.rememberMe !== false;
        } else if (ctx.path === "/send-verification-email") {
          allowed =
            !body?.callbackURL ||
            exactDestination(body.callbackURL, verifyCallback);
        } else if (ctx.path === "/request-password-reset") {
          allowed = exactDestination(body?.redirectTo, resetCallback);
        } else if (ctx.path === "/verify-email") {
          allowed = exactDestination(ctx.query?.callbackURL, verifyCallback);
        }
        if (!allowed)
          throw APIError.fromStatus("BAD_REQUEST", {
            message: "Invalid authentication request.",
          });
      }),
    },
  });
}
