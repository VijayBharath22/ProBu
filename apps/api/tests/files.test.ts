import { randomUUID } from "node:crypto";
import {
  chmod,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { createDatabase } from "../src/db/client.js";
import {
  chatFileBindings,
  chatMessages,
  fileUsage,
  session,
  storedFiles,
  user,
} from "../src/db/schema/index.js";
import { fileConfig } from "../src/files/config.js";
import { fileService, type FileHuman } from "../src/files/service.js";
import { localStorage, type LocalFiles } from "../src/files/storage.js";
import { declareFile, validateContents } from "../src/files/validation.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function privateTempDir() {
  const dir = await mkdtemp(join(tmpdir(), "probu-files-test-"));
  await chmod(dir, 0o700);
  return dir;
}

describe("file storage adapter, config and validation", () => {
  let root: string;

  beforeAll(async () => {
    root = await privateTempDir();
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("reads default and custom file configuration", () => {
    const defaults = fileConfig({});
    expect(defaults.policy.enabled).toBe(false);
    expect(defaults.policy.maxFileBytes).toBe(10 * 1024 * 1024);
    expect(defaults.policy.maxAttachments).toBe(4);
    expect(defaults.policy.maxMessageBytes).toBe(25 * 1024 * 1024);
    expect(defaults.uploaderBytes).toBe(250 * 1024 * 1024);

    const custom = fileConfig({
      FILE_STORAGE_ROOT: root,
      FILE_MAX_BYTES: "2048",
      FILE_MESSAGE_MAX_ATTACHMENTS: "2",
      FILE_ALLOWED_TYPES: "image/png, application/pdf",
    });
    expect(custom.policy.enabled).toBe(true);
    expect(custom.policy.maxFileBytes).toBe(2048);
    expect(custom.policy.maxAttachments).toBe(2);
    expect(custom.policy.types).toEqual(["image/png", "application/pdf"]);
  });

  it("enforces private storage root rules and round-trips objects", async () => {
    const badPerm = await privateTempDir();
    await chmod(badPerm, 0o755);
    await expect(localStorage(badPerm, 1024)).rejects.toThrow();
    await rm(badPerm, { recursive: true, force: true });

    const linkPath = join(tmpdir(), `probu-link-${randomUUID()}`);
    await symlink(root, linkPath);
    await expect(localStorage(linkPath, 1024)).rejects.toThrow();
    await rm(linkPath, { force: true });

    const local = await localStorage(root, 1024);
    const key = `${randomUUID()}.original`;
    const payload = Buffer.from("hello probu attachment");
    await local.storage.put(
      key,
      Readable.from(payload),
      new AbortController().signal,
      payload.length,
    );

    const stream = await local.storage.read(key, new AbortController().signal);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks)).toEqual(payload);

    await expect(
      local.storage.read("../escape.original", new AbortController().signal),
    ).rejects.toThrow();
    await local.storage.delete(key);
    await local.storage.delete(key); // idempotent
  });

  it("validates allowed filenames, content signatures and generates WebP previews", async () => {
    const allowed = fileConfig({}).policy.types;
    expect(declareFile("diagram.png", "image/png", allowed).mediaType).toBe(
      "image/png",
    );
    expect(declareFile("notes.md", "text/plain", allowed).mediaType).toBe(
      "text/markdown",
    );
    expect(() => declareFile(".env", undefined, allowed)).toThrow();
    expect(() => declareFile("payload.exe.png", undefined, allowed)).toThrow();
    expect(() => declareFile("bad/name.png", undefined, allowed)).toThrow();
    expect(() => declareFile("vector.svg", "image/svg+xml", allowed)).toThrow();

    const png = await sharp({
      create: {
        width: 64,
        height: 48,
        channels: 3,
        background: { r: 40, g: 120, b: 140 },
      },
    })
      .png()
      .toBuffer();
    const pngPath = join(root, "sample.png");
    await writeFile(pngPath, png);
    const preview = await validateContents(
      pngPath,
      "image/png",
      new AbortController().signal,
    );
    expect(preview).toBeInstanceOf(Buffer);
    expect(preview!.subarray(0, 4).toString()).toBe("RIFF");

    const spoofPath = join(root, "spoof.png");
    await writeFile(spoofPath, Buffer.from("not a png"));
    await expect(
      validateContents(spoofPath, "image/png", new AbortController().signal),
    ).rejects.toThrow();

    const binTxtPath = join(root, "bin.txt");
    await writeFile(binTxtPath, Buffer.from([0x61, 0x00, 0x62]));
    await expect(
      validateContents(binTxtPath, "text/plain", new AbortController().signal),
    ).rejects.toThrow();

    const pdfPath = join(root, "doc.pdf");
    await writeFile(pdfPath, Buffer.from("%PDF-1.7\n%test\n"));
    await expect(
      validateContents(
        pdfPath,
        "application/pdf",
        new AbortController().signal,
      ),
    ).resolves.toBeUndefined();
  });
});

const configured =
  process.env.PROBU_FILES_TEST_DATABASE_URL ??
  process.env.PROBU_CHAT_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
const password = "plan15-disposable-files-password";

describe.skipIf(!configured)(
  "chat attachments on disposable PostgreSQL",
  () => {
    let database: ReturnType<typeof createDatabase>;
    let storageRoot: string;
    let filesSvc: ReturnType<typeof fileService>;
    let api: ReturnType<typeof request>;
    let app: ReturnType<typeof createApp>;
    let local: LocalFiles;

    beforeAll(async () => {
      const url = new URL(configured!);
      if (url.hostname !== "127.0.0.1") {
        throw new Error("Use a disposable loopback PostgreSQL database.");
      }
      database = createDatabase(url, {});
      storageRoot = await privateTempDir();
    });

    beforeEach(async () => {
      await filesSvc?.close();
      const cfg = fileConfig({
        FILE_STORAGE_ROOT: storageRoot,
        FILE_MAX_BYTES: String(2 * 1024 * 1024),
        FILE_MESSAGE_MAX_BYTES: String(3 * 1024 * 1024),
        FILE_MESSAGE_MAX_ATTACHMENTS: "4",
        FILE_UPLOADER_QUOTA_BYTES: String(5 * 1024 * 1024),
      });
      local = await localStorage(storageRoot, cfg.headroom);
      filesSvc = fileService(database.db, cfg, local);
      const auth = createHumanAuth(database.db, {
        origin,
        secret: "disposable-plan15-files-test-authentication",
        mail: async () => {},
      });
      app = createApp({
        database,
        auth,
        files: filesSvc,
        capabilities: { email: true, google: false, github: false },
      });
      api = request(app);
    });

    afterAll(async () => {
      await filesSvc?.close();
      await database?.close();
      if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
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
        email,
        cookie: (signed.headers["set-cookie"] as unknown as string[])[0]!.split(
          ";",
        )[0]!,
      };
    }

    async function projectWithMember(
      alice: Awaited<ReturnType<typeof human>>,
      bob: Awaited<ReturnType<typeof human>>,
    ) {
      const created = await api
        .post("/api/projects")
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({
          name: "Files project",
          color: "teal",
          icon: "folder",
          description: "",
          creationKey: randomUUID(),
        })
        .expect(201);
      const path = "/api/projects/" + created.body.id;
      const issued = await api
        .post(path + "/invitations")
        .set({ Origin: origin, Cookie: alice.cookie })
        .expect(201);
      await api
        .post("/api/project-invitations/accept")
        .set({ Origin: origin, Cookie: bob.cookie })
        .send({ code: issued.body.code })
        .expect(200);
      const list = await api
        .get(path + "/chat/conversations")
        .set({ Origin: origin, Cookie: alice.cookie })
        .expect(200);
      return {
        id: created.body.id as string,
        chat: path + "/chat",
        generalId: list.body.defaultId as string,
        humanRoom: list.body.conversations.find(
          (row: { kind: string }) => row.kind === "human",
        ).id as string,
      };
    }

    async function uploadFile(
      cookie: string,
      roomBase: string,
      filename: string,
      bytes: Buffer,
      contentType?: string,
    ) {
      const reserved = await api
        .post(roomBase + "/uploads")
        .set({ Origin: origin, Cookie: cookie })
        .send({
          uploadId: randomUUID(),
          filename,
          sizeBytes: bytes.length,
          contentType,
        })
        .expect(201);
      const fileId = reserved.body.id as string;
      const uploaded = await api
        .put(roomBase + `/uploads/${fileId}/content`)
        .set({
          Origin: origin,
          Cookie: cookie,
          "Content-Type": "application/octet-stream",
        })
        .send(bytes)
        .expect(200);
      return uploaded.body;
    }

    function reserve(
      room: string,
      cookie: string,
      sizeBytes: number,
      filename = "draft.txt",
      uploadId = randomUUID(),
    ) {
      return api
        .post(room + "/uploads")
        .set({ Origin: origin, Cookie: cookie })
        .send({ uploadId, filename, sizeBytes });
    }

    function sendFile(
      room: string,
      cookie: string,
      id: string,
      submissionId = randomUUID(),
      threadRootId?: string,
    ) {
      return api
        .post(room + "/messages")
        .set({ Origin: origin, Cookie: cookie })
        .send({ body: "", attachmentIds: [id], submissionId, threadRootId });
    }

    async function currentState(id: string) {
      const [row] = await database.db
        .select({ state: storedFiles.state })
        .from(storedFiles)
        .where(eq(storedFiles.id, id));
      return row?.state;
    }

    it("keeps restricted attachment metadata and bytes within the authorized scope", async () => {
      const alice = await human("Alice");
      const bob = await human("Bob");
      const cara = await human("Cara");
      const p = await projectWithMember(alice, bob);
      const foreign = await projectWithMember(alice, cara);
      const dm = await api
        .post(p.chat + "/direct")
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({ teammateId: bob.id })
        .expect(200);
      const dmRoom = p.chat + "/conversations/" + dm.body.id;
      const humanRoom = p.chat + "/conversations/" + p.humanRoom;
      const sharedRoom = p.chat + "/conversations/" + p.generalId;
      const foreignRoom = foreign.chat + "/conversations/" + foreign.generalId;
      const payload = Buffer.from("restricted attachment data");
      const direct = await uploadFile(
        alice.cookie,
        dmRoom,
        "private-dm.txt",
        payload,
      );
      const humans = await uploadFile(
        alice.cookie,
        humanRoom,
        "human-only.txt",
        payload,
      );

      await api
        .get(humanRoom + "/uploads/" + humans.id)
        .set({ Origin: origin, Cookie: bob.cookie })
        .expect(404);
      await sendFile(humanRoom, bob.cookie, humans.id).expect(404);
      await sendFile(sharedRoom, alice.cookie, direct.id).expect(404);
      await sendFile(foreignRoom, alice.cookie, humans.id).expect(404);

      const root = await api
        .post(dmRoom + "/messages")
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({ body: "Private attachment thread", submissionId: randomUUID() })
        .expect(201);
      const replyWithFile = () =>
        sendFile(
          dmRoom,
          alice.cookie,
          direct.id,
          direct.id,
          root.body.id,
        ).expect(201);
      const [one, replay] = await Promise.all([
        replyWithFile(),
        replyWithFile(),
      ]);
      expect(one.body).toEqual(replay.body);
      const [binding] = await database.db
        .select()
        .from(chatFileBindings)
        .where(eq(chatFileBindings.fileId, direct.id));
      expect(binding?.messageId).toBe(one.body.id);
      const messages = await database.db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.conversationId, dm.body.id));
      expect(messages).toHaveLength(2);
      expect(messages).toContainEqual(
        expect.objectContaining({
          id: one.body.id,
          attachmentCount: 1,
          threadRootId: root.body.id,
        }),
      );
      await api
        .get(dmRoom + "/messages/" + root.body.id + "/thread")
        .set("Cookie", cara.cookie)
        .expect(404);
      const two = await sendFile(humanRoom, alice.cookie, humans.id).expect(
        201,
      );
      const dmDownload = `/messages/${one.body.id}/attachments/${direct.id}/download`;
      const humanDownload = `/messages/${two.body.id}/attachments/${humans.id}/download`;
      expect(
        (
          await api
            .get(dmRoom + dmDownload)
            .set("Cookie", bob.cookie)
            .expect(200)
        ).body,
      ).toEqual(payload);
      await api
        .get(humanRoom + humanDownload)
        .set("Cookie", bob.cookie)
        .expect(200);
      await api
        .get(foreignRoom + humanDownload)
        .set("Cookie", alice.cookie)
        .expect(404);
      await api
        .get(foreign.chat + "/conversations/" + p.humanRoom + humanDownload)
        .set("Cookie", alice.cookie)
        .expect(404);
      await api
        .get(humanRoom + dmDownload)
        .set("Cookie", alice.cookie)
        .expect(404);
      await api.get(dmRoom + dmDownload).expect(401);

      const joined = await api
        .post(`/api/projects/${p.id}/invitations`)
        .set({ Origin: origin, Cookie: alice.cookie })
        .expect(201);
      await api
        .post("/api/project-invitations/accept")
        .set({ Origin: origin, Cookie: cara.cookie })
        .send({ code: joined.body.code })
        .expect(200);
      const denied = await api
        .get(dmRoom + dmDownload)
        .set("Cookie", cara.cookie)
        .expect(404);
      const missing = await api
        .get(
          dmRoom +
            `/messages/${one.body.id}/attachments/${randomUUID()}/download`,
        )
        .set("Cookie", cara.cookie)
        .expect(404);
      expect(denied.body).toEqual(missing.body);
      await api
        .get(dmRoom + "/messages")
        .set("Cookie", cara.cookie)
        .expect(404);

      const [aliceSession] = await database.db
        .select()
        .from(session)
        .where(eq(session.userId, alice.id));
      // Simulate a nonhuman caller carrying a valid human session ID. Service authorization must still deny it.
      const nonhuman = {
        kind: "agent",
        id: alice.id,
        sessionId: aliceSession!.id,
        expiresAt: aliceSession!.expiresAt,
      } as unknown as FileHuman;
      for (const [room, message, file] of [
        [p.humanRoom, two.body.id, humans.id],
        [dm.body.id, one.body.id, direct.id],
      ]) {
        await expect(
          filesSvc.download(
            nonhuman,
            { projectId: p.id, room },
            message,
            file,
            false,
            new AbortController().signal,
            async () => {
              throw new Error("Unexpected bytes");
            },
          ),
        ).rejects.toMatchObject({ status: 404 });
      }
      const [bobSession] = await database.db
        .select()
        .from(session)
        .where(eq(session.userId, bob.id));
      await database.db
        .update(session)
        .set({ expiresAt: new Date(0) })
        .where(eq(session.id, bobSession!.id));
      await api
        .get(humanRoom + humanDownload)
        .set("Cookie", bob.cookie)
        .expect(401);
    });

    it("limits concurrent reservations and only recovers quota after cleanup", async () => {
      const alice = await human("Alice");
      const p = await projectWithMember(alice, await human("Bob"));
      const room = p.chat + "/conversations/" + p.generalId;
      const size = 2 * 1024 * 1024;
      const results = await Promise.all(
        Array.from({ length: 3 }, () => reserve(room, alice.cookie, size)),
      );
      expect(results.map((result) => result.status).sort()).toEqual([
        201, 201, 429,
      ]);
      const [first, second] = results.filter((result) => result.status === 201);
      const firstId = first!.body.id as string;
      const secondId = second!.body.id as string;
      const headers = {
        Origin: origin,
        Cookie: alice.cookie,
        "Content-Type": "application/octet-stream",
      };
      const [upload, competing] = await Promise.all([
        api
          .put(room + `/uploads/${firstId}/content`)
          .set(headers)
          .send(Buffer.alloc(size, 0x61)),
        api
          .put(room + `/uploads/${firstId}/content`)
          .set(headers)
          .send(Buffer.alloc(size, 0x62)),
      ]);
      expect([upload.status, competing.status].sort()).toEqual([200, 409]);

      await database.db
        .update(storedFiles)
        .set({ expiresAt: new Date(0) })
        .where(eq(storedFiles.id, secondId));
      await reserve(room, alice.cookie, size).expect(429);
      const remove = local.storage.delete;
      local.storage.delete = async (key) => {
        if (key === secondId + ".original")
          throw new Error("Simulated disk error");
        await remove(key);
      };
      try {
        await filesSvc.sweep();
        expect(await currentState(secondId)).toBe("purging");
        await reserve(room, alice.cookie, size).expect(429);
      } finally {
        local.storage.delete = remove;
      }
      await database.db
        .update(storedFiles)
        .set({ purgeAfter: new Date(0) })
        .where(eq(storedFiles.id, secondId));
      await filesSvc.sweep();
      expect(await currentState(firstId)).toBe("ready");
      expect(await currentState(secondId)).toBe("purged");
      const usage = await database.db
        .select()
        .from(fileUsage)
        .where(
          and(
            eq(fileUsage.projectId, p.id),
            eq(fileUsage.uploaderId, alice.id),
          ),
        );
      expect(usage).toHaveLength(1);
      expect(usage[0]).toMatchObject({ bytes: size, drafts: 1 });
      await reserve(room, alice.cookie, size).expect(201);

      const unknown = join(storageRoot, randomUUID() + ".original");
      const abandoned = join(storageRoot, randomUUID() + ".original.incoming");
      await writeFile(unknown, "operator review", { mode: 0o600 });
      await writeFile(abandoned, "partial", { mode: 0o600 });
      try {
        expect(await filesSvc.reconcile(0)).toBe(1);
        await expect(readFile(abandoned)).rejects.toMatchObject({
          code: "ENOENT",
        });
        await expect(readFile(unknown, "utf8")).resolves.toBe(
          "operator review",
        );
        expect(
          (await readFile(join(storageRoot, firstId + ".original"))).length,
        ).toBe(size);
      } finally {
        await rm(unknown, { force: true });
        await rm(abandoned, { force: true });
      }
    });

    it("rejects invalid signatures, excessive bytes and truncated uploads", async () => {
      const alice = await human("Alice");
      const p = await projectWithMember(alice, await human("Bob"));
      const room = p.chat + "/conversations/" + p.generalId;
      const headers = {
        Origin: origin,
        Cookie: alice.cookie,
        "Content-Type": "application/octet-stream",
      };
      await reserve(room, alice.cookie, 2 * 1024 * 1024 + 1).expect(413);
      const invalid = Buffer.from("not a valid PNG");
      const png = await reserve(
        room,
        alice.cookie,
        invalid.length,
        "spoof.png",
      ).expect(201);
      await api
        .put(room + `/uploads/${png.body.id}/content`)
        .set(headers)
        .send(invalid)
        .expect(415);
      expect(await currentState(png.body.id)).toBe("purging");
      const draft = await reserve(room, alice.cookie, 4).expect(201);
      const path = room + `/uploads/${draft.body.id}/content`;
      await api.put(path).set(headers).send(Buffer.from("12345")).expect(413);
      await api.put(path).set(headers).send(Buffer.from("123")).expect(400);
      expect(await currentState(draft.body.id)).toBe("reserved");
      await api
        .put(path)
        .set({ ...headers, Origin: "https://example.test" })
        .send(Buffer.from("1234"))
        .expect(403);
      await api.put(path).set(headers).send(Buffer.from("1234")).expect(200);
    });

    it.each([
      "cancel",
      "disconnect",
      "departure",
      "sign-out",
      "revoke-other-sessions",
    ] as const)(
      "stops a claimed upload on %s and permits only a fresh retry",
      async (action) => {
        const alice = await human("Alice");
        const bob = await human("Bob");
        const p = await projectWithMember(alice, bob);
        const dmRoom =
          action === "departure"
            ? ((
                await api
                  .post(p.chat + "/direct")
                  .set({ Origin: origin, Cookie: alice.cookie })
                  .send({ teammateId: bob.id })
                  .expect(200)
              ).body.id as string)
            : p.generalId;
        const room = p.chat + "/conversations/" + dmRoom;
        const key = randomUUID();
        const draft = await reserve(
          room,
          alice.cookie,
          16,
          "draft.txt",
          key,
        ).expect(201);
        const id = draft.body.id as string;
        const path = room + "/uploads/" + id;
        const headers = {
          Origin: origin,
          Cookie: alice.cookie,
          "Content-Type": "application/octet-stream",
        };
        const server = createServer(app);
        await new Promise<void>((resolve) =>
          server.listen(0, "127.0.0.1", resolve),
        );
        const address = server.address();
        if (!address || typeof address === "string")
          throw new Error("Missing test listener");
        const transfer = httpRequest({
          host: "127.0.0.1",
          port: address.port,
          path: path + "/content",
          method: "PUT",
          headers: { ...headers, "Content-Length": "16" },
        });
        const finished = new Promise<number>((resolve) => {
          transfer.once("response", (response) => {
            response.resume();
            resolve(response.statusCode!);
          });
          transfer.once("error", () => resolve(0));
        });
        try {
          transfer.write("partial");
          await expect.poll(() => currentState(id)).toBe("uploading");
          if (action === "disconnect") {
            transfer.destroy();
          } else if (action === "cancel") {
            await api.delete(path).set(headers).expect(204);
          } else if (action === "departure") {
            await api
              .delete(`/api/projects/${p.id}/members/me`)
              .set({ Origin: origin, Cookie: bob.cookie })
              .expect(204);
          } else if (action === "sign-out") {
            await api.post("/api/auth/sign-out").set(headers).expect(200);
          } else {
            const newSession = await api
              .post("/api/auth/sign-in/email")
              .set("Origin", origin)
              .send({ email: alice.email, password })
              .expect(200);
            const cookie = (
              newSession.headers["set-cookie"] as unknown as string[]
            )[0]!.split(";")[0]!;
            await api
              .post("/api/auth/revoke-other-sessions")
              .set({ Origin: origin, Cookie: cookie })
              .expect(200);
          }
          await expect.poll(() => currentState(id)).toBe("purging");
          expect(await finished).toBe(0);
          await expect(
            readFile(join(storageRoot, id + ".original")),
          ).rejects.toMatchObject({ code: "ENOENT" });
          await filesSvc.sweep();
          expect(await currentState(id)).toBe("purged");
          if (action === "departure") {
            await api.get(path).set(headers).expect(404);
          } else if (
            action === "sign-out" ||
            action === "revoke-other-sessions"
          ) {
            await api.get(path).set(headers).expect(401);
          } else {
            expect(
              (
                await reserve(room, alice.cookie, 16, "draft.txt", key).expect(
                  201,
                )
              ).body,
            ).toMatchObject({ id, state: "purged" });
            await api
              .put(path + "/content")
              .set(headers)
              .send(Buffer.alloc(16, 0x61))
              .expect(409);
            const retry = await uploadFile(
              alice.cookie,
              room,
              "draft.txt",
              Buffer.alloc(16, 0x61),
            );
            expect(retry.id).not.toBe(id);
            expect(retry.state).toBe("ready");
          }
        } finally {
          transfer.destroy();
          server.closeAllConnections();
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }
      },
    );

    it.each(["departure", "sign-out", "removal"] as const)(
      "interrupts an active download on %s",
      async (action) => {
        const alice = await human("Alice");
        const bob = await human("Bob");
        const p = await projectWithMember(alice, bob);
        const a = { Origin: origin, Cookie: alice.cookie };
        const b = { Origin: origin, Cookie: bob.cookie };
        const dm = await api
          .post(p.chat + "/direct")
          .set(a)
          .send({ teammateId: bob.id })
          .expect(200);
        const room = p.chat + "/conversations/" + dm.body.id;
        const payload = Buffer.from(
          "A complete file needs more than the first chunk.",
        );
        const upload = await uploadFile(
          alice.cookie,
          room,
          "stream.txt",
          payload,
        );
        const sent = await api
          .post(room + "/messages")
          .set(a)
          .send({
            body: "Retain this caption",
            attachmentIds: [upload.id],
            submissionId: randomUUID(),
          })
          .expect(201);
        const attachment =
          room + `/messages/${sent.body.id}/attachments/${upload.id}`;

        // Hold the storage stream open after its first bytes to exercise HTTP abort propagation.
        const stream = new PassThrough();
        const partial = payload.subarray(0, 4);
        local.storage.read = async () => {
          stream.write(partial);
          return stream;
        };
        const server = createServer(app);
        await new Promise<void>((resolve) =>
          server.listen(0, "127.0.0.1", resolve),
        );
        const address = server.address();
        if (!address || typeof address === "string")
          throw new Error("Missing test listener");
        const transfer = httpRequest({
          host: "127.0.0.1",
          port: address.port,
          path: attachment + "/download",
          headers: b,
        });
        const firstBytes = deferred<Buffer>();
        const ended = deferred<boolean>();
        transfer.once("response", (response) => {
          if (response.statusCode !== 200) {
            firstBytes.reject(
              new Error(`Download failed with ${response.statusCode}`),
            );
          }
          response.once("data", (bytes: Buffer) => firstBytes.resolve(bytes));
          response.once("end", () => ended.resolve(true));
          response.once("aborted", () => ended.resolve(false));
          response.on("error", () => {});
        });
        transfer.once("error", firstBytes.reject);
        transfer.end();
        try {
          expect(await firstBytes.promise).toEqual(partial);
          if (action === "departure") {
            await api
              .delete(`/api/projects/${p.id}/members/me`)
              .set(a)
              .expect(204);
          } else if (action === "sign-out") {
            await api.post("/api/auth/sign-out").set(b).expect(200);
          } else {
            await api
              .delete(attachment)
              .set(a)
              .send({ version: 1 })
              .expect(200);
          }
          expect(await ended.promise).toBe(false);
          expect(stream.destroyed).toBe(true);
          await api
            .get(attachment + "/download")
            .set(b)
            .expect(action === "sign-out" ? 401 : 404);
        } finally {
          transfer.destroy();
          server.closeAllConnections();
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }
      },
    );

    it("uploads, previews, downloads, persists across restart, and enforces isolation", async () => {
      const alice = await human("Alice");
      const bob = await human("Bob");
      const outsider = await human("Outsider");
      const p = await projectWithMember(alice, bob);
      const roomBase = `${p.chat}/conversations/${p.generalId}`;

      const policy = await api
        .get(roomBase + "/upload-policy")
        .set({ Origin: origin, Cookie: alice.cookie })
        .expect(200);
      expect(policy.body.enabled).toBe(true);
      expect(policy.body.maxAttachments).toBe(4);

      await api
        .get(roomBase + "/upload-policy")
        .set({ Origin: origin, Cookie: outsider.cookie })
        .expect(404);

      const png = await sharp({
        create: {
          width: 40,
          height: 40,
          channels: 3,
          background: { r: 20, g: 80, b: 120 },
        },
      })
        .png()
        .toBuffer();
      const pdf = Buffer.from("%PDF-1.7\n%hello\n");

      const up1 = await uploadFile(
        alice.cookie,
        roomBase,
        "photo.png",
        png,
        "image/png",
      );
      const up2 = await uploadFile(
        alice.cookie,
        roomBase,
        "spec.pdf",
        pdf,
        "application/pdf",
      );

      // Attachment-only message with 2 files
      const subId = randomUUID();
      const sent = await api
        .post(roomBase + "/messages")
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({
          body: "",
          attachmentIds: [up1.id, up2.id],
          submissionId: subId,
        })
        .expect(201);

      // Replay returns same receipt; changed payload conflicts
      const replay = await api
        .post(roomBase + "/messages")
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({
          body: "",
          attachmentIds: [up1.id, up2.id],
          submissionId: subId,
        })
        .expect(201);
      expect(replay.body.id).toBe(sent.body.id);

      await api
        .post(roomBase + "/messages")
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({
          body: "changed",
          attachmentIds: [up1.id, up2.id],
          submissionId: subId,
        })
        .expect(409);

      // Bob downloads original & preview
      const dl = await api
        .get(
          roomBase + `/messages/${sent.body.id}/attachments/${up1.id}/download`,
        )
        .set({ Origin: origin, Cookie: bob.cookie })
        .expect(200);
      expect(dl.headers["content-type"]).toBe("application/octet-stream");
      expect(dl.headers["x-content-type-options"]).toBe("nosniff");
      expect(Buffer.from(dl.body)).toEqual(png);

      const prev = await api
        .get(
          roomBase + `/messages/${sent.body.id}/attachments/${up1.id}/preview`,
        )
        .set({ Origin: origin, Cookie: bob.cookie })
        .expect(200);
      expect(prev.headers["content-type"]).toBe("image/webp");

      // Outsider denied
      await api
        .get(
          roomBase + `/messages/${sent.body.id}/attachments/${up1.id}/download`,
        )
        .set({ Origin: origin, Cookie: outsider.cookie })
        .expect(404);

      // Simulate restart by closing and recreating fileService on same storageRoot
      await filesSvc.close();
      const cfg = fileConfig({ FILE_STORAGE_ROOT: storageRoot });
      const local2 = await localStorage(storageRoot, cfg.headroom);
      filesSvc = fileService(database.db, cfg, local2);
      const auth2 = createHumanAuth(database.db, {
        origin,
        secret: "disposable-plan15-files-test-authentication",
        mail: async () => {},
      });
      const api2 = request(
        createApp({ database, auth: auth2, files: filesSvc }),
      );
      await api2
        .get(
          roomBase + `/messages/${sent.body.id}/attachments/${up2.id}/download`,
        )
        .set({ Origin: origin, Cookie: bob.cookie })
        .expect(200);

      // Bob cannot remove Alice's attachment; Alice can remove 1 of 2, then cannot remove last from blank message
      await api2
        .delete(roomBase + `/messages/${sent.body.id}/attachments/${up2.id}`)
        .set({ Origin: origin, Cookie: bob.cookie })
        .send({ version: 1 })
        .expect(404);
      await api2
        .delete(roomBase + `/messages/${sent.body.id}/attachments/${up2.id}`)
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({ version: 1 })
        .expect(200);
      await api2
        .delete(roomBase + `/messages/${sent.body.id}/attachments/${up1.id}`)
        .set({ Origin: origin, Cookie: alice.cookie })
        .send({ version: 2 })
        .expect(409);

      // Sweep purges removed attachment while keeping attached up1
      await filesSvc.sweep();
      const [purgedRow] = await database.db
        .select()
        .from(storedFiles)
        .where(eq(storedFiles.id, up2.id));
      expect(purgedRow?.state).toBe("purged");
      const [liveRow] = await database.db
        .select()
        .from(storedFiles)
        .where(eq(storedFiles.id, up1.id));
      expect(liveRow?.state).toBe("attached");

      // Departure revokes DM and project attachment access
      await api2
        .delete(`/api/projects/${p.id}/members/me`)
        .set({ Origin: origin, Cookie: bob.cookie })
        .expect(204);
      await api2
        .get(
          roomBase + `/messages/${sent.body.id}/attachments/${up1.id}/download`,
        )
        .set({ Origin: origin, Cookie: bob.cookie })
        .expect(404);
    });
  },
);
