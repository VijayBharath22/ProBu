import { chatUnreadSummary } from "@probu/contracts";
import type { agentService } from "../agents/service.js";
import { canvasRoutes } from "../canvas/routes.js";
import type { canvasService } from "../canvas/service.js";
import {
  acceptInvitationSchema,
  changeAgentSchema,
  registerAgentSchema,
  createProjectSchema,
  invitationsSchema,
  issuedInvitationSchema,
  membersSchema,
  projectIdSchema,
  projectSchema,
  projectsSchema,
  updateProjectSchema,
} from "@probu/contracts";
import express, { type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { documentRoutes } from "../documents/routes.js";
import type { documentService } from "../documents/service.js";
import { overviewRoutes } from "../overview/routes.js";
import type { overviewService } from "../overview/service.js";
import { taskRoutes } from "../tasks/routes.js";
import { chatRoutes } from "../chat/routes.js";
import type { chatService } from "../chat/service.js";
import type { FileService } from "../files/service.js";
import type { taskService } from "../tasks/service.js";
import { ProjectError, projectService, type HumanActor } from "./service.js";

function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success) throw new ProjectError(400, "INVALID_PROJECT_INPUT");
  return result.data;
}

const limit = (max: number) =>
  rateLimit({
    windowMs: 60_000,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { code: "RATE_LIMITED" },
  });

export function projectRoutes(options: {
  service?: ReturnType<typeof projectService>;
  origin?: string;
  tasks?: ReturnType<typeof taskService>;
  overview?: ReturnType<typeof overviewService>;
  agents?: ReturnType<typeof agentService>;
  chat?: ReturnType<typeof chatService>;
  canvas?: ReturnType<typeof canvasService>;
  documents?: ReturnType<typeof documentService>;
  files?: FileService;
  revoke?: <T>(work: () => Promise<T>) => Promise<T>;
  authenticate: (
    request: Request,
    response: Response,
  ) => Promise<HumanActor | null>;
}) {
  const router = express.Router();
  const service = options.service;
  const projectLimit = limit(180);
  // Chat reconciliation can issue several bounded reads per change across teammates.
  // Its traffic shares an IP guard and each authenticated human has a separate budget.
  const interactiveIpLimit = limit(1200);
  router.use((request, response, next) => {
    const interactivePath =
      /^\/projects\/[^/]+\/(chat|documents|canvases)(?:\/|$)/i.test(
        request.path,
      );
    return (interactivePath ? interactiveIpLimit : projectLimit)(
      request,
      response,
      next,
    );
  });
  router.use(async (request, response, next) => {
    if (
      !["GET", "HEAD"].includes(request.method) &&
      (request.get("origin") !== options.origin ||
        request.get("sec-fetch-site") === "cross-site")
    )
      throw new ProjectError(403, "PROJECT_REQUEST_FORBIDDEN");

    const actor = await options.authenticate(request, response);
    if (!actor) throw new ProjectError(401, "SIGN_IN_REQUIRED");
    if (!service) throw new ProjectError(503, "PROJECT_UNAVAILABLE");
    response.locals.humanActor = actor;
    next();
  });
  if (options.tasks)
    router.use(
      "/projects/:projectId/tasks",
      express.json({ limit: "32kb" }),
      taskRoutes(options.tasks),
    );
  if (options.overview)
    router.use(
      "/projects/:projectId/overview",
      overviewRoutes(options.overview),
    );
  if (options.chat) {
    const chat = options.chat;
    router.get("/notifications/summary", async (_request, response) => {
      response.set("Cache-Control", "private, no-store");
      response.json({
        userId: (response.locals.humanActor as HumanActor).id,
        projects: chatUnreadSummary.parse(
          await chat.unreadSummary(response.locals.humanActor),
        ),
      });
    });
  }
  if (options.chat)
    router.use(
      "/projects/:projectId/chat",
      rateLimit({
        windowMs: 60_000,
        limit: 240,
        keyGenerator: (_request, response) =>
          (response.locals.humanActor as HumanActor).id,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        message: { code: "RATE_LIMITED" },
      }),
      express.json({ limit: "112kb" }),
      chatRoutes(options.chat, options.files),
    );
  if (options.canvas)
    router.use(
      "/projects/:projectId/canvases",
      canvasRoutes(options.canvas, options.files),
    );
  if (options.documents)
    router.use(
      "/projects/:projectId/documents",
      documentRoutes(options.documents, options.files),
    );
  router.use(express.json({ limit: "8kb" }));

  function endpoint(
    work: (
      service: ReturnType<typeof projectService>,
      actor: HumanActor,
      request: Request,
      response: Response,
    ) => Promise<unknown>,
  ) {
    return async (request: Request, response: Response) =>
      work(service!, response.locals.humanActor, request, response);
  }
  function projectId(request: Request) {
    const id = projectIdSchema.safeParse(request.params.projectId);
    if (!id.success) throw new ProjectError(404, "PROJECT_NOT_FOUND");
    return id.data;
  }
  function body(request: Request) {
    if (!request.is("application/json"))
      throw new ProjectError(415, "JSON_REQUIRED");
    return request.body;
  }

  const agents = options.agents;
  if (agents) {
    router.get(
      "/projects/:projectId/agents",
      endpoint(async (_projects, actor, request, response) =>
        response.json(await agents.list(actor, projectId(request))),
      ),
    );
    router.post(
      "/projects/:projectId/agents",
      endpoint(async (_projects, actor, request, response) =>
        response
          .status(201)
          .json(
            await agents.register(
              actor,
              projectId(request),
              parse(registerAgentSchema, body(request)),
            ),
          ),
      ),
    );
    router.patch(
      "/projects/:projectId/agents/:agentId",
      endpoint(async (_projects, actor, request, response) => {
        const id = projectIdSchema.safeParse(request.params.agentId);
        if (!id.success) throw new ProjectError(404, "AGENT_NOT_FOUND");
        return response.json(
          await agents.change(
            actor,
            projectId(request),
            id.data,
            parse(changeAgentSchema, body(request)),
          ),
        );
      }),
    );
  }

  router.get(
    "/projects",
    endpoint(async (projects, actor, _request, response) =>
      response.json(projectsSchema.parse(await projects.list(actor))),
    ),
  );
  router.post(
    "/projects",
    endpoint(async (projects, actor, request, response) =>
      response
        .status(201)
        .json(
          projectSchema.parse(
            await projects.create(
              actor,
              parse(createProjectSchema, body(request)),
            ),
          ),
        ),
    ),
  );
  router.get(
    "/projects/:projectId",
    endpoint(async (projects, actor, request, response) =>
      response.json(
        projectSchema.parse(await projects.get(actor, projectId(request))),
      ),
    ),
  );
  router.patch(
    "/projects/:projectId",
    endpoint(async (projects, actor, request, response) =>
      response.json(
        projectSchema.parse(
          await projects.update(
            actor,
            projectId(request),
            parse(updateProjectSchema, body(request)),
          ),
        ),
      ),
    ),
  );
  router.put(
    "/projects/:projectId/last-accessed",
    endpoint(async (projects, actor, request, response) =>
      response.json(
        projectSchema.parse(await projects.remember(actor, projectId(request))),
      ),
    ),
  );
  router.get(
    "/projects/:projectId/members",
    endpoint(async (projects, actor, request, response) =>
      response.json(
        membersSchema.parse(await projects.members(actor, projectId(request))),
      ),
    ),
  );
  router.delete(
    "/projects/:projectId/members/me",
    endpoint(async (projects, actor, request, response) => {
      const leave = () => projects.leave(actor, projectId(request));
      await (options.revoke ? options.revoke(leave) : leave());
      response.sendStatus(204);
    }),
  );
  router.get(
    "/projects/:projectId/invitations",
    endpoint(async (projects, actor, request, response) =>
      response.json(
        invitationsSchema.parse(
          await projects.invitations(actor, projectId(request)),
        ),
      ),
    ),
  );
  router.post(
    "/projects/:projectId/invitations",
    limit(20),
    endpoint(async (projects, actor, request, response) =>
      response
        .status(201)
        .json(
          issuedInvitationSchema.parse(
            await projects.issue(actor, projectId(request)),
          ),
        ),
    ),
  );
  router.delete(
    "/projects/:projectId/invitations/:invitationId",
    endpoint(async (projects, actor, request, response) => {
      const id = projectIdSchema.safeParse(request.params.invitationId);
      if (!id.success) throw new ProjectError(404, "PROJECT_NOT_FOUND");
      await projects.revoke(actor, projectId(request), id.data);
      response.sendStatus(204);
    }),
  );
  router.post(
    "/project-invitations/accept",
    limit(30),
    endpoint(async (projects, actor, request, response) => {
      const { code } = parse(acceptInvitationSchema, body(request));
      response.json(projectSchema.parse(await projects.accept(actor, code)));
    }),
  );
  router.use((_request, _response, next) =>
    next(new ProjectError(404, "PROJECT_NOT_FOUND")),
  );
  return router;
}
