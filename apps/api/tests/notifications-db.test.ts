import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import WebSocket from "ws";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { defaultNotificationPreferences } from "@probu/contracts";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { chatService } from "../src/chat/service.js";
import { createDatabase } from "../src/db/client.js";
import {
  chatMessages,
  notificationDeliveries as deliveries,
  projectMemberships,
  session,
  user,
  pushSubscriptions,
} from "../src/db/schema/index.js";
import { pushDelivery } from "../src/notifications/push.js";
import { notificationService } from "../src/notifications/service.js";
import { projectRealtime } from "../src/realtime/projects.js";
import type { PushTransport } from "../src/notifications/transport.js";

const configured = process.env.PROBU_NOTIFICATION_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
const config = {
  keyId: "test",
  publicKey: "public",
  vapid: {
    publicKey: "public",
    privateKey: "private",
    subject: "mailto:local@example.test",
  },
};
describe.skipIf(!configured)(
  "Notification security and durable delivery",
  () => {
    let database: ReturnType<typeof createDatabase>;
    let auth: ReturnType<typeof createHumanAuth>;
    let api: ReturnType<typeof request>;
    beforeAll(() => {
      const url = new URL(configured!);
      if (url.hostname !== "127.0.0.1" || url.pathname !== "/probu_plan25_test")
        throw new Error("Use isolated loopback probu_plan25_test");
      database = createDatabase(url, {});
      auth = createHumanAuth(database.db, {
        origin,
        secret: "plan25-disposable-notification-auth-secret",
        mail: async () => {},
      });
    });
    beforeEach(() => {
      api = request(
        createApp({
          database,
          auth,
          capabilities: { email: true, google: false, github: false },
        }),
      );
    });
    afterAll(async () => {
      await database?.close();
    });
    async function human() {
      const email = randomUUID() + "@example.test",
        password = "disposable-notification-password";
      await api
        .post("/api/auth/sign-up/email")
        .set("Origin", origin)
        .send({ email, password, name: "Local human" })
        .expect(200);
      const [row] = await database.db
        .update(user)
        .set({ emailVerified: true })
        .where(eq(user.email, email))
        .returning();
      const signed = await api
        .post("/api/auth/sign-in/email")
        .set("Origin", origin)
        .send({ email, password })
        .expect(200);
      const [bound] = await database.db
        .select()
        .from(session)
        .where(eq(session.userId, row!.id));
      return {
        id: row!.id,
        sessionId: bound!.id,
        cookie: (signed.headers["set-cookie"] as unknown as string[])[0]!.split(
          ";",
        )[0]!,
        kind: "human" as const,
      };
    }
    async function fixture() {
      const alice = await human(),
        bob = await human(),
        cara = await human();
      const created = await api
        .post("/api/projects")
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({
          name: "Notification test",
          icon: "folder",
          color: "teal",
          description: "",
          creationKey: randomUUID(),
        })
        .expect(201);
      const projectId = created.body.id as string;
      await database.db.insert(projectMemberships).values([
        { projectId, userId: bob.id },
        { projectId, userId: cara.id },
      ]);
      const rooms = await api
        .get(`/api/projects/${projectId}/chat/conversations`)
        .set("Cookie", alice.cookie)
        .expect(200);
      const notices = notificationService(database.db);
      await notices.update(bob.id, {
        ...defaultNotificationPreferences,
        push: true,
      });
      const installationId = randomUUID();
      const [device] = await database.db
        .insert(pushSubscriptions)
        .values({
          userId: bob.id,
          sessionId: bob.sessionId,
          installationId,
          label: "Local test",
          endpoint: "https://fcm.googleapis.com/test/" + randomUUID(),
          p256dh: "key",
          auth: "auth",
          keyId: config.keyId,
        })
        .returning();
      const chat = chatService(database.db, undefined, undefined, true);
      const hint = {
        projectId,
        conversationId: rooms.body.defaultId as string,
      };
      const identity = { userId: bob.id, sessionId: bob.sessionId };
      const send = async (body = "Local notification fixture", extra = {}) => {
        const sent = await chat.send(
          alice,
          hint.projectId,
          hint.conversationId,
          { body, submissionId: randomUUID(), ...extra },
        );
        return { ...hint, messageId: sent.id };
      };
      const queue = (
        transport: PushTransport = async () => ({ status: 201 }),
      ) =>
        pushDelivery(database.db, config, async (target, id, ttl) =>
          target.endpoint === device!.endpoint
            ? transport(target, id, ttl)
            : { status: 201 },
        );
      const due = async (messageId: string, overrides = {}) => {
        await database.db
          .update(deliveries)
          .set({ availableAt: new Date(0), ...overrides })
          .where(eq(deliveries.messageId, messageId));
      };
      return {
        alice,
        bob,
        cara,
        notices,
        chat,
        hint,
        identity,
        installationId,
        device: device!,
        send,
        queue,
        due,
        rooms: rooms.body.conversations as { id: string; kind: string }[],
      };
    }
    it("keeps DM and human-only alerts human scoped, generic by default and revocable", async () => {
      const f = await fixture();
      const dm = await api
        .post(`/api/projects/${f.hint.projectId}/chat/direct`)
        .set({ Origin: origin, Cookie: f.alice.cookie })
        .send({ teammateId: f.bob.id })
        .expect(200);
      for (const conversationId of [
        dm.body.id,
        f.rooms.find((r) => r.kind === "human")!.id,
      ]) {
        const sent = await f.chat.send(
          f.alice,
          f.hint.projectId,
          conversationId,
          { body: "Restricted fixture", submissionId: randomUUID() },
        );
        const hint = { ...f.hint, conversationId, messageId: sent.id };
        expect(await f.notices.present(f.bob, hint, "inApp")).toMatchObject({
          preview: "Restricted fixture",
        });
        await f.notices.update(f.bob.id, {
          ...defaultNotificationPreferences,
          push: true,
          nativePreview: true,
        });
        expect(await f.notices.present(f.bob, hint, "push")).toMatchObject({
          title: "New ProBu message",
          preview: null,
        });
        expect(
          await f.notices.present(f.bob, hint, "push", true),
        ).toMatchObject({
          preview: conversationId === dm.body.id ? "Restricted fixture" : null,
        });
        expect(
          await f.notices.present(
            { kind: "agent", id: f.bob.id } as never,
            hint,
            "push",
          ),
        ).toBeNull();
        if (conversationId === dm.body.id) {
          expect(await f.notices.present(f.cara, hint, "inApp")).toBeNull();
          expect(
            await f.notices.present(f.cara, hint, "push", true),
          ).toBeNull();
        }
      }
      const hint = await f.send();
      await database.db
        .delete(projectMemberships)
        .where(
          and(
            eq(projectMemberships.projectId, hint.projectId),
            eq(projectMemberships.userId, f.bob.id),
          ),
        );
      expect(await f.notices.present(f.bob, hint, "inApp")).toBeNull();
      await database.db
        .insert(projectMemberships)
        .values({ projectId: hint.projectId, userId: f.bob.id });
      expect(await f.notices.present(f.bob, hint, "push")).toBeNull();
      expect(
        (
          await api
            .get("/api/notifications/summary")
            .set("Cookie", f.bob.cookie)
            .expect(200)
        ).body.projects.find(
          (p: { projectId: string }) => p.projectId === hint.projectId,
        ).unread,
      ).toBe(0);
    });
    it("sends an inline reply once through Chat in the correct thread and requires the enrolled session", async () => {
      const f = await fixture();
      await f.notices.update(f.bob.id, {
        ...defaultNotificationPreferences,
        push: true,
        nativePreview: true,
      });
      const root = await f.send("Thread root");
      const source = await f.send("Thread message", {
        threadRootId: root.messageId,
      });
      const push = f.queue();
      const server = request(createApp({ database, auth, push }));
      try {
        const findDelivery = () =>
          database.db
            .select()
            .from(deliveries)
            .where(
              and(
                eq(deliveries.messageId, source.messageId),
                eq(deliveries.subscriptionId, f.device.id),
              ),
            );
        push.wake();
        await expect
          .poll(async () => (await findDelivery())[0]?.status, {
            timeout: 4000,
          })
          .toBe("sent");
        const [delivery] = await findDelivery();
        const endpoint = `/api/notifications/deliveries/${delivery!.id}`;
        const submit = (cookie: string, installationId = f.installationId) =>
          server
            .post(endpoint + "/reply")
            .set({ Origin: origin, Cookie: cookie })
            .send({ installationId, text: "Reply from the notification" });
        await submit(f.bob.cookie).expect(404);
        const display = await server
          .post(endpoint + "/display")
          .set({ Origin: origin, Cookie: f.bob.cookie })
          .send({ installationId: f.installationId })
          .expect(200);
        expect(display.body).toMatchObject({
          title: "Local human · #general",
          preview: "Thread message",
          group: expect.stringMatching(/^[a-f0-9]{64}$/),
        });
        await submit(f.bob.cookie, randomUUID()).expect(404);
        await submit(f.alice.cookie).expect(404);
        await submit(f.bob.cookie).expect(204);
        await submit(f.bob.cookie).expect(204);
        const replies = await database.db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.submissionId, delivery!.id));
        expect(replies).toHaveLength(1);
        expect(replies[0]).toMatchObject({
          authorId: f.bob.id,
          quoteId: source.messageId,
          threadRootId: root.messageId,
          body: "Reply from the notification",
        });
        await push.remove(f.identity, f.device.id);
        await submit(f.bob.cookie).expect(404);
      } finally {
        await push.close();
      }
    });
    it("validates mentions and retries without changing audience or unread on mute", async () => {
      const f = await fixture();
      await f.notices.update(f.bob.id, {
        ...defaultNotificationPreferences,
        push: true,
        audience: "dm-mentions",
      });
      const plain = await f.send();
      expect(await f.notices.present(f.bob, plain, "inApp")).toBeNull();
      const submissionId = randomUUID();
      const input = {
        body: "Mention fixture",
        submissionId,
        mentionIds: [f.bob.id, f.cara.id],
      };
      const first = await f.chat.send(
        f.alice,
        f.hint.projectId,
        f.hint.conversationId,
        input,
      );
      expect(
        (
          await f.chat.send(f.alice, f.hint.projectId, f.hint.conversationId, {
            ...input,
            mentionIds: [...input.mentionIds].reverse(),
          })
        ).id,
      ).toBe(first.id);
      await expect(
        f.chat.send(f.alice, f.hint.projectId, f.hint.conversationId, {
          ...input,
          mentionIds: [f.cara.id],
        }),
      ).rejects.toThrow();
      await expect(
        f.send("Spoofed mention", { mentionIds: [randomUUID()] }),
      ).rejects.toThrow();
      const hint = { ...f.hint, messageId: first.id };
      expect(await f.notices.present(f.bob, hint, "inApp")).not.toBeNull();
      const before = await f.chat.unreadSummary(f.bob);
      await f.notices.mute(f.bob, hint, true);
      expect(await f.notices.present(f.bob, hint, "inApp")).toBeNull();
      expect(await f.chat.unreadSummary(f.bob)).toEqual(before);
      await f.notices.mute(f.bob, hint, false);
      await f.notices.update(f.bob.id, {
        ...defaultNotificationPreferences,
        audience: "none",
      });
      expect(await f.notices.present(f.bob, hint, "inApp")).toBeNull();
      await api.get("/api/notifications/settings").expect(401);
      await api
        .put("/api/notifications/settings")
        .set({ Origin: "https://untrusted.test", Cookie: f.bob.cookie })
        .send(defaultNotificationPreferences)
        .expect(403);
    });
    it("recovers an expired lease across workers and arbitrates concurrent fanout", async () => {
      const f = await fixture(),
        hint = await f.send();
      let calls = 0;
      const transport: PushTransport = async () => {
        calls++;
        return { status: 201 };
      };
      const first = f.queue(transport),
        second = f.queue(transport);
      try {
        first.wake();
        second.wake();
        await expect
          .poll(
            async () =>
              (
                await database.db
                  .select()
                  .from(deliveries)
                  .where(eq(deliveries.messageId, hint.messageId))
              ).length,
          )
          .toBe(1);
        await first.close();
        await second.close();
        await f.due(hint.messageId, {
          status: "sending",
          leaseId: randomUUID(),
        });
        const restarted = f.queue(transport),
          peer = f.queue(transport);
        try {
          restarted.wake();
          peer.wake();
          await expect.poll(() => calls).toBe(1);
          await expect
            .poll(
              async () =>
                (
                  await database.db
                    .select()
                    .from(deliveries)
                    .where(eq(deliveries.messageId, hint.messageId))
                )[0]?.status,
            )
            .toBe("sent");
        } finally {
          await restarted.close();
          await peer.close();
        }
      } finally {
        await first.close();
        await second.close();
      }
    });
    it("recovers delayed messages for two installations with the remaining 24-hour TTL", async () => {
      const f = await fixture();
      const hint = await f.send();
      const expired = await f.send();
      const secondInstallation = randomUUID();
      const occurred = new Date(Date.now() - 20 * 60000);
      const expiredAt = new Date(Date.now() - 25 * 60 * 60000);
      await database.db
        .update(projectMemberships)
        .set({ joinedAt: expiredAt })
        .where(eq(projectMemberships.projectId, hint.projectId));
      await database.db
        .update(pushSubscriptions)
        .set({ enrolledAt: expiredAt })
        .where(eq(pushSubscriptions.id, f.device.id));
      await database.db.insert(pushSubscriptions).values({
        userId: f.bob.id,
        sessionId: f.bob.sessionId,
        installationId: secondInstallation,
        label: "Second browser",
        endpoint: "https://fcm.googleapis.com/test/" + secondInstallation,
        p256dh: "key",
        auth: "auth",
        keyId: config.keyId,
        enrolledAt: expiredAt,
      });
      for (const [message, at] of [
        [hint, occurred],
        [expired, expiredAt],
      ] as const) {
        await database.db
          .update(chatMessages)
          .set({ createdAt: at, notificationPendingAt: at })
          .where(eq(chatMessages.id, message.messageId));
      }
      const accepted = new Map<string, number>();
      const service = pushDelivery(
        database.db,
        config,
        async (target, id, ttl) => {
          if (
            target.endpoint === f.device.endpoint ||
            target.endpoint.endsWith("/" + secondInstallation)
          )
            accepted.set(id, ttl);
          return { status: 201 };
        },
      );
      try {
        service.wake();
        const rows = () =>
          database.db
            .select()
            .from(deliveries)
            .where(eq(deliveries.messageId, hint.messageId));
        await expect
          .poll(
            async () =>
              (await rows()).filter((row) => row.status === "sent").length,
            { timeout: 5000 },
          )
          .toBe(2);
        expect(accepted.size).toBe(2);
        expect(
          [...accepted.values()].every((ttl) => ttl > 84800 && ttl < 85200),
        ).toBe(true);
        expect(
          await database.db
            .select()
            .from(deliveries)
            .where(eq(deliveries.messageId, expired.messageId)),
        ).toHaveLength(0);
        for (const row of await rows()) {
          const installation =
            row.subscriptionId === f.device.id
              ? f.installationId
              : secondInstallation;
          expect(
            await service.display(f.identity, installation, row.id),
          ).toMatchObject({ delayed: true });
          expect(await service.link(f.identity, row.id)).toEqual(hint);
          expect(row.expiresAt.getTime()).toBe(
            occurred.getTime() + 7 * 24 * 60 * 60000,
          );
        }
        expect(await f.chat.unreadSummary(f.bob)).toContainEqual({
          projectId: hint.projectId,
          unread: 2,
        });
      } finally {
        await service.close();
      }
    });
    it.each([404, 410, 429, 500, 403])(
      "handles provider status %i without affecting committed messages",
      async (status) => {
        const f = await fixture(),
          hint = await f.send();
        let calls = 0;
        const push = f.queue(async () => {
          calls++;
          return { status, retryAfter: 60 };
        });
        try {
          push.wake();
          await expect
            .poll(
              async () =>
                (
                  await database.db
                    .select()
                    .from(deliveries)
                    .where(eq(deliveries.messageId, hint.messageId))
                ).length,
            )
            .toBe(1);
          await f.due(hint.messageId);
          push.wake();
          await expect.poll(() => calls).toBe(1);
          if ([404, 410].includes(status)) {
            await expect
              .poll(
                async () =>
                  (
                    await database.db
                      .select()
                      .from(pushSubscriptions)
                      .where(eq(pushSubscriptions.id, f.device.id))
                  ).length,
              )
              .toBe(0);
          } else {
            await expect
              .poll(
                async () =>
                  (
                    await database.db
                      .select()
                      .from(deliveries)
                      .where(eq(deliveries.messageId, hint.messageId))
                  )[0]?.status,
              )
              .toBe("pending");
          }
          expect(await f.chat.unreadSummary(f.bob)).toContainEqual({
            projectId: hint.projectId,
            unread: 1,
          });
        } finally {
          await push.close();
        }
      },
    );
    it("falls back after an unacknowledged foreground claim, while acknowledged display stays silent", async () => {
      const f = await fixture();
      let calls = 0;
      const push = f.queue(async () => {
        calls++;
        return { status: 201 };
      });
      try {
        const acknowledged = await f.send();
        expect(
          await push.coordinate(
            f.identity,
            f.installationId,
            acknowledged.messageId,
          ),
        ).toBe(true);
        await push.acknowledge(
          f.identity,
          f.installationId,
          acknowledged.messageId,
        );
        const missed = await f.send();
        expect(
          await push.coordinate(f.identity, f.installationId, missed.messageId),
        ).toBe(true);
        await f.due(acknowledged.messageId);
        await f.due(missed.messageId);
        push.wake();
        await expect.poll(() => calls).toBe(1);
        const shown = await database.db
          .select()
          .from(deliveries)
          .where(eq(deliveries.messageId, missed.messageId));
        await expect(
          push.display(
            { userId: f.cara.id, sessionId: f.cara.sessionId },
            f.installationId,
            shown[0]!.id,
          ),
        ).rejects.toThrow();
        const results = await Promise.allSettled([
          push.display(f.identity, f.installationId, shown[0]!.id),
          push.display(f.identity, f.installationId, shown[0]!.id),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(await f.chat.unreadSummary(f.bob)).toContainEqual({
          projectId: missed.projectId,
          unread: 2,
        });
      } finally {
        await push.close();
      }
    });
    it("rechecks read, mute, deletion and expired sessions immediately before native display", async () => {
      const f = await fixture();
      const push = f.queue();
      try {
        for (const reason of ["read", "mute", "delete", "session"] as const) {
          const hint = await f.send();
          await database.db.insert(deliveries).values({
            messageId: hint.messageId,
            subscriptionId: f.device.id,
            status: "sent",
            expiresAt: new Date(Date.now() + 60000),
          });
          const [delivery] = await database.db
            .select()
            .from(deliveries)
            .where(eq(deliveries.messageId, hint.messageId));
          if (reason === "read") {
            const history = await f.chat.history(
              f.bob,
              hint.projectId,
              hint.conversationId,
              { limit: 50 },
            );
            await f.chat.advanceSurface(
              f.bob,
              hint.projectId,
              hint.conversationId,
              { sequence: history.messages.at(-1)!.sequence },
            );
          }
          if (reason === "mute") await f.notices.mute(f.bob, hint, true);
          if (reason === "delete")
            await f.chat.changeMessage(
              f.alice,
              hint.projectId,
              hint.conversationId,
              hint.messageId,
              { version: 1 },
            );
          if (reason === "session")
            await database.db
              .update(session)
              .set({ expiresAt: new Date(0) })
              .where(eq(session.id, f.bob.sessionId));
          await expect(
            push.display(f.identity, f.installationId, delivery!.id),
          ).rejects.toThrow();
          await f.notices.mute(f.bob, hint, false);
        }
      } finally {
        await push.close();
      }
    });
    it("binds installations to the human session, bounds device count and denies silent account transfer", async () => {
      const f = await fixture();
      const push = f.queue();
      const input = {
        installationId: randomUUID(),
        label: "Local browser",
        endpoint: "https://fcm.googleapis.com/device/" + randomUUID(),
        p256dh: "key",
        auth: "auth",
      };
      try {
        const first = await push.enroll(f.identity, input);
        expect(await push.enroll(f.identity, input)).toEqual(first);
        await expect(
          push.enroll(
            { userId: f.cara.id, sessionId: f.cara.sessionId },
            input,
          ),
        ).rejects.toThrow();
        await push.remove(
          { userId: f.cara.id, sessionId: f.cara.sessionId },
          first.id,
        );
        expect((await push.list(f.identity)).map((row) => row.id)).toContain(
          first.id,
        );
        for (let index = 0; index < 8; index++)
          await push.enroll(f.identity, {
            ...input,
            installationId: randomUUID(),
            endpoint: "https://fcm.googleapis.com/device/" + randomUUID(),
          });
        await expect(
          push.enroll(f.identity, {
            ...input,
            installationId: randomUUID(),
            endpoint: "https://fcm.googleapis.com/device/" + randomUUID(),
          }),
        ).rejects.toThrow();
        await push.remove(f.identity, first.id);
        expect(
          (await push.list(f.identity)).map((row) => row.id),
        ).not.toContain(first.id);
        await expect(
          push.enroll(f.identity, {
            ...input,
            endpoint: "https://127.0.0.1/private",
          }),
        ).rejects.toThrow();
      } finally {
        await push.close();
      }
    });
    it("keeps surface reads monotonic across sessions and preserves a second unseen thread", async () => {
      const f = await fixture();
      const root = await f.send("First root"),
        second = await f.send("Second root");
      await f.send("First reply", { threadRootId: root.messageId });
      await f.send("Second reply", { threadRootId: second.messageId });
      await Promise.all(
        ["2", "1"].map((sequence) =>
          f.chat.advanceSurface(
            f.bob,
            f.hint.projectId,
            f.hint.conversationId,
            { sequence },
          ),
        ),
      );
      expect(await f.chat.unreadSummary(f.bob)).toContainEqual({
        projectId: f.hint.projectId,
        unread: 2,
      });
      await f.chat.advanceSurface(
        f.bob,
        f.hint.projectId,
        f.hint.conversationId,
        { sequence: "3", threadRootId: root.messageId },
      );
      expect(await f.chat.unreadSummary(f.bob)).toContainEqual({
        projectId: f.hint.projectId,
        unread: 1,
      });
      const fresh = chatService(database.db);
      expect(await fresh.unreadSummary(f.bob)).toContainEqual({
        projectId: f.hint.projectId,
        unread: 1,
      });
    });
    it("delivers account notifications outside the active project without exposing private metadata to a third human", async () => {
      const f = await fixture();
      const realtime = projectRealtime(database.db, auth);
      const server = createServer(createApp({ database, auth, realtime }));
      realtime.attach(server);
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("Missing test listener");
      const sockets: WebSocket[] = [];
      function watch(cookie: string) {
        const frames: string[] = [];
        const socket = new WebSocket(
          `ws://127.0.0.1:${address && typeof address !== "string" ? address.port : 0}/api/realtime/?EIO=4&transport=websocket`,
          { headers: { cookie, origin } },
        );
        sockets.push(socket);
        socket.on("message", (packet) => {
          const frame = packet.toString();
          frames.push(frame);
          if (frame.startsWith("0")) socket.send("40");
          if (frame === "2") socket.send("3");
          if (frame.startsWith("40")) socket.send('421["notifications:watch"]');
        });
        return frames;
      }
      try {
        const bob = watch(f.bob.cookie),
          cara = watch(f.cara.cookie);
        await expect
          .poll(
            () =>
              bob.includes('431[{"ok":true}]') &&
              cara.includes('431[{"ok":true}]'),
          )
          .toBe(true);
        const dm = await api
          .post(`/api/projects/${f.hint.projectId}/chat/direct`)
          .set({ Origin: origin, Cookie: f.alice.cookie })
          .send({ teammateId: f.bob.id })
          .expect(200);
        const chat = chatService(database.db, realtime.publishChat);
        const sent = await chat.send(f.alice, f.hint.projectId, dm.body.id, {
          body: "Never in Socket.IO payload",
          submissionId: randomUUID(),
        });
        await expect
          .poll(() => bob.some((frame) => frame.includes(sent.id)))
          .toBe(true);
        expect(
          cara.some(
            (frame) => frame.includes(sent.id) || frame.includes(dm.body.id),
          ),
        ).toBe(false);
        expect(bob.join()).not.toContain("Never in Socket.IO payload");
        await realtime.revoke(() =>
          database.db
            .delete(projectMemberships)
            .where(
              and(
                eq(projectMemberships.projectId, f.hint.projectId),
                eq(projectMemberships.userId, f.bob.id),
              ),
            ),
        );
        realtime.publish({ projectId: f.hint.projectId, domain: "members" });
        await expect
          .poll(() =>
            bob.some((frame) => frame.includes("notifications:reset")),
          )
          .toBe(true);
        await database.db
          .delete(session)
          .where(eq(session.id, f.bob.sessionId));
        await realtime.revoke(async () => {});
        await expect.poll(() => sockets[0]!.readyState).toBe(WebSocket.CLOSED);
      } finally {
        for (const socket of sockets) socket.terminate();
        await realtime.close();
      }
    });
  },
);
