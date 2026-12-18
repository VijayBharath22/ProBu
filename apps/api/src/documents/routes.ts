import {
  attachment,
  uploadReservation,
  uploadStatus,
  documentLimits,
  createDocumentFolderSchema,
  createDocumentSchema,
  deleteDocumentSchema,
  documentIdSchema,
  documentReceiptSchema,
  documentSearchQuerySchema,
  documentVisibilityReceiptSchema,
  setDocumentVisibilitySchema,
  updateDocumentFolderSchema,
  updateDocumentSchema,
} from "@probu/contracts";
import express, { type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { FileHuman, FileService } from "../files/service.js";
import { streamFile, uploadFileContent } from "../files/http.js";
import { ProjectError, type HumanActor } from "../projects/service.js";
import { documentUnavailable, folderUnavailable } from "./policy.js";
import type { documentService } from "./service.js";

function input<T>(schema: z.ZodType<T>, request: Request) {
  if (!request.is("application/json"))
    throw new ProjectError(415, "JSON_REQUIRED");
  const result = schema.safeParse(request.body);
  if (!result.success) throw new ProjectError(400, "INVALID_DOCUMENT_INPUT");
  return result.data;
}

function resourceId(value: unknown, unavailable = documentUnavailable) {
  const result = documentIdSchema.safeParse(value);
  if (!result.success) throw unavailable();
  return result.data;
}

function scope(
  request: Request,
  response: Response,
  unavailable = documentUnavailable,
) {
  return {
    actor: response.locals.humanActor as HumanActor,
    projectId: resourceId(request.params.projectId, unavailable),
  };
}

export function documentRoutes(
  service: ReturnType<typeof documentService>,
  files?: FileService,
) {
  const router = express.Router({ mergeParams: true });
  router.use(
    rateLimit({
      windowMs: 60_000,
      limit: 240,
      keyGenerator: (_request, response) =>
        (response.locals.humanActor as HumanActor).id,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { code: "RATE_LIMITED" },
    }),
    express.json({ limit: "16kb" }),
  );

  router.get("/tree", async (request, response) => {
    response.json(await service.tree(scope(request, response)));
  });
  router.post("/folders", async (request, response) => {
    const receipt = await service.createFolder(
      scope(request, response, folderUnavailable),
      input(createDocumentFolderSchema, request),
    );
    response.status(201).json(documentReceiptSchema.parse(receipt));
  });
  router.patch("/folders/:folderId", async (request, response) => {
    const receipt = await service.updateFolder(
      scope(request, response, folderUnavailable),
      resourceId(request.params.folderId, folderUnavailable),
      input(updateDocumentFolderSchema, request),
    );
    response.json(documentReceiptSchema.parse(receipt));
  });
  router.delete("/folders/:folderId", async (request, response) => {
    const receipt = await service.removeFolder(
      scope(request, response, folderUnavailable),
      resourceId(request.params.folderId, folderUnavailable),
      input(deleteDocumentSchema, request),
    );
    response.json(documentReceiptSchema.parse(receipt));
  });

  router.post("/", async (request, response) => {
    const receipt = await service.create(
      scope(request, response),
      input(createDocumentSchema, request),
    );
    response.status(201).json(documentReceiptSchema.parse(receipt));
  });
  router.get("/search", async (request, response) => {
    const query = documentSearchQuerySchema.safeParse(request.query);
    if (!query.success) throw new ProjectError(400, "INVALID_DOCUMENT_INPUT");
    response.json(await service.search(scope(request, response), query.data));
  });
  router.get("/:documentId", async (request, response) => {
    response.json(
      await service.detail(
        scope(request, response),
        resourceId(request.params.documentId),
      ),
    );
  });
  router.patch("/:documentId", async (request, response) => {
    const receipt = await service.update(
      scope(request, response),
      resourceId(request.params.documentId),
      input(updateDocumentSchema, request),
    );
    response.json(documentReceiptSchema.parse(receipt));
  });
  router.put("/:documentId/visibility", async (request, response) => {
    const receipt = await service.visibility(
      scope(request, response),
      resourceId(request.params.documentId),
      input(setDocumentVisibilitySchema, request),
    );
    response.json(documentVisibilityReceiptSchema.parse(receipt));
  });
  router.delete("/:documentId", async (request, response) => {
    const remove = () =>
      service.remove(
        scope(request, response),
        resourceId(request.params.documentId),
        input(deleteDocumentSchema, request),
      );
    const receipt = await (files ? files.revoke(remove) : remove());
    response.json(documentReceiptSchema.parse(receipt));
  });

  function fileContext(request: Request, response: Response) {
    const actor = response.locals.humanActor as FileHuman;
    const scope = {
      projectId: resourceId(request.params.projectId),
      documentId: resourceId(request.params.documentId),
    };
    return { actor, scope };
  }
  async function requireFiles(request: Request, response: Response) {
    if (files) return files;
    const { actor, scope } = fileContext(request, response);
    await service.detail(
      { actor, projectId: scope.projectId },
      scope.documentId,
    );
    throw new ProjectError(503, "FILE_STORAGE_UNAVAILABLE");
  }
  const fileCollection = "/:documentId/files";
  const filePath = fileCollection + "/:fileId";
  router.get(fileCollection, async (request, response) => {
    const service = await requireFiles(request, response);
    const { actor, scope } = fileContext(request, response);
    response.json(
      z
        .array(attachment)
        .max(documentLimits.attachments)
        .parse(await service.listDocument(actor, scope)),
    );
  });
  router.post(fileCollection, async (request, response) => {
    const service = await requireFiles(request, response);
    const { actor, scope } = fileContext(request, response);
    response
      .status(201)
      .json(
        uploadStatus.parse(
          await service.reserve(
            actor,
            scope,
            input(uploadReservation.strict(), request),
          ),
        ),
      );
  });
  router.get(filePath, async (request, response) => {
    const service = await requireFiles(request, response);
    const { actor, scope } = fileContext(request, response);
    response.json(
      uploadStatus.parse(
        await service.status(actor, scope, resourceId(request.params.fileId)),
      ),
    );
  });
  router.delete(filePath, async (request, response) => {
    const service = await requireFiles(request, response);
    const { actor, scope } = fileContext(request, response);
    await service.cancel(actor, scope, resourceId(request.params.fileId));
    response.sendStatus(204);
  });
  router.put(filePath + "/content", async (request, response) => {
    const service = await requireFiles(request, response);
    const { actor, scope } = fileContext(request, response);
    await uploadFileContent(
      request,
      response,
      service,
      actor,
      scope,
      resourceId(request.params.fileId),
    );
  });
  router.get(filePath + "/:purpose", async (request, response) => {
    const purpose = request.params.purpose;
    if (purpose !== "preview" && purpose !== "download")
      throw documentUnavailable();
    const service = await requireFiles(request, response);
    const { actor, scope } = fileContext(request, response);
    await streamFile(
      response,
      service,
      actor,
      scope,
      null,
      resourceId(request.params.fileId),
      purpose === "preview",
    );
  });
  return router;
}
