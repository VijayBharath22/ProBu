import { pushDelivery } from "../src/notifications/push.js";
import {
  session,
  pushSubscriptions,
  notificationDeliveries,
} from "../src/db/schema/index.js";
import { notificationService } from "../src/notifications/service.js";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { chatService, type ChatChange } from "../src/chat/service.js";
import { visibleConversation } from "../src/chat/policy.js";
import { createDatabase } from "../src/db/client.js";
import {
  chatMessages,
  chatReactions,
  chatSharedActivity,
  user,
} from "../src/db/schema/index.js";

const configured = process.env.PROBU_CHAT_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
const password = "plan14-disposable-chat-password";

describe.skipIf(!configured)("persistent chat on disposable PostgreSQL", () => {
  let database: ReturnType<typeof createDatabase>;
  let api: ReturnType<typeof request>;

  beforeAll(() => {
    const url = new URL(configured!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/probu_plan14_test")
      throw new Error(
        "Use the disposable loopback probu_plan14_test database.",
      );
    database = createDatabase(url, {});
  });
  beforeEach(() => {
    const auth = createHumanAuth(database.db, {
      origin,
      secret: "disposable-plan14-chat-test-authentication",
      mail: async () => {},
    });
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

  async function human(name: string) {
    const email = randomUUID() + "@example.test";
    await api
      .post("/api/auth/sign-up/email")
      .set("Origin", origin)
      .send({ name, email, password })
      .expect(200);
    const [account] = await database.db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.email, email))
      .returning({ id: user.id });
    const signed = await api
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password })
      .expect(200);
    return {
      id: account!.id,
      cookie: (signed.headers["set-cookie"] as unknown as string[])[0]!.split(
        ";",
      )[0]!,
    };
  }

  async function project(owner: Awaited<ReturnType<typeof human>>) {
    const created = await api
      .post("/api/projects")
      .set({ Origin: origin, Cookie: owner.cookie })
      .send({
        name: "Chat project",
        color: "teal",
        icon: "folder",
        description: "",
        creationKey: randomUUID(),
      })
      .expect(201);
    const path = "/api/projects/" + created.body.id;
    const issued = await api
      .post(path + "/invitations")
      .set({ Origin: origin, Cookie: owner.cookie })
      .expect(201);
    return {
      id: created.body.id as string,
      path,
      chat: path + "/chat",
      code: issued.body.code as string,
    };
  }

  it("persists push fanout, retries and revocation without blocking Chat", async () => {
    const alice = await human("Push author");
    const bob = await human("Push reader");
    const p = await project(alice);
    await join(p, bob);
    const conversations = (
      await api
        .get(p.chat + "/conversations")
        .set({ Cookie: bob.cookie })
        .expect(200)
    ).body;
    const conversationId = conversations.defaultId;
    const [bound] = await database.db
      .select()
      .from(session)
      .where(eq(session.userId, bob.id));
    const settings = notificationService(database.db);
    await settings.update(bob.id, {
      inApp: true,
      push: true,
      audience: "all",
      sound: false,
      inAppPreview: true,
      nativePreview: false,
    });
    const installationId = randomUUID();
    const [device] = await database.db
      .insert(pushSubscriptions)
      .values({
        installationId,
        userId: bob.id,
        sessionId: bound!.id,
        label: "Disposable device",
        endpoint: "https://fcm.googleapis.com/test/" + installationId,
        p256dh: "public",
        auth: "auth",
        keyId: "local",
      })
      .returning();
    const calls: string[] = [];
    const push = pushDelivery(
      database.db,
      {
        keyId: "local",
        publicKey: "public",
        vapid: {
          subject: "mailto:operator@example.test",
          publicKey: "public",
          privateKey: "local",
        },
      },
      async (_target, id) => {
        calls.push(id);
        return { status: calls.length === 1 ? 503 : 201 };
      },
    );
    const chat = chatService(database.db, undefined, undefined, true);
    try {
      const receipt = await chat.send(
        { kind: "human", id: alice.id },
        p.id,
        conversationId,
        { body: "Private queue fixture", submissionId: randomUUID() },
      );
      push.wake();
      const deadline = Date.now() + 10000;
      while (calls.length < 2 && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 50));
      expect(calls).toHaveLength(2);
      expect(calls[0]).toBe(calls[1]);
      const [delivery] = await database.db
        .select()
        .from(notificationDeliveries)
        .where(eq(notificationDeliveries.messageId, receipt.id));
      expect(delivery!.subscriptionId).toBe(device!.id);
      const identity = { userId: bob.id, sessionId: bound!.id };
      const content = await push.display(
        identity,
        installationId,
        delivery!.id,
      );
      expect(content).toEqual({ title: "New ProBu message", preview: null });
      await expect(
        push.display(identity, installationId, delivery!.id),
      ).rejects.toThrow();
      expect(await push.link(identity, delivery!.id)).toMatchObject({
        messageId: receipt.id,
      });
      await database.db.delete(session).where(eq(session.id, bound!.id));
      await expect(push.link(identity, delivery!.id)).rejects.toThrow();
    } finally {
      await push.close();
    }
  }, 15000);

  it("persists one-level threads separately from room history and quoted replies", async () => {
    const [alice, bob] = await Promise.all([
      human("Thread author"),
      human("Thread reader"),
    ]);
    const p = await project(alice);
    await join(p, bob);
    const a = { Origin: origin, Cookie: alice.cookie };
    const b = { Origin: origin, Cookie: bob.cookie };
    const { body: list } = await api
      .get(p.chat + "/conversations")
      .set(a)
      .expect(200);
    const route = (id: string) => p.chat + "/conversations/" + id + "/messages";
    const path = route(list.defaultId);
    const otherPath = route(
      list.conversations.find(({ kind }: { kind: string }) => kind === "human")
        .id,
    );
    const send = (body: string, threadRootId?: string) => ({
      body,
      threadRootId,
      submissionId: randomUUID(),
    });
    const root = (
      await api.post(path).set(a).send(send("Root message")).expect(201)
    ).body.id;
    const payload = send("First threaded reply", root);
    const reply = (await api.post(path).set(b).send(payload).expect(201)).body
      .id;
    expect(
      (await api.post(path).set(b).send(payload).expect(201)).body.id,
    ).toBe(reply);
    await api
      .post(path)
      .set(b)
      .send({ ...payload, threadRootId: undefined })
      .expect(409);
    await api.post(path).set(a).send(send("Nested", reply)).expect(404);
    await api
      .post(otherPath)
      .set(a)
      .send(send("Wrong conversation", root))
      .expect(404);
    const quoted = (
      await api
        .post(path)
        .set(a)
        .send({ ...send("Inline quote"), quoteId: root })
        .expect(201)
    ).body.id;
    const second = (
      await api
        .post(path)
        .set(a)
        .send(send("Second threaded reply", root))
        .expect(201)
    ).body.id;

    const room = (
      await api
        .get(path + "?view=room")
        .set(b)
        .expect(200)
    ).body;
    expect(room.latestSequence).toBe("4");
    expect(room.older).toBeNull();
    expect(room.newer).toBeNull();
    expect(room.messages.map(({ id }: { id: string }) => id)).toEqual([
      root,
      quoted,
    ]);
    expect(room.messages[0].threadReplyCount).toBe(2);
    expect(room.messages[1].quote).toMatchObject({ available: true, id: root });
    expect((await api.get(path).set(b).expect(200)).body.messages).toHaveLength(
      4,
    );
    expect(
      (
        await api
          .get(path + "/" + reply)
          .set(a)
          .expect(200)
      ).body.threadRootId,
    ).toBe(root);
    const notices = notificationService(database.db);
    const hint = {
      projectId: p.id,
      conversationId: list.defaultId,
      messageId: root,
    };
    expect(
      await notices.present({ kind: "human", id: bob.id }, hint, "inApp"),
    ).not.toBeNull();
    expect(
      await notices.present({ kind: "human", id: alice.id }, hint, "inApp"),
    ).toBeNull();
    const outsider = await human("Notification outsider");
    expect(
      await notices.present({ kind: "human", id: outsider.id }, hint, "inApp"),
    ).toBeNull();
    await notices.mute({ kind: "human", id: bob.id }, hint, true);
    expect(
      await notices.present({ kind: "human", id: bob.id }, hint, "inApp"),
    ).toBeNull();
    await notices.mute({ kind: "human", id: bob.id }, hint, false);
    await api.get("/api/notifications/settings").set(b).expect(200);
    await api
      .put("/api/notifications/settings")
      .set({ ...b, Origin: "https://untrusted.example" })
      .send({})
      .expect(403);
    const scopePath = p.chat + "/conversations/" + list.defaultId;
    const stream = (await api.get(path).set(b).expect(200)).body.messages;
    const topSequence = stream
      .filter((m: { threadRootId: string | null }) => !m.threadRootId)
      .at(-1).sequence;
    await api
      .put(scopePath + "/surface-read")
      .set(b)
      .send({ sequence: topSequence })
      .expect(200);
    const unread = (
      await api
        .get(p.chat + "/conversations")
        .set(b)
        .expect(200)
    ).body.conversations.find(
      (c: { id: string }) => c.id === list.defaultId,
    ).unread;
    expect(unread).toBe(
      stream.filter(
        (m: { threadRootId: string | null; author: { id: string } }) =>
          m.threadRootId && m.author.id !== bob.id,
      ).length,
    );
    const summary = (
      await api.get("/api/notifications/summary").set(b).expect(200)
    ).body.projects;
    expect(
      summary.find((entry: { projectId: string }) => entry.projectId === p.id)
        .unread,
    ).toBeGreaterThanOrEqual(1);
    const replySequence = stream
      .filter((m: { threadRootId: string | null }) => m.threadRootId === root)
      .at(-1).sequence;
    await api
      .put(scopePath + "/surface-read")
      .set(b)
      .send({ sequence: replySequence, threadRootId: root })
      .expect(200);
    expect(
      (
        await api
          .get(p.chat + "/conversations")
          .set(b)
          .expect(200)
      ).body.conversations.find((c: { id: string }) => c.id === list.defaultId)
        .unread,
    ).toBe(0);
    await api
      .put(scopePath + "/surface-read")
      .set(b)
      .send({ sequence: replySequence })
      .expect(404);
    await api.get("/api/notifications/summary").expect(401);
    const threadPath = `${path}/${root}/thread`;
    const latest = (
      await api
        .get(threadPath + "?limit=1")
        .set(b)
        .expect(200)
    ).body;
    expect(latest.root.id).toBe(root);
    expect(latest.messages.map(({ id }: { id: string }) => id)).toEqual([
      second,
    ]);
    const earlier = (
      await api
        .get(threadPath + "?before=" + latest.older)
        .set(a)
        .expect(200)
    ).body;
    expect(earlier.messages.map(({ id }: { id: string }) => id)).toEqual([
      reply,
    ]);
    expect(earlier.older).toBeNull();
    expect(earlier.newer).toBe("2");
    await api
      .get(threadPath + "?around=" + quoted)
      .set(a)
      .expect(404);
    await api.get(`${path}/${reply}/thread`).set(a).expect(404);

    const [deleted, raced] = await Promise.all([
      api
        .delete(path + "/" + root)
        .set(a)
        .send({ version: 1 }),
      api.post(path).set(b).send(send("Racing reply", root)),
    ]);
    expect(deleted.status).toBe(200);
    expect([201, 404]).toContain(raced.status);
    await api.post(path).set(b).send(send("After deletion", root)).expect(404);
    const closed = (await api.get(threadPath).set(b).expect(200)).body;
    expect(closed.root).toMatchObject({ body: null, deleted: true });
    expect(closed.messages).toContainEqual(
      expect.objectContaining({ id: reply }),
    );
  }, 20_000);

  function join(
    p: Awaited<ReturnType<typeof project>>,
    member: Awaited<ReturnType<typeof human>>,
  ) {
    return api
      .post("/api/project-invitations/accept")
      .set({ Origin: origin, Cookie: member.cookie })
      .send({ code: p.code })
      .expect(200);
  }

  it("preserves ordered history, deduplicates sends and redacts deleted content", async () => {
    const alice = await human("Alice");
    const bob = await human("Bob");
    const outsider = await human("Outside");
    const p = await project(alice);
    const a = { Origin: origin, Cookie: alice.cookie };
    const b = { Origin: origin, Cookie: bob.cookie };
    const list = await api
      .get(p.chat + "/conversations")
      .set(a)
      .expect(200);
    expect(list.headers["cache-control"]).toBe("private, no-store");
    expect(
      list.body.conversations
        .map(({ name, kind }: { name: string; kind: string }) => [name, kind])
        .sort(),
    ).toEqual([
      ["general", "shared"],
      ["team-private", "human"],
    ]);
    const id = list.body.defaultId as string;
    const path = p.chat + "/conversations/" + id;
    const payload = {
      body: "unique deleted secret https://example.test/private",
      submissionId: randomUUID(),
    };
    const send = () =>
      api
        .post(path + "/messages")
        .set(a)
        .send(payload)
        .expect(201);
    const first = await send();
    const duplicate = await Promise.all([send(), send()]);
    expect(duplicate.map((r) => r.body.id)).toEqual([
      first.body.id,
      first.body.id,
    ]);
    await join(p, bob);
    const before = await api
      .get(p.chat + "/conversations")
      .set(b)
      .expect(200);
    expect(
      before.body.conversations.find((c: { id: string }) => c.id === id).unread,
    ).toBe(0);
    const second = await api
      .post(path + "/messages")
      .set(a)
      .send({
        body: "Reply body",
        quoteId: first.body.id,
        submissionId: randomUUID(),
      })
      .expect(201);
    const newest = await api
      .get(path + "/messages?limit=1")
      .set(b)
      .expect(200);
    expect(newest.body.messages[0]).toMatchObject({
      id: second.body.id,
      sequence: "2",
      quote: { available: true, id: first.body.id, excerpt: payload.body },
    });
    const earlier = await api
      .get(path + "/messages?limit=1&before=" + newest.body.older)
      .set(b)
      .expect(200);
    expect(
      earlier.body.messages.map((m: { sequence: string }) => m.sequence),
    ).toEqual(["1"]);
    expect(earlier.body.newer).toBe("1");
    await Promise.all(
      ["2", "1"].map((sequence) =>
        api
          .put(path + "/read-state")
          .set(b)
          .send({ sequence })
          .expect(200),
      ),
    );
    const after = await api
      .get(p.chat + "/conversations")
      .set(b)
      .expect(200);
    expect(
      after.body.conversations.find((c: { id: string }) => c.id === id).unread,
    ).toBe(0);
    const original = path + "/messages/" + first.body.id;
    await api
      .patch(original)
      .set(b)
      .send({ body: "No", version: 1 })
      .expect(404);
    await api
      .put(original + "/reaction")
      .set(b)
      .send({ emoji: "👍" })
      .expect(200);
    await api
      .put(original + "/reaction")
      .set(b)
      .send({ emoji: "❤️" })
      .expect(200);
    const [reaction] = await database.db
      .select()
      .from(chatReactions)
      .where(eq(chatReactions.messageId, first.body.id));
    expect(reaction?.emoji).toBe("❤️");
    const edits = await Promise.all(
      ["unique deleted secret edited", "unique deleted secret revised"].map(
        (body) => api.patch(original).set(a).send({ body, version: 1 }),
      ),
    );
    expect(edits.map((response) => response.status).sort()).toEqual([200, 409]);
    await api.delete(original).set(a).send({ version: 2 }).expect(200);
    expect((await send()).body.id).toBe(first.body.id);
    const updated = await api
      .get(path + "/messages")
      .set(b)
      .expect(200);
    expect(updated.body.messages[0]).toMatchObject({
      deleted: true,
      body: null,
      deletedBy: alice.id,
      reactions: [],
    });
    expect(updated.body.messages[1].quote).toEqual({ available: false });
    await api
      .get(path + "/messages?around=" + first.body.id)
      .set(b)
      .expect(404);
    expect(
      (
        await api
          .post(p.chat + "/search")
          .set(b)
          .send({ term: "unique deleted secret" })
          .expect(200)
      ).body.matches,
    ).toEqual([]);
    expect(
      (
        await api
          .get(path + "/shared-links")
          .set(b)
          .expect(200)
      ).body.links,
    ).toEqual([]);
    await api
      .get(path + "/messages")
      .set("Cookie", outsider.cookie)
      .expect(404, { code: "CHAT_UNAVAILABLE" });
    await api.get(path + "/messages").expect(401);
    expect(
      await database.db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.conversationId, id)),
    ).toHaveLength(2);
  }, 20_000);

  it("keeps restricted scopes out of all shared projections and restores the DM after rejoin", async () => {
    const alice = await human("Alice private");
    const bob = await human("Bob private");
    const cara = await human("Cara");
    const p = await project(alice);
    await join(p, bob);
    await join(p, cara);
    const a = { Origin: origin, Cookie: alice.cookie };
    const b = { Origin: origin, Cookie: bob.cookie };
    const c = { Origin: origin, Cookie: cara.cookie };
    const [fromAlice, fromBob] = await Promise.all([
      api
        .post(p.chat + "/direct")
        .set(a)
        .send({ teammateId: bob.id })
        .expect(200),
      api
        .post(p.chat + "/direct")
        .set(b)
        .send({ teammateId: alice.id })
        .expect(200),
    ]);
    const dm = fromAlice.body.id as string;
    expect(fromBob.body.id).toBe(dm);
    const seeded = (
      await api
        .get(p.chat + "/conversations")
        .set(a)
        .expect(200)
    ).body;
    const humanOnly = seeded.conversations.find(
      (row: { kind: string }) => row.kind === "human",
    ).id as string;
    const shared = seeded.defaultId as string;
    const privatePath = p.chat + "/conversations/" + dm;
    const humanPath = p.chat + "/conversations/" + humanOnly;
    const eventLog: ChatChange[] = [];
    const service = chatService(database.db, (event) => eventLog.push(event));
    const actor = { kind: "human", id: alice.id } as const;
    const input = {
      body: "private-scope unique-marker https://example.test/real-link",
      submissionId: randomUUID(),
    };
    const receipt = await service.send(actor, p.id, dm, input);
    expect(await service.send(actor, p.id, dm, input)).toEqual(receipt);
    expect(eventLog.map((event) => event.kind)).toEqual(["dm"]);
    await expect(
      service.send(actor, p.id, shared, { ...input, quoteId: receipt.id }),
    ).rejects.toMatchObject({ status: 404 });
    expect(eventLog).toHaveLength(1);
    const humanRoot = await api
      .post(humanPath + "/messages")
      .set(c)
      .send({ body: "human-scope unique-marker", submissionId: randomUUID() })
      .expect(201);
    const humanReply = await api
      .post(humanPath + "/messages")
      .set(b)
      .send({
        body: "restricted-thread-content",
        threadRootId: humanRoot.body.id,
        submissionId: randomUUID(),
      })
      .expect(201);
    const privateReply = await api
      .post(privatePath + "/messages")
      .set(b)
      .send({
        body: "restricted-thread-content",
        threadRootId: receipt.id,
        submissionId: randomUUID(),
      })
      .expect(201);
    const humanThreadPath =
      humanPath + "/messages/" + humanRoot.body.id + "/thread";
    const privateThreadPath =
      privatePath + "/messages/" + receipt.id + "/thread";
    expect(
      (await api.get(humanThreadPath).set(c).expect(200)).body.messages[0].id,
    ).toBe(humanReply.body.id);
    expect(
      (await api.get(privateThreadPath).set(a).expect(200)).body.messages[0].id,
    ).toBe(privateReply.body.id);
    await api
      .get(privateThreadPath)
      .set(c)
      .expect(404, { code: "CHAT_UNAVAILABLE" });
    await api
      .get(privatePath + "/messages/" + privateReply.body.id)
      .set(c)
      .expect(404);
    await api.get(humanThreadPath).expect(401);
    const sharedRoom = p.chat + "/conversations/" + shared;
    await api
      .post(sharedRoom + "/messages")
      .set(a)
      .send({ body: "shared-scope unique-marker", submissionId: randomUUID() })
      .expect(201);
    await api
      .post(p.chat + "/channels")
      .set(c)
      .send({ name: "new-channel", kind: "human" })
      .expect(201);
    await api
      .post(p.chat + "/channels")
      .set(c)
      .send({ name: "new-channel", kind: "shared" })
      .expect(409);
    for (const suffix of [
      "",
      "/messages",
      "/messages?around=" + receipt.id,
      "/shared-links",
    ])
      await api
        .get(privatePath + suffix)
        .set(c)
        .expect(404, { code: "CHAT_UNAVAILABLE" });
    await api
      .put(privatePath + "/read-state")
      .set(c)
      .send({ sequence: "1" })
      .expect(404);
    await api
      .put(privatePath + "/messages/" + receipt.id + "/reaction")
      .set(c)
      .send({ emoji: "👍" })
      .expect(404);
    expect(
      JSON.stringify(
        (
          await api
            .get(p.chat + "/conversations")
            .set(c)
            .expect(200)
        ).body,
      ),
    ).not.toContain(dm);
    const search = await api
      .post(p.chat + "/search")
      .set(c)
      .send({ term: "unique-marker", limit: 1 })
      .expect(200);
    expect(search.body.matches[0].kind).toBe("shared");
    const searchNext = await api
      .post(p.chat + "/search")
      .set(c)
      .send({ term: "unique-marker", before: search.body.next })
      .expect(200);
    expect(
      searchNext.body.matches.map((row: { kind: string }) => row.kind),
    ).toEqual(["human"]);
    expect(
      (
        await api
          .get(p.chat + "/overview")
          .set(b)
          .expect(200)
      ).body.map((r: { kind: string }) => r.kind),
    ).toEqual(["shared"]);
    expect(
      (
        await api
          .get(privatePath + "/shared-links")
          .set(b)
          .expect(200)
      ).body.links[0].url,
    ).toBe("https://example.test/real-link");
    const unsupported = {
      kind: "agent",
      id: alice.id,
    } as unknown as typeof actor;
    expect(
      await visibleConversation(database.db, unsupported, p.id, humanOnly),
    ).toBeUndefined();
    expect(
      await visibleConversation(database.db, unsupported, p.id, dm),
    ).toBeUndefined();

    await api
      .delete(p.path + "/members/me")
      .set(b)
      .expect(204);
    await api.get(privateThreadPath).set(a).expect(404);
    await api.get(humanThreadPath).set(b).expect(404);
    await api
      .get(privatePath + "/messages")
      .set(a)
      .expect(404);
    await api
      .get(privatePath + "/messages")
      .set(b)
      .expect(404);
    const nextInvite = await api
      .post(p.path + "/invitations")
      .set(a)
      .expect(201);
    await join({ ...p, code: nextInvite.body.code }, bob);
    expect(
      (
        await api
          .get(privatePath + "/messages")
          .set(b)
          .expect(200)
      ).body.messages[0].id,
    ).toBe(receipt.id);
    expect(
      (
        await api
          .get(p.chat + "/conversations")
          .set(b)
          .expect(200)
      ).body.conversations.find((r: { id: string }) => r.id === dm).unread,
    ).toBe(0);
    expect(
      await database.db
        .select()
        .from(chatSharedActivity)
        .where(
          and(
            eq(chatSharedActivity.projectId, p.id),
            eq(chatSharedActivity.conversationId, humanOnly),
          ),
        ),
    ).toEqual([]);
  }, 20_000);
});
