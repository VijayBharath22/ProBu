import { notificationRoutes } from "./notifications/routes.js";
import type { pushDelivery } from "./notifications/push.js";
import { splitOrigin } from "./http/split-origin.js";
import { mcpEndpoint } from "./mcp/endpoint.js";
import { agentService } from "./agents/service.js";
import { vaultReauthReturn } from "./auth/service.js";
import { vaultRoutes } from "./vault/routes.js";
import { vaultService } from "./vault/service.js";
import type { VaultCrypto } from "./vault/crypto.js";
import { canvasService } from "./canvas/service.js";
import {
  accountSettingsPath,
  authCapabilitiesSchema,
  healthResponseSchema,
  humanProfileSchema,
  humanSessionProfileSchema,
  socialProviderSchema,
} from "@probu/contracts";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import express from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";

import type { createHumanAuth } from "./auth/service.js";
import { accountSettings } from "./auth/account-settings.js";
import type { AuthMail } from "./auth/email.js";
import { logOAuthCallbackFailure } from "./auth/oauth-errors.js";
import type { createDatabase } from "./db/client.js";

import type { projectRealtime } from "./realtime/projects.js";
import type { collaborationServer } from "./collab/server.js";
import { documentService } from "./documents/service.js";
import { overviewService } from "./overview/service.js";
import { taskService } from "./tasks/service.js";
import { chatService } from "./chat/service.js";
import type { FileService } from "./files/service.js";
import type { AuthCapabilities as Capabilities } from "@probu/contracts";
import { remoteWeb } from "./remote-web.js";
import { projectRoutes } from "./projects/routes.js";
import { ProjectError, projectService } from "./projects/service.js";

type Auth = ReturnType<typeof createHumanAuth>;
const noCapabilities: Capabilities = {
  email: false,
  google: false,
  github: false,
};

const publicErrors = new Set([
  "EMAIL_NOT_VERIFIED",
  "INVALID_EMAIL_OR_PASSWORD",
  "INVALID_TOKEN",
  "PASSWORD_TOO_SHORT",
  "PASSWORD_TOO_LONG",
  "RECENT_SIGN_IN_REQUIRED",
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
    user: humanSessionProfileSchema.extend({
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
  ["email_does_not_match", "email"],
  ["link_email_mismatch", "email"],
  ["link_session_invalid", "expired"],
  ["account_already_linked_to_different_user", "conflict"],
]);
const postRoutes = new Set([
  ...emailRoutes,
  "/sign-in/social",
  "/link-social",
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
  webOrigin?: string;
  mail?: AuthMail;
  capabilities?: Capabilities;
  releaseRevision?: string;
  isStopping?: () => boolean;
  trustedProxy?: string;
  remoteWebDirectory?: string;
  realtime?: ReturnType<typeof projectRealtime>;
  push?: ReturnType<typeof pushDelivery>;
  files?: FileService;
  vaultKey?: VaultCrypto;
  vault?: ReturnType<typeof vaultService>;
  collaboration?: ReturnType<typeof collaborationServer>;
}) {
  const { auth, database, capabilities = noCapabilities } = options;
  const authOrigin = auth ? String(auth.options.baseURL) : undefined;
  const webOrigin = options.webOrigin ?? authOrigin;
  const app = express();
  app.disable("x-powered-by");
  if (options.trustedProxy) app.set("trust proxy", options.trustedProxy);

  if (options.webOrigin && authOrigin)
    app.use(splitOrigin(options.webOrigin, authOrigin));

  if (!options.remoteWebDirectory || capabilities.publicDemo) {
    app.get("/health", (_request, response) => {
      response.json(healthResponseSchema.parse({ status: "ok" }));
    });

    app.get("/ready", async (_request, response) => {
      const ready =
        !options.isStopping?.() &&
        (await database?.isReady()) &&
        !options.isStopping?.();
      response.set("Cache-Control", "no-store");
      if (options.releaseRevision)
        response.set("X-ProBu-Revision", options.releaseRevision);
      response
        .status(ready ? 200 : 503)
        .json({ status: ready ? "ready" : "unavailable" });
    });
  }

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
  const publishChat = (
    event: Parameters<ReturnType<typeof projectRealtime>["publishChat"]>[0],
  ) => {
    options.realtime?.publishChat(event);
    if (event.messageId) options.push?.wake();
  };
  if (database)
    app.use(
      "/api/mcp",
      mcpEndpoint(database.db, {
        origin: authOrigin,
        publish: options.realtime?.publish,
        publishChat,
        queueNative: Boolean(options.push),
        collaboration: options.collaboration,
      }),
    );
  app.get("/api/auth-capabilities", (_request, response) => {
    response.json(authCapabilitiesSchema.parse(capabilities));
  });

  async function readHumanSession(
    request: express.Request,
    response: express.Response,
  ) {
    if (!auth) return null;
    const result = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
      query: { disableRefresh: true, disableCookieCache: true },
      returnHeaders: true,
    });
    for (const cookie of result.headers.getSetCookie())
      response.append("Set-Cookie", cookie);
    return result.response;
  }

  app.get("/api/me", limiter(60_000, 120), async (request, response) => {
    try {
      const current = await readHumanSession(request, response);
      if (!current) {
        response.status(401).json({ code: "SIGN_IN_REQUIRED" });
        return;
      }
      response.json(
        humanProfileSchema.parse({
          ...current.user,
          image: current.user.image?.startsWith("https://")
            ? current.user.image
            : null,
        }),
      );
    } catch {
      response.status(503).json({ code: "AUTH_UNAVAILABLE" });
    }
  });

  const generalLimit = limiter(60_000, 120);
  const linkLimit = limiter(
    60_000,
    10,
    (path) => path !== "/api/auth/link-social",
  );
  if (auth && database) {
    app.use(
      "/api/account",
      generalLimit,
      accountSettings({
        auth,
        db: database.db,
        mail: options.mail,
        capabilities,
        webOrigin,
      }),
    );
  }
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
      const callback =
        path.startsWith("/callback/") &&
        socialProviderSchema.safeParse(path.slice("/callback/".length));
      if (callback && callback.success) {
        const location = result.headers.get("location");
        const target = location ? new URL(location, webOrigin) : undefined;
        const callbackError = target?.searchParams.getAll("error").at(-1);
        const responseError =
          result.status >= 400
            ? errorBody.safeParse(
                await result
                  .clone()
                  .json()
                  .catch(() => null),
              )
            : undefined;
        const code =
          callbackError ??
          (responseError?.success ? responseError.data.code : undefined);
        if (callbackError !== undefined || result.status >= 400) {
          if (
            target?.origin === webOrigin &&
            target?.pathname === vaultReauthReturn
          ) {
            const headers = new Headers(result.headers);
            headers.set(
              "location",
              new URL(vaultReauthReturn + "?result=failed", webOrigin).href,
            );
            headers.delete("content-length");
            return new Response(null, { status: 302, headers });
          }
          const linkDestination =
            target?.origin === webOrigin &&
            target?.pathname === accountSettingsPath &&
            target.searchParams.get("link") === "failed";
          // Native callbacks can fail before the stored return URL is recovered.
          // Only choose a recovery page here. This session cannot authorize a link.
          const current = linkDestination
            ? null
            : await auth.api
                .getSession({
                  headers: request.headers,
                  query: { disableRefresh: true, disableCookieCache: true },
                })
                .catch(() => null);
          const settings = linkDestination || Boolean(current);
          const destination = new URL(
            settings
              ? `${accountSettingsPath}?link=failed`
              : "/sign-in?error=oauth",
            webOrigin,
          );
          const feedback = code && oauthCallbackFeedback.get(code);
          if (feedback) destination.searchParams.set("feedback", feedback);
          logOAuthCallbackFailure(callback.data, code, result.status);
          const headers = new Headers(result.headers);
          headers.set("location", destination.href);
          headers.delete("content-length");
          return new Response(null, { status: 302, headers });
        }
      }
      if (result.status >= 300 && result.status < 400) {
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
                  id: session.user.id,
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
      if (path === "/sign-in/social" || path === "/link-social")
        return Response.json(socialBody.parse(data), { headers });
      return Response.json({ status: true }, { headers });
    });

  app.all(
    "/api/auth/*splat",
    generalLimit,
    signInLimit,
    linkLimit,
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
        (((origin || path === "/link-social") && origin !== webOrigin) ||
          request.get("sec-fetch-site") === "cross-site")
      ) {
        response.status(403).json({ code: "AUTH_REQUEST_FAILED" });
        return;
      }
      const work = () => Promise.resolve(handler(request, response));
      const run = () =>
        (["/sign-out", "/revoke-other-sessions", "/reset-password"].includes(
          path,
        )
          ? revoke(work)
          : work()
        ).catch(next);
      const limit = mailLimits.get(path);
      if (limit)
        return limit(request, response, (error) =>
          error ? next(error) : void run(),
        );
      return run();
    },
  );

  const revoke = <T>(work: () => Promise<T>): Promise<T> => {
    const runCollaboration = options.collaboration
      ? () => options.collaboration!.revoke(work)
      : work;
    const runFiles = options.files
      ? () => options.files!.revoke(runCollaboration)
      : runCollaboration;
    return options.realtime ? options.realtime.revoke(runFiles) : runFiles();
  };
  const chat = database
    ? chatService(
        database.db,
        publishChat,
        options.files,
        Boolean(options.push),
      )
    : undefined;
  const projectApi = projectRoutes({
    agents: database
      ? agentService(database.db, options.realtime?.publish)
      : undefined,
    service: database
      ? projectService(database.db, options.realtime?.publish)
      : undefined,
    tasks: database
      ? taskService(database.db, options.realtime?.publish)
      : undefined,
    overview: database
      ? overviewService(database.db, {
          tasks: taskService(database.db, options.realtime?.publish),
          agents: agentService(database.db, options.realtime?.publish),
        })
      : undefined,
    chat,
    canvas: database
      ? canvasService(database.db, options.realtime?.publish)
      : undefined,
    documents: database
      ? documentService(database.db, {
          publish: options.realtime?.publish,
          filesEnabled: options.files?.policy.enabled,
          collaborationEnabled: Boolean(options.collaboration),
          maxDocumentBytes: options.collaboration?.maxDocumentBytes,
          closeDocument: options.collaboration?.closeDocument,
        })
      : undefined,
    files: options.files,
    revoke,
    origin: webOrigin,
    async authenticate(request, response) {
      try {
        const current = await readHumanSession(request, response);
        return current
          ? {
              kind: "human",
              id: current.user.id,
              sessionId: current.session.id,
              expiresAt: new Date(current.session.expiresAt),
            }
          : null;
      } catch {
        throw new ProjectError(503, "AUTH_UNAVAILABLE");
      }
    },
  });
  if (database && auth) {
    const vault =
      options.vault ??
      vaultService(database.db, options.vaultKey, (projectId) =>
        options.realtime?.publish({ projectId, domain: "vault" }),
      );
    app.use(
      "/api/projects/:projectId/vault",
      (_req, res, next) => {
        res.set({
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
        });
        next();
      },
      rateLimit({
        windowMs: 60_000,
        limit: 360,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        message: { code: "RATE_LIMITED" },
      }),
      async (request, response, next) => {
        if (
          !["GET", "HEAD"].includes(request.method) &&
          (request.get("origin") !== webOrigin ||
            request.get("sec-fetch-site") === "cross-site")
        )
          throw new ProjectError(403, "PROJECT_REQUEST_FORBIDDEN");
        const current = await readHumanSession(request, response);
        if (!current) throw new ProjectError(401, "SIGN_IN_REQUIRED");
        response.locals.humanActor = {
          kind: "human",
          id: current.user.id,
          sessionId: current.session.id,
        };
        next();
      },
      vaultRoutes(vault, auth),
      (_request, response) => {
        response.status(404).json({ code: "NOT_FOUND" });
      },
    );
  }
  if (database && auth && chat) {
    app.use(
      "/api/notifications",
      async (request, response, next) => {
        if (request.path === "/summary" && request.method === "GET")
          return next();
        if (
          !["GET", "HEAD"].includes(request.method) &&
          (request.get("origin") !== webOrigin ||
            request.get("sec-fetch-site") === "cross-site")
        )
          throw new ProjectError(403, "NOTIFICATION_REQUEST_FORBIDDEN");
        const current = await readHumanSession(request, response);
        if (!current) throw new ProjectError(401, "SIGN_IN_REQUIRED");
        response.locals.notificationIdentity = {
          userId: current.user.id,
          sessionId: current.session.id,
        };
        next();
      },
      notificationRoutes(
        database.db,
        chat,
        options.push,
        options.realtime?.notificationSettingsChanged,
      ),
    );
  }
  app.use("/api", (request, response, next) => {
    if (
      !/^\/(?:projects|project-invitations|notifications)(?:\/|$)/.test(
        request.path,
      )
    )
      return next();
    return projectApi(request, response, next);
  });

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
    if (_error instanceof ProjectError) {
      response.status(_error.status).json({ code: _error.code });
      return;
    }
    if (
      /^\/api\/(?:projects|project-invitations|notifications)(?:\/|[?]|$)/.test(
        _request.originalUrl,
      )
    ) {
      const parseError = z.object({ type: z.string() }).safeParse(_error);
      switch (parseError.data?.type) {
        case "entity.parse.failed":
          response.status(400).json({ code: "INVALID_PROJECT_INPUT" });
          return;
        case "entity.too.large":
          response.status(413).json({ code: "PROJECT_INPUT_TOO_LARGE" });
          return;
        default:
          response.status(503).json({ code: "PROJECT_UNAVAILABLE" });
          return;
      }
    }
    response.status(503).json({ code: "AUTH_UNAVAILABLE" });
  };
  if (options.remoteWebDirectory)
    app.use(remoteWeb(options.remoteWebDirectory));
  app.use(onError);

  return app;
}
