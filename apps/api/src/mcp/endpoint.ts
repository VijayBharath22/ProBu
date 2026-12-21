import type { collaborationServer } from "../collab/server.js";
import { canvasService } from "../canvas/service.js";
import { documentService } from "../documents/service.js";
import { agentDocumentList } from "../documents/agent-query.js";
import { searchAgentProject } from "../agents/search.js";
import { chatService, type ChatChange } from "../chat/service.js";
import { agentContext } from "../agents/context.js";
import { admitAgent, type AgentActor } from "../agents/guard.js";
import {
  createMcpHandler,
  isLegacyRequest,
  localhostAllowedHostnames,
  validateHostHeader,
} from "@modelcontextprotocol/server";
import {
  NodeStreamableHTTPServerTransport,
  toNodeHandler,
  toWebRequest,
} from "@modelcontextprotocol/node";
import type { ProjectInvalidation } from "@probu/contracts";
import { and, eq, isNull, sql } from "drizzle-orm";
import express, { type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { agentCredentials } from "../db/schema/index.js";
import type { Database } from "../tasks/provision.js";
import { taskService } from "../tasks/service.js";
import { buildMcpServer } from "./factory.js";

const bearer = /^Bearer (probu_agt_[A-Za-z0-9_-]{66})$/i;
const requestId = z.union([z.string(), z.number()]).optional();

function rpcError(
  response: Response,
  status: number,
  code: number,
  message: string,
  id: unknown = null,
) {
  return response.status(status).json({
    jsonrpc: "2.0",
    id: requestId.safeParse(id).data ?? null,
    error: { code, message },
  });
}

const observedClient = z.object({
  method: z.string(),
  params: z
    .object({
      clientInfo: z
        .object({ name: z.string(), version: z.string().optional() })
        .optional(),
      _meta: z
        .object({
          "io.modelcontextprotocol/clientInfo": z
            .object({ name: z.string(), version: z.string().optional() })
            .optional(),
        })
        .optional(),
    })
    .optional(),
});
function safeClientName(body: unknown) {
  const parsed = observedClient.safeParse(body);
  if (!parsed.success) return null;
  const { method, params } = parsed.data;
  const info =
    method === "initialize"
      ? params?.clientInfo
      : params?._meta?.["io.modelcontextprotocol/clientInfo"];
  if (!info) return null;
  const names = [
    [/^(claude(-code)?|Claude Code)$/i, "Claude Code"],
    [/^(codex(-cli)?|OpenAI Codex|codex-cli-mcp-client)$/i, "Codex"],
    [/^(antigravity(-cli)?|agy)$/i, "Antigravity"],
    [/^(cursor(-cli|-agent)?|Cursor CLI)$/i, "Cursor"],
  ] as const;
  const match = names.find(([pattern]) => pattern.test(info.name));
  if (!match) return null;
  const version =
    info.version && /^\d{1,4}(\.\d{1,5}){1,3}$/.test(info.version)
      ? info.version
      : "";
  return version ? match[1] + " " + version : match[1];
}

export function mcpEndpoint(
  db: Database,
  options: {
    origin?: string;
    publish?: (event: ProjectInvalidation) => void;
    publishChat?: (event: ChatChange) => void;
    queueNative?: boolean;
    collaboration?: ReturnType<typeof collaborationServer>;
  },
) {
  const router = express.Router();
  const publicOrigin = options.origin ? new URL(options.origin) : undefined;
  const hostnames = [
    ...localhostAllowedHostnames(),
    ...(publicOrigin ? [publicOrigin.hostname] : []),
  ];
  const context = agentContext(db);
  const tasks = taskService(db, options.publish);
  const chat = chatService(
    db,
    options.publishChat,
    undefined,
    options.queueNative,
  );
  const documents = documentService(db, {
    publish: options.publish,
    maxDocumentBytes: options.collaboration?.maxDocumentBytes,
  });
  const canvases = canvasService(db, options.publish);
  function tools(actor: AgentActor) {
    return buildMcpServer(actor, {
      tasks,
      context,
      chat,
      canvases,
      documents,
      collaboration: options.collaboration,
      documentList: (input) => agentDocumentList(db, actor, input),
      search: (query, types, limit) =>
        searchAgentProject(db, actor, query, types, limit),
      publishDocument: () =>
        options.publish?.({ projectId: actor.projectId, domain: "documents" }),
    });
  }
  const active = new Map<string, number>();
  let inflight = 0;

  // Count failed admission attempts by validated request IP. Authenticated calls
  // have their own budget so a shared office or relay doesn't share tool quota.
  const failedAdmission = rateLimit({
    windowMs: 60_000,
    limit: 30,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => Boolean(res.locals.agentActor),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      rpcError(res, 429, -32000, "Too many requests");
    },
  });
  const credentialLimit = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (_req, response) =>
      (response.locals.agentActor as AgentActor).credentialId,
    handler: (_req, res) => {
      rpcError(res, 429, -32000, "Too many requests");
    },
  });

  router.all("/", (request, response, next) => {
    const host = request.get("host");
    const origin = request.get("origin");
    if (
      !validateHostHeader(host, hostnames).ok ||
      (origin !== undefined && origin !== publicOrigin?.origin)
    ) {
      rpcError(response, 403, -32000, "Forbidden");
      return;
    }
    const query = new URL(request.originalUrl, "http://localhost").searchParams;
    const queryCredential = [...query.keys()].some((key) =>
      ["access_token", "token", "authorization"].includes(key.toLowerCase()),
    );
    if (request.get("cookie") || queryCredential) {
      rpcError(
        response,
        400,
        -32600,
        "Credentials must use the Authorization header",
      );
      return;
    }
    next();
  });
  router.all("/", failedAdmission, async (request, response, next) => {
    const token = bearer.exec(request.get("authorization") ?? "")?.[1];
    const actor = token ? await admitAgent(db, token) : null;
    if (!actor) {
      response.set("WWW-Authenticate", "Bearer");
      rpcError(response, 401, -32000, "Unauthorized");
      return;
    }
    response.locals.agentActor = actor;
    next();
  });
  router.all(
    "/",
    credentialLimit,
    (request, response, next) => {
      if (request.method !== "POST") {
        response.set("Allow", "POST");
        rpcError(response, 405, -32600, "Method not allowed");
        return;
      }
      if (!request.is("application/json")) {
        rpcError(
          response,
          415,
          -32600,
          "Content-Type must be application/json",
        );
        return;
      }
      next();
    },
    express.json({ limit: "512kb", inflate: false }),
    async (request, response) => {
      if (Array.isArray(request.body)) {
        rpcError(response, 400, -32600, "Batch requests are unsupported");
        return;
      }
      const actor = response.locals.agentActor as AgentActor;
      const count = active.get(actor.credentialId) ?? 0;
      if (inflight >= 16 || count >= 4) {
        rpcError(response, 429, -32000, "Too many concurrent requests");
        return;
      }
      const id = request.body?.id;
      inflight++;
      active.set(actor.credentialId, count + 1);
      const deadline = setTimeout(() => {
        if (!response.headersSent)
          rpcError(response, 504, -32000, "Request timed out", id);
        else if (!response.writableEnded) response.destroy();
      }, 25_000);
      deadline.unref();
      try {
        const metadata = observedClient.safeParse(request.body);
        if (
          metadata.success &&
          [
            "initialize",
            "server/discover",
            "tools/list",
            "tools/call",
          ].includes(metadata.data.method)
        )
          response.once("finish", () => {
            if (response.statusCode >= 300) return;
            const client = safeClientName(request.body);
            void db
              .update(agentCredentials)
              .set({
                lastUsedAt: sql`clock_timestamp()`,
                ...(client && { lastClientName: client }),
              })
              .where(
                and(
                  eq(agentCredentials.id, actor.credentialId),
                  isNull(agentCredentials.revokedAt),
                  sql`(${agentCredentials.lastUsedAt} is null
                    or ${agentCredentials.lastUsedAt} <= clock_timestamp() - interval '1 minute'
                    or (${client}::text is not null and ${agentCredentials.lastClientName} is null))`,
                ),
              )
              .catch(() => {});
          });
        const webRequest = await toWebRequest(request, request.body);
        if (await isLegacyRequest(webRequest, request.body)) {
          const server = tools(actor);
          const transport = new NodeStreamableHTTPServerTransport({
            sessionIdGenerator: undefined,
            enableJsonResponse: true,
          });
          try {
            await server.connect(transport);
            await transport.handleRequest(request, response, request.body);
          } finally {
            await server.close();
          }
        } else {
          const handler = createMcpHandler(() => tools(actor), {
            legacy: "reject",
            responseMode: "json",
            logger: { warn() {}, debug() {} },
          });
          await toNodeHandler(handler)(request, response, request.body);
        }
      } finally {
        clearTimeout(deadline);
        inflight--;
        const remaining = active.get(actor.credentialId)! - 1;
        if (remaining) active.set(actor.credentialId, remaining);
        else active.delete(actor.credentialId);
      }
    },
  );

  const handleError: express.ErrorRequestHandler = (
    error,
    request,
    response,
    next,
  ) => {
    if (response.headersSent) return next(error);
    const type = z.object({ type: z.string() }).safeParse(error).data?.type;
    if (type === "entity.too.large")
      rpcError(response, 413, -32600, "Request is too large");
    else if (type === "entity.parse.failed")
      rpcError(response, 400, -32700, "Invalid JSON");
    else if (type === "encoding.unsupported")
      rpcError(response, 415, -32600, "Unsupported content encoding");
    else rpcError(response, 503, -32603, "MCP unavailable", request.body?.id);
  };
  router.use(handleError);
  return router;
}
