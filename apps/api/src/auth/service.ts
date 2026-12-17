import { passwordLength } from "@probu/contracts";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";

import type { createDatabase } from "../db/client.js";
import * as schema from "../db/schema/auth.js";
import type { AuthMail } from "./email.js";

type Provider = { clientId: string; clientSecret: string };
type AuthConfig = {
  origin: string;
  secret: string;
  google?: Provider;
  github?: Provider;
  mail?: AuthMail;
};

export function createHumanAuth(
  db: ReturnType<typeof createDatabase>["db"],
  config: AuthConfig,
) {
  const { origin, mail } = config;
  const oneDay = 86400;
  const verifyCallback = "/verify-email?checked=1";
  const resetCallback = "/set-new-password";

  function exactDestination(value: unknown, path: string) {
    return value === path || value === origin + path;
  }

  return betterAuth({
    appName: "ProBu",
    baseURL: origin,
    secret: config.secret,
    trustedOrigins: [origin],
    telemetry: { enabled: false },
    logger: { disabled: true },
    onAPIError: { errorURL: origin + "/sign-in?error=oauth" },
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
      accountLinking: { enabled: false, disableImplicitLinking: true },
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
          const link = new URL(resetCallback, origin);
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
          link.searchParams.set("callbackURL", origin + verifyCallback);
          await mail({ to: user.email, purpose: "verify", url: link.href });
        }),
    },
    databaseHooks: {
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
