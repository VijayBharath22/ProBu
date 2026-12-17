import {
  authCapabilitiesSchema,
  healthResponseSchema,
  humanProfileSchema,
} from "@probu/contracts";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import express from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";

import type { createHumanAuth } from "./auth/service.js";
import type { createDatabase } from "./db/client.js";

type Auth = ReturnType<typeof createHumanAuth>;
type Capabilities = { email: boolean; google: boolean; github: boolean };
const noCapabilities = { email: false, google: false, github: false };

const publicErrors = new Set([
  "EMAIL_NOT_VERIFIED",
  "INVALID_EMAIL_OR_PASSWORD",
  "INVALID_TOKEN",
  "PASSWORD_TOO_SHORT",
  "PASSWORD_TOO_LONG",
]);
const emailRoutes = new Set([
  "/sign-in/email",
  "/sign-up/email",
  "/send-verification-email",
  "/request-password-reset",
  "/reset-password",
]);
const sessionBody = z
  .object({
    user: humanProfileSchema.extend({
      image: z.string().nullable().optional(),
    }),
    session: z.object({ expiresAt: z.iso.datetime() }),
  })
  .nullable();
const socialBody = z.object({ url: z.url(), redirect: z.boolean() });
const errorBody = z.object({ code: z.string() });
const oauthCallbackFeedback = new Map([
  ["access_denied", "cancelled"],
  ["state_not_found", "expired"],
  ["state_mismatch", "expired"],
  ["state_invalid", "expired"],
  ["invalid_code", "exchange"],
  ["email_not_found", "email"],
  ["email_not_verified", "email"],
]);
const postRoutes = new Set([
  ...emailRoutes,
  "/sign-in/social",
  "/sign-out",
  "/revoke-other-sessions",
]);
const mailRequests = new Set([
  "/sign-up/email",
  "/request-password-reset",
  "/send-verification-email",
]);

export function createApp(options: {
  database?: ReturnType<typeof createDatabase>;
  auth?: Auth;
  capabilities?: Capabilities;
  isStopping?: () => boolean;
  trustedProxy?: string;
}) {
  const { auth, database, capabilities = noCapabilities } = options;
  const app = express();
  app.disable("x-powered-by");
  if (options.trustedProxy) app.set("trust proxy", options.trustedProxy);

  app.get("/health", (_request, response) => {
    response.json(healthResponseSchema.parse({ status: "ok" }));
  });

  app.get("/ready", async (_request, response) => {
    const ready =
      !options.isStopping?.() &&
      (await database?.isReady()) &&
      !options.isStopping?.();
    response.set("Cache-Control", "no-store");
    response
      .status(ready ? 200 : 503)
      .json({ status: ready ? "ready" : "unavailable" });
  });

  const limiter = (
    windowMs: number,
    limit: number,
    skip?: (path: string) => boolean,
  ) =>
    rateLimit({
      windowMs,
      limit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: (req) => skip?.(req.path) ?? false,
      message: {
        code: "RATE_LIMITED",
        message: "Too many requests. Try again later.",
      },
    });

  app.use("/api", (_request, response, next) => {
    response.set({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    });
    next();
  });
  app.get("/api/auth-capabilities", (_request, response) => {
    response.json(authCapabilitiesSchema.parse(capabilities));
  });

  app.get("/api/me", limiter(60_000, 120), async (request, response) => {
    if (!auth) {
      response.status(401).json({ code: "SIGN_IN_REQUIRED" });
      return;
    }
    try {
      const result = await auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
        query: { disableRefresh: true },
        returnHeaders: true,
      });
      for (const cookie of result.headers.getSetCookie())
        response.append("Set-Cookie", cookie);
      if (!result.response) {
        response.status(401).json({ code: "SIGN_IN_REQUIRED" });
        return;
      }
      response.json(
        humanProfileSchema.parse({
          ...result.response.user,
          image: result.response.user.image?.startsWith("https://")
            ? result.response.user.image
            : null,
        }),
      );
    } catch {
      response.status(503).json({ code: "AUTH_UNAVAILABLE" });
    }
  });

  const generalLimit = limiter(60_000, 120);
  const signInLimit = limiter(
    60_000,
    10,
    (path) => path !== "/api/auth/sign-in/email",
  );
  const mailLimits = new Map(
    [...mailRequests].map((path) => [path, limiter(900_000, 5)]),
  );
  const handler =
    auth &&
    toNodeHandler(async (request) => {
      const path = new URL(request.url).pathname.slice("/api/auth".length);
      const result = await auth.handler(request);
      if (result.status >= 300 && result.status < 400) {
        if (path.startsWith("/callback/") && result.headers.has("location")) {
          const target = new URL(result.headers.get("location")!, request.url);
          if (target.searchParams.has("error")) {
            // Better Auth appends its error to the configured error URL.
            const reason = target.searchParams.getAll("error").at(-1)!;
            const destination = new URL(
              "/sign-in?error=oauth",
              String(auth.options.baseURL),
            );
            const feedback = oauthCallbackFeedback.get(reason);
            if (feedback) destination.searchParams.set("feedback", feedback);
            const headers = new Headers(result.headers);
            headers.set("location", destination.href);
            headers.delete("content-length");
            return new Response(null, { status: result.status, headers });
          }
        }
        return result;
      }
      const data = result.headers
        .get("content-type")
        ?.includes("application/json")
        ? await result.json()
        : null;
      const headers = new Headers(result.headers);
      headers.delete("content-length");
      if (!result.ok) {
        const parsed = errorBody.safeParse(data);
        const code =
          parsed.success && publicErrors.has(parsed.data.code)
            ? parsed.data.code
            : result.status >= 500
              ? "AUTH_UNAVAILABLE"
              : "AUTH_REQUEST_FAILED";
        const status = result.status >= 500 ? 503 : result.status;
        return Response.json(
          { code, message: "Authentication request could not be completed." },
          { status, headers },
        );
      }
      if (path === "/get-session") {
        const session = sessionBody.parse(data);
        return Response.json(
          session
            ? {
                user: {
                  name: session.user.name,
                  email: session.user.email,
                  emailVerified: session.user.emailVerified,
                  image:
                    typeof session.user.image === "string" &&
                    session.user.image.startsWith("https://")
                      ? session.user.image
                      : null,
                },
                session: { expiresAt: session.session.expiresAt },
              }
            : null,
          { headers },
        );
      }
      if (path === "/sign-in/social")
        return Response.json(socialBody.parse(data), { headers });
      return Response.json({ status: true }, { headers });
    });

  app.all(
    "/api/auth/*splat",
    generalLimit,
    signInLimit,
    (request, response, next) => {
      const path = request.path.slice("/api/auth".length);
      const allowed =
        (request.method === "POST" && postRoutes.has(path)) ||
        (request.method === "GET" &&
          (path === "/get-session" ||
            path === "/verify-email" ||
            (path === "/callback/google" && capabilities.google) ||
            (path === "/callback/github" && capabilities.github)));
      if (!allowed) {
        response.status(404).json({ code: "NOT_FOUND" });
        return;
      }
      if (!handler && path === "/get-session") {
        response.json(null);
        return;
      }
      if (
        !handler ||
        ((emailRoutes.has(path) || path === "/verify-email") &&
          !capabilities.email)
      ) {
        response.status(503).json({ code: "AUTH_UNAVAILABLE" });
        return;
      }
      const origin = request.get("origin");
      if (
        request.method === "POST" &&
        ((origin && origin !== auth?.options.baseURL) ||
          request.get("sec-fetch-site") === "cross-site")
      ) {
        response.status(403).json({ code: "AUTH_REQUEST_FAILED" });
        return;
      }
      const run = () => Promise.resolve(handler(request, response)).catch(next);
      const limit = mailLimits.get(path);
      if (limit)
        return limit(request, response, (error) =>
          error ? next(error) : void run(),
        );
      return run();
    },
  );

  const onError: express.ErrorRequestHandler = (
    _error,
    _request,
    response,
    next,
  ) => {
    if (response.headersSent) {
      next(_error);
      return;
    }
    response.status(503).json({ code: "AUTH_UNAVAILABLE" });
  };
  app.use(onError);

  return app;
}
