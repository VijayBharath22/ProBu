import {
  chatDelete,
  chatDetails,
  chatEdit,
  chatHistory,
  chatLinksPage,
  chatList,
  chatMessage,
  chatOverview,
  chatPage,
  chatReaction,
  chatRead,
  chatSurfaceRead,
  chatReceipt,
  chatSearch,
  chatSearchResults,
  chatSend,
  chatSharedLinks,
  chatThreadHistory,
  createChatChannel,
  fileTypes,
  projectIdSchema,
  startChatDm,
  uploadPolicy,
  uploadReservation,
  uploadStatus,
} from "@probu/contracts";
import express, { type Request, type Response } from "express";
import type { z } from "zod";
import { ProjectError, type HumanActor } from "../projects/service.js";
import { streamFile, uploadFileContent } from "../files/http.js";
import type { FileHuman, FileService } from "../files/service.js";
import { chatUnavailable } from "./policy.js";
import type { chatService } from "./service.js";

function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw new ProjectError(400, "INVALID_CHAT_INPUT");
  return result.data;
}

function json<T>(req: Request, schema: z.ZodType<T>) {
  if (!req.is("application/json")) throw new ProjectError(415, "JSON_REQUIRED");
  return parse(schema, req.body);
}

function param(req: Request, name: string) {
  const result = projectIdSchema.safeParse(req.params[name]);
  if (!result.success) throw chatUnavailable();
  return result.data;
}

export function chatRoutes(
  service: ReturnType<typeof chatService>,
  files?: FileService,
) {
  const router = express.Router({ mergeParams: true });
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  const actor = (res: Response): HumanActor => res.locals.humanActor;
  const fileActor = (res: Response): FileHuman => {
    const current = res.locals.humanActor as Partial<FileHuman>;
    if (!current.sessionId || !current.expiresAt) throw chatUnavailable();
    return current as FileHuman;
  };
  const project = (req: Request) => param(req, "projectId");
  const room = (req: Request) => param(req, "id");
  const message = (req: Request) => param(req, "messageId");
  const fileParam = (req: Request) => param(req, "fileId");
  const scope = (req: Request) => ({
    projectId: project(req),
    room: room(req),
  });
  const requireFiles = () => {
    if (!files) throw new ProjectError(503, "FILE_STORAGE_UNAVAILABLE");
    return files;
  };
  const roomPath = "/conversations/:id";
  const historyPath = roomPath + "/messages";
  const messagePath = historyPath + "/:messageId";
  const uploadPath = roomPath + "/uploads";
  const fileUploadPath = uploadPath + "/:fileId";
  const attachmentPath = messagePath + "/attachments/:fileId";

  router.get("/conversations", async (req, res) =>
    res.json(chatList.parse(await service.list(actor(res), project(req)))),
  );
  router.post("/channels", async (req, res) =>
    res
      .status(201)
      .json(
        chatReceipt.parse(
          await service.create(
            actor(res),
            project(req),
            json(req, createChatChannel),
          ),
        ),
      ),
  );
  router.post("/direct", async (req, res) =>
    res.json(
      chatReceipt.parse(
        await service.direct(
          actor(res),
          project(req),
          json(req, startChatDm).teammateId,
        ),
      ),
    ),
  );
  router.get(roomPath, async (req, res) =>
    res.json(
      chatDetails.parse(
        await service.detail(actor(res), project(req), room(req)),
      ),
    ),
  );
  router.get(historyPath, async (req, res) =>
    res.json(
      chatHistory.parse(
        await service.history(
          actor(res),
          project(req),
          room(req),
          parse(chatPage, req.query),
        ),
      ),
    ),
  );
  router.get(messagePath, async (req, res) =>
    res.json(
      chatMessage.parse(
        await service.message(
          actor(res),
          project(req),
          room(req),
          message(req),
        ),
      ),
    ),
  );
  router.get(messagePath + "/thread", async (req, res) =>
    res.json(
      chatThreadHistory.parse(
        await service.thread(
          actor(res),
          project(req),
          room(req),
          message(req),
          parse(chatPage, req.query),
        ),
      ),
    ),
  );
  router.get(roomPath + "/shared-links", async (req, res) =>
    res.json(
      chatSharedLinks.parse(
        await service.sharedLinks(
          actor(res),
          project(req),
          room(req),
          parse(chatLinksPage, req.query),
        ),
      ),
    ),
  );
  router.post("/search", async (req, res) =>
    res.json(
      chatSearchResults.parse(
        await service.search(actor(res), project(req), json(req, chatSearch)),
      ),
    ),
  );
  router.get("/overview", async (req, res) =>
    res.json(
      chatOverview.parse(await service.overview(actor(res), project(req))),
    ),
  );
  router.post(historyPath, async (req, res) =>
    res
      .status(201)
      .json(
        chatReceipt.parse(
          await service.send(
            actor(res),
            project(req),
            room(req),
            json(req, chatSend),
          ),
        ),
      ),
  );
  router.patch(messagePath, async (req, res) =>
    res.json(
      chatReceipt.parse(
        await service.changeMessage(
          actor(res),
          project(req),
          room(req),
          message(req),
          json(req, chatEdit),
        ),
      ),
    ),
  );
  router.delete(messagePath, async (req, res) =>
    res.json(
      chatReceipt.parse(
        await service.changeMessage(
          actor(res),
          project(req),
          room(req),
          message(req),
          json(req, chatDelete),
        ),
      ),
    ),
  );
  router.put(messagePath + "/reaction", async (req, res) =>
    res.json(
      chatReceipt.parse(
        await service.react(
          actor(res),
          project(req),
          room(req),
          message(req),
          json(req, chatReaction).emoji,
        ),
      ),
    ),
  );
  router.delete(messagePath + "/reaction", async (req, res) =>
    res.json(
      chatReceipt.parse(
        await service.react(
          actor(res),
          project(req),
          room(req),
          message(req),
          null,
        ),
      ),
    ),
  );
  router.put(roomPath + "/surface-read", async (req, res) =>
    res.json(
      chatReceipt.parse(
        await service.advanceSurface(
          actor(res),
          project(req),
          room(req),
          json(req, chatSurfaceRead),
        ),
      ),
    ),
  );
  router.put(roomPath + "/read-state", async (req, res) =>
    res.json(
      chatReceipt.parse(
        await service.advance(
          actor(res),
          project(req),
          room(req),
          json(req, chatRead).sequence,
        ),
      ),
    ),
  );
  router.get(roomPath + "/upload-policy", async (req, res) => {
    if (!files) {
      await service.detail(actor(res), project(req), room(req));
      res.json(
        uploadPolicy.parse({
          enabled: false,
          types: [...fileTypes.options],
          maxFileBytes: 10 * 1024 * 1024,
          maxMessageBytes: 25 * 1024 * 1024,
          maxAttachments: 4,
        }),
      );
      return;
    }
    await files.checkScope(fileActor(res), scope(req));
    res.json(uploadPolicy.parse(files.policy));
  });
  router.post(uploadPath, async (req, res) =>
    res
      .status(201)
      .json(
        uploadStatus.parse(
          await requireFiles().reserve(
            fileActor(res),
            scope(req),
            json(req, uploadReservation),
          ),
        ),
      ),
  );
  router.put(fileUploadPath + "/content", (req, res) =>
    uploadFileContent(
      req,
      res,
      requireFiles(),
      fileActor(res),
      scope(req),
      fileParam(req),
    ),
  );
  router.get(fileUploadPath, async (req, res) =>
    res.json(
      uploadStatus.parse(
        await requireFiles().status(fileActor(res), scope(req), fileParam(req)),
      ),
    ),
  );
  router.delete(fileUploadPath, async (req, res) => {
    await requireFiles().cancel(fileActor(res), scope(req), fileParam(req));
    res.sendStatus(204);
  });
  router.get(attachmentPath + "/download", (req, res) =>
    streamFile(
      res,
      requireFiles(),
      fileActor(res),
      scope(req),
      message(req),
      fileParam(req),
      false,
    ),
  );
  router.get(attachmentPath + "/preview", (req, res) =>
    streamFile(
      res,
      requireFiles(),
      fileActor(res),
      scope(req),
      message(req),
      fileParam(req),
      true,
    ),
  );
  router.delete(attachmentPath, async (req, res) =>
    res.json(
      chatReceipt.parse(
        await service.removeAttachment(
          actor(res),
          project(req),
          room(req),
          message(req),
          fileParam(req),
          json(req, chatDelete).version,
        ),
      ),
    ),
  );
  return router;
}
