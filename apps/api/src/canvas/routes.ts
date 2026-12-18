import express, { type Request, type Response } from "express";
import { z } from "zod";
import { uploadReservation, uploadStatus } from "@probu/contracts";
import * as contract from "@probu/contracts/canvas";
import { ProjectError } from "../projects/service.js";
import type { FileHuman, FileService } from "../files/service.js";
import { streamFile, uploadFileContent } from "../files/http.js";
import { listQuery, unavailable, type canvasService } from "./service.js";
function parse<T>(
  schema: z.ZodType<T>,
  value: unknown,
  fail = () => new ProjectError(400, "INVALID_CANVAS_INPUT"),
) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw fail();
  return parsed.data;
}
function id(value: unknown) {
  return parse(z.uuid(), value, unavailable);
}
function actor(response: Response) {
  return response.locals.humanActor as FileHuman;
}
function project(request: Request, response: Response) {
  return { projectId: id(request.params.projectId), actor: actor(response) };
}
function fileScope(request: Request) {
  return {
    projectId: id(request.params.projectId),
    canvasId: id(request.params.canvasId),
  };
}
export function canvasRoutes(
  service: ReturnType<typeof canvasService>,
  files?: FileService,
) {
  const router = express.Router({ mergeParams: true });
  router.use(express.json({ limit: "1mb" }), (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get("/", async (req, res) =>
    res.json(
      await service.list(project(req, res), parse(listQuery, req.query)),
    ),
  );
  router.post("/", async (req, res) =>
    res.status(201).json(
      await service.mutate(project(req, res), null, {
        kind: "create",
        input: parse(contract.create, req.body),
      }),
    ),
  );
  router.get("/:canvasId", async (req, res) =>
    res.json(await service.detail(project(req, res), id(req.params.canvasId))),
  );
  router.patch("/:canvasId", async (req, res) =>
    res.json(
      await service.mutate(project(req, res), id(req.params.canvasId), {
        kind: "update",
        input: parse(contract.update, req.body),
      }),
    ),
  );
  router.delete("/:canvasId", async (req, res) => {
    const remove = () =>
      service.mutate(project(req, res), id(req.params.canvasId), {
        kind: "delete",
        input: parse(contract.remove, req.body),
      });
    res.json(await (files ? files.revoke(remove) : remove()));
  });
  router.post("/:canvasId/ops", async (req, res) =>
    res.json(
      await service.mutate(project(req, res), id(req.params.canvasId), {
        kind: "ops",
        input: parse(contract.batch, req.body),
      }),
    ),
  );
  async function storage(req: Request, res: Response) {
    if (files) return files;
    await service.detail(project(req, res), id(req.params.canvasId));
    throw new ProjectError(503, "FILE_STORAGE_UNAVAILABLE");
  }
  const collection = "/:canvasId/files",
    single = collection + "/:fileId";
  router.post(collection, async (req, res) =>
    res
      .status(201)
      .json(
        uploadStatus.parse(
          await (
            await storage(req, res)
          ).reserve(
            actor(res),
            fileScope(req),
            parse(uploadReservation.strict(), req.body),
          ),
        ),
      ),
  );
  router.get(single, async (req, res) =>
    res.json(
      uploadStatus.parse(
        await (
          await storage(req, res)
        ).status(actor(res), fileScope(req), id(req.params.fileId)),
      ),
    ),
  );
  router.delete(single, async (req, res) => {
    await (
      await storage(req, res)
    ).cancel(actor(res), fileScope(req), id(req.params.fileId));
    res.sendStatus(204);
  });
  router.put(single + "/content", async (req, res) =>
    uploadFileContent(
      req,
      res,
      await storage(req, res),
      actor(res),
      fileScope(req),
      id(req.params.fileId),
    ),
  );
  router.get(single + "/:purpose", async (req, res) => {
    if (req.params.purpose !== "preview" && req.params.purpose !== "download")
      throw unavailable();
    await streamFile(
      res,
      await storage(req, res),
      actor(res),
      fileScope(req),
      null,
      id(req.params.fileId),
      req.params.purpose === "preview",
    );
  });
  return router;
}
