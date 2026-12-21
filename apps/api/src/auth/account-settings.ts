import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  accountSettingsPath,
  addPasswordSchema,
  signInMethodsSchema,
  type AuthCapabilities,
} from "@probu/contracts";
import { fromNodeHeaders } from "better-auth/node";
import { and, eq, gt, like, lte, sql } from "drizzle-orm";
import { Router, json } from "express";
import { rateLimit } from "express-rate-limit";

import type { createDatabase } from "../db/client.js";
import { account, verification } from "../db/schema/auth.js";
import type { AuthMail } from "./email.js";
import {
  accountChangeWindowMs,
  isRecentAuthentication,
  type createHumanAuth,
} from "./service.js";

const passwordPurpose = "probu:add-password:";
const confirmationId = (token: string) =>
  passwordPurpose + createHash("sha256").update(token).digest("hex");

export function accountSettings({
  auth,
  db,
  mail,
  capabilities,
  webOrigin = String(auth.options.baseURL),
}: {
  auth: ReturnType<typeof createHumanAuth>;
  db: ReturnType<typeof createDatabase>["db"];
  mail?: AuthMail;
  capabilities: AuthCapabilities;
  webOrigin?: string;
}) {
  const router = Router();
  const passwordLimit = rateLimit({
    windowMs: 900_000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { code: "RATE_LIMITED" },
  });

  router.use((request, response, next) => {
    if (
      request.method === "POST" &&
      (request.get("origin") !== webOrigin ||
        request.get("sec-fetch-site") === "cross-site")
    ) {
      response.status(403).json({ code: "AUTH_REQUEST_FAILED" });
      return;
    }
    next();
  });

  const currentSession = (headers: Headers) =>
    auth.api.getSession({
      headers,
      query: { disableCookieCache: true, disableRefresh: true },
    });
  const methods = (userId: string) =>
    db
      .select({
        provider: account.providerId,
        hasPassword: sql<boolean>`${account.password} is not null`,
      })
      .from(account)
      .where(eq(account.userId, userId));

  router.get("/methods", async (request, response) => {
    const current = await currentSession(fromNodeHeaders(request.headers));
    if (!current) {
      response.status(401).json({ code: "SIGN_IN_REQUIRED" });
      return;
    }
    const rows = await methods(current.user.id);
    response.json(
      signInMethodsSchema.parse({
        connected: {
          email: rows.some(
            ({ provider, hasPassword }) =>
              provider === "credential" && hasPassword,
          ),
          google: rows.some(({ provider }) => provider === "google"),
          github: rows.some(({ provider }) => provider === "github"),
        },
        available: {
          ...capabilities,
          email: capabilities.email && Boolean(mail),
        },
        recent: isRecentAuthentication(current.session.createdAt),
        emailVerified: current.user.emailVerified,
      }),
    );
  });

  router.post(
    ["/password/request", "/password"],
    passwordLimit,
    json({ limit: "4kb" }),
    async (request, response) => {
      if (!mail || !capabilities.email) {
        response.status(503).json({ code: "AUTH_UNAVAILABLE" });
        return;
      }
      const headers = fromNodeHeaders(request.headers);
      const current = await currentSession(headers);
      if (!current || !isRecentAuthentication(current.session.createdAt)) {
        response.status(403).json({ code: "RECENT_SIGN_IN_REQUIRED" });
        return;
      }
      if (!current.user.emailVerified) {
        response.status(403).json({ code: "EMAIL_NOT_VERIFIED" });
        return;
      }
      const rows = await methods(current.user.id);
      if (rows.some(({ provider }) => provider === "credential")) {
        response.status(409).json({ code: "PASSWORD_ALREADY_SET" });
        return;
      }
      if (
        !rows.some(
          ({ provider }) => provider === "google" || provider === "github",
        )
      ) {
        response.status(403).json({ code: "AUTH_REQUEST_FAILED" });
        return;
      }
      const binding = JSON.stringify([
        current.user.id,
        current.session.id,
        current.user.email,
      ]);
      if (request.path.endsWith("/request")) {
        const token = randomBytes(32).toString("base64url");
        const id = randomUUID();
        const expiresAt = new Date(
          Math.min(
            Date.now() + accountChangeWindowMs,
            current.session.createdAt.getTime() + accountChangeWindowMs,
          ),
        );
        await db
          .delete(verification)
          .where(
            and(
              like(verification.identifier, `${passwordPurpose}%`),
              lte(verification.expiresAt, new Date()),
            ),
          );
        await db.insert(verification).values({
          id,
          identifier: confirmationId(token),
          value: binding,
          expiresAt,
        });
        const url = new URL(accountSettingsPath, webOrigin);
        url.hash = new URLSearchParams({
          passwordConfirmation: token,
        }).toString();
        try {
          await mail({
            to: current.user.email,
            purpose: "add-password",
            url: url.href,
          });
        } catch (error) {
          await db.delete(verification).where(eq(verification.id, id));
          throw error;
        }
        response.json({ status: true });
        return;
      }

      const input = addPasswordSchema.safeParse(request.body);
      if (!input.success) {
        response.status(400).json({ code: "INVALID_PASSWORD_SETUP" });
        return;
      }
      // Claim the proof in one statement. A failed password write requires a new confirmation.
      const [claim] = await db
        .delete(verification)
        .where(
          and(
            eq(verification.identifier, confirmationId(input.data.token)),
            eq(verification.value, binding),
            gt(verification.expiresAt, new Date()),
          ),
        )
        .returning({ id: verification.id });
      if (!claim) {
        response.status(400).json({ code: "INVALID_TOKEN" });
        return;
      }
      await auth.api.setPassword({
        headers,
        body: { newPassword: input.data.password },
      });
      response.json({ status: true });
    },
  );

  return router;
}
