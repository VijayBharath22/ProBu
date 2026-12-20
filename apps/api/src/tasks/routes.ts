import {
  agentReleaseTaskSchema,
  commentTaskSchema,
  createTaskSchema,
  deleteTaskSchema,
  editTaskSchema,
  moveTaskSchema,
  projectIdSchema,
  taskBoardSchema,
  taskDetailSchema,
  taskReceiptSchema,
  tasksSummarySchema,
} from "@probu/contracts";
import express, { type Request, type Response } from "express";
import type { z } from "zod";
import { ProjectError, type HumanActor } from "../projects/service.js";
import type { taskService } from "./service.js";

export function taskRoutes(service: ReturnType<typeof taskService>) {
  const router = express.Router({ mergeParams: true });
  const actor = (response: Response): HumanActor => response.locals.humanActor;
  const param = (request: Request, key: string) => {
    const value = projectIdSchema.safeParse(request.params[key]);
    if (!value.success) throw new ProjectError(404, "TASK_NOT_FOUND");
    return value.data;
  };
  const project = (request: Request) => param(request, "projectId");
  const task = (request: Request) => param(request, "taskId");
  function body<T>(request: Request, schema: z.ZodType<T>) {
    if (!request.is("application/json"))
      throw new ProjectError(415, "JSON_REQUIRED");
    const result = schema.safeParse(request.body);
    if (!result.success) throw new ProjectError(400, "INVALID_TASK_INPUT");
    return result.data;
  }

  router.get("/", async (req, res) =>
    res.json(
      taskBoardSchema.parse(await service.board(actor(res), project(req))),
    ),
  );
  router.get("/summary", async (req, res) =>
    res.json(
      tasksSummarySchema.parse(await service.summary(actor(res), project(req))),
    ),
  );
  router.get("/:taskId", async (req, res) =>
    res.json(
      taskDetailSchema.parse(
        await service.detail(actor(res), project(req), task(req)),
      ),
    ),
  );
  router.post("/", async (req, res) =>
    res
      .status(201)
      .json(
        taskReceiptSchema.parse(
          await service.create(
            actor(res),
            project(req),
            body(req, createTaskSchema),
          ),
        ),
      ),
  );
  router.patch("/:taskId", async (req, res) =>
    res.json(
      taskReceiptSchema.parse(
        await service.edit(
          actor(res),
          project(req),
          task(req),
          body(req, editTaskSchema),
        ),
      ),
    ),
  );
  router.patch("/:taskId/position", async (req, res) =>
    res.json(
      taskReceiptSchema.parse(
        await service.move(
          actor(res),
          project(req),
          task(req),
          body(req, moveTaskSchema),
        ),
      ),
    ),
  );
  router.delete("/:taskId", async (req, res) =>
    res.json(
      taskReceiptSchema.parse(
        await service.remove(
          actor(res),
          project(req),
          task(req),
          body(req, deleteTaskSchema),
        ),
      ),
    ),
  );
  router.post("/:taskId/release", async (req, res) => {
    body(req, agentReleaseTaskSchema.omit({ claimToken: true }));
    return res.json(
      await service.release(actor(res), project(req), task(req), {}),
    );
  });
  router.post("/:taskId/comments", async (req, res) =>
    res
      .status(201)
      .json(
        taskReceiptSchema.parse(
          await service.comment(
            actor(res),
            project(req),
            task(req),
            body(req, commentTaskSchema),
          ),
        ),
      ),
  );
  return router;
}
