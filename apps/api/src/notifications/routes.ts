import {
  notificationAlert,
  chatSend,
  notificationHint,
  notificationMute,
  notificationPreferences,
  notificationSubscription,
} from "@probu/contracts";
import { Router, json } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ProjectError } from "../projects/service.js";
import type { Database } from "../tasks/provision.js";
import type { chatService } from "../chat/service.js";
import type { pushDelivery } from "./push.js";
import { notificationService } from "./service.js";

type Identity = { userId: string; sessionId: string };
const unavailable = () => new ProjectError(404, "NOTIFICATION_UNAVAILABLE");

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new ProjectError(400, "INVALID_NOTIFICATION_INPUT");
  return parsed.data;
}
const uuid = z.uuid();
const scope = notificationHint.omit({ messageId: true });

export function notificationRoutes(
  db: Database,
  chat: Pick<ReturnType<typeof chatService>, "send">,
  push?: ReturnType<typeof pushDelivery>,
  changed?: (userId: string) => void,
) {
  const router = Router();
  const notifications = notificationService(db);
  const limit = rateLimit({
    windowMs: 60000,
    limit: 240,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });
  const current = (locals: { notificationIdentity?: Identity }) =>
    locals.notificationIdentity!;
  const actor = (locals: { notificationIdentity?: Identity }) => ({
    kind: "human" as const,
    id: current(locals).userId,
  });
  router.use(limit, json({ limit: "8kb" }));
  router.get("/settings", async (_req, res) => {
    res.json({
      preferences: notificationPreferences.parse(
        await notifications.preferences(current(res.locals).userId),
      ),
      push: push ? { publicKey: push.publicKey, keyId: push.keyId } : null,
      devices: push ? await push.list(current(res.locals)) : [],
    });
  });
  router.put("/settings", async (req, res) => {
    const identity = current(res.locals);
    const value = await notifications.update(
      identity.userId,
      parse(notificationPreferences, req.body),
    );
    changed?.(identity.userId);
    res.json(value);
  });
  router.get("/mutes/:projectId/:conversationId", async (req, res) => {
    const output = await notifications.mute(
      actor(res.locals),
      parse(scope, req.params),
    );
    if (!output) throw unavailable();
    res.json(output);
  });
  router.put("/mutes/:projectId/:conversationId", async (req, res) => {
    const output = await notifications.mute(
      actor(res.locals),
      parse(scope, req.params),
      parse(notificationMute, req.body).muted,
    );
    if (!output) throw unavailable();
    changed?.(current(res.locals).userId);
    res.json(output);
  });
  router.post("/installations", async (req, res) => {
    if (!push) throw unavailable();
    const value = await push.enroll(
      current(res.locals),
      parse(notificationSubscription, req.body),
    );
    changed?.(current(res.locals).userId);
    res.json(value);
  });
  router.delete("/installations/:id", async (req, res) => {
    if (!push) throw unavailable();
    await push.remove(current(res.locals), parse(uuid, req.params.id));
    changed?.(current(res.locals).userId);
    res.sendStatus(204);
  });
  router.post("/acknowledge", async (req, res) => {
    if (push) {
      const input = parse(
        z.strictObject({ installationId: uuid, messageId: uuid }),
        req.body,
      );
      await push.acknowledge(
        current(res.locals),
        input.installationId,
        input.messageId,
      );
    }
    res.sendStatus(204);
  });
  router.post("/present", async (req, res) => {
    const { installationId, active, ...hint } = parse(
      notificationHint
        .extend({
          installationId: uuid.optional(),
          active: z.boolean(),
        })
        .strict(),
      req.body,
    );
    const human = actor(res.locals);
    if (active) {
      if (
        installationId &&
        push &&
        (await notifications.eligible(db, human, hint, "push"))
      )
        await push.coordinate(
          current(res.locals),
          installationId,
          hint.messageId,
        );
      res.sendStatus(204);
      return;
    }
    const value = await notifications.present(human, hint, "inApp");
    if (!value) {
      res.sendStatus(204);
      return;
    }
    if (
      installationId &&
      push &&
      !(await push.coordinate(
        current(res.locals),
        installationId,
        hint.messageId,
      ))
    ) {
      res.sendStatus(204);
      return;
    }
    res.json(notificationAlert.parse(value));
  });
  router.post("/deliveries/:id/display", async (req, res) => {
    if (!push) throw unavailable();
    const { installationId, privatePreview } = parse(
      z.strictObject({
        installationId: uuid,
        privatePreview: z.boolean().optional(),
      }),
      req.body,
    );
    res.json(
      await push.display(
        current(res.locals),
        installationId,
        parse(uuid, req.params.id),
        privatePreview,
      ),
    );
  });
  router.post("/deliveries/:id/reply", async (req, res) => {
    if (!push) throw unavailable();
    const id = parse(uuid, req.params.id);
    const { installationId, text } = parse(
      z.strictObject({
        installationId: uuid,
        text: z.string().trim().min(1).max(1000),
      }),
      req.body,
    );
    const target = await push.link(current(res.locals), id, installationId);
    const input = parse(chatSend, {
      body: text,
      quoteId: target.messageId,
      threadRootId: target.threadRootId,
      submissionId: id,
    });
    await chat.send(
      actor(res.locals),
      target.projectId,
      target.conversationId,
      input,
    );
    res.sendStatus(204);
  });
  router.get("/deliveries/:id", async (req, res) => {
    if (!push) throw unavailable();
    res.json(
      notificationHint.parse(
        await push.link(current(res.locals), parse(uuid, req.params.id)),
      ),
    );
  });
  return router;
}
