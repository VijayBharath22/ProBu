import { agentService } from "../src/agents/service.js";
import { admitAgent } from "../src/agents/guard.js";
import { loadAgentDocument, saveAgentDocument } from "../src/collab/store.js";
import {
  editDocumentBlocks,
  type AgentDocumentOps,
} from "../src/documents/agent-blocks.js";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { and, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import * as Y from "yjs";
import { createApp } from "../src/app.js";
import type { AuthMail } from "../src/auth/email.js";
import { createHumanAuth } from "../src/auth/service.js";
import { collaborationServer } from "../src/collab/server.js";
import { createDatabase } from "../src/db/client.js";
import {
  documentFileBindings,
  documents,
  fileUsage,
  storedFiles,
  documentStates,
  projectMemberships,
  session,
  user,
} from "../src/db/schema/index.js";
import { fileConfig } from "../src/files/config.js";
import { fileService, type FileService } from "../src/files/service.js";
import { localStorage } from "../src/files/storage.js";
import { projectRealtime } from "../src/realtime/projects.js";

const configured = process.env.PROBU_COLLAB_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
type Human = { id: string; cookie: string };

describe.skipIf(!configured)(
  "Documents collaboration on disposable PostgreSQL",
  () => {
    let database: ReturnType<typeof createDatabase>;
    let api: ReturnType<typeof request>;
    let server: ReturnType<typeof createServer>;
    let collaboration: ReturnType<typeof collaborationServer>;
    let realtime: ReturnType<typeof projectRealtime>;
    let files: FileService;
    let storageRoot: string;
    let url: string;
    let alice: Human;
    let bob: Human;
    const opened = new Set<{ provider: HocuspocusProvider; document: Y.Doc }>();
    const mailbox: Parameters<AuthMail>[0][] = [];

    async function human(name: string) {
      const email = randomUUID() + "@example.test";
      const password = "disposable-test-password";
      await api
        .post("/api/auth/sign-up/email")
        .set("Origin", origin)
        .send({ name, email, password })
        .expect(200);
      let verification = mailbox.find((entry) => entry.to === email);
      for (let retry = 0; !verification && retry < 100; retry++) {
        await delay(20);
        verification = mailbox.find((entry) => entry.to === email);
      }
      if (!verification) throw new Error("Missing verification email.");
      const link = new URL(verification.url);
      await api.get(link.pathname + link.search).expect(302);
      const logged = await api
        .post("/api/auth/sign-in/email")
        .set("Origin", origin)
        .send({ email, password })
        .expect(200);
      const [account] = await database.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, email));
      return {
        id: account!.id,
        cookie: (logged.headers["set-cookie"] as unknown as string[])[0]!.split(
          ";",
        )[0]!,
      };
    }

    beforeAll(async () => {
      const dbUrl = new URL(configured!);
      if (
        !["127.0.0.1", "localhost", "[::1]"].includes(dbUrl.hostname) ||
        dbUrl.pathname !== "/probu_collab_test"
      )
        throw new Error(
          "Use the isolated loopback probu_collab_test database.",
        );
      database = createDatabase(dbUrl, {});
      const auth = createHumanAuth(database.db, {
        origin,
        secret: "probu-plan16-collaboration-disposable-secret",
        mail: async (message) => {
          mailbox.push(message);
        },
      });
      collaboration = collaborationServer(database.db, auth, {
        debounce: 150,
        maxDebounce: 800,
        revocationInterval: 200,
      });
      realtime = projectRealtime(database.db, auth);
      storageRoot = await mkdtemp(join(tmpdir(), "probu-documents-files-"));
      const cfg = fileConfig({ FILE_STORAGE_ROOT: storageRoot });
      files = fileService(
        database.db,
        cfg,
        await localStorage(storageRoot, cfg.headroom),
        collaboration.offlineDocument,
      );
      server = createServer(
        createApp({
          database,
          auth,
          collaboration,
          realtime,
          files,
          capabilities: { email: true, google: false, github: false },
        }),
      );
      realtime.attach(server, true);
      collaboration.attach(server);
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const addr = server.address();
      if (!addr || typeof addr === "string")
        throw new Error("Missing test listener.");
      url = `ws://127.0.0.1:${addr.port}/api/collab`;
      api = request(server);
      alice = await human("Alice");
      bob = await human("Bob");
    });

    afterAll(async () => {
      for (const { provider, document } of opened) {
        provider.destroy();
        document.destroy();
      }
      await collaboration?.close();
      await realtime?.close();
      await files?.close();
      await database?.close();
      if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
    });

    async function create(shared = true) {
      const headers = { Origin: origin, Cookie: alice.cookie };
      const project = await api
        .post("/api/projects")
        .set(headers)
        .send({
          name: "Collab test",
          description: "",
          color: "purple",
          icon: "folder",
          creationKey: randomUUID(),
        })
        .expect(201);
      const base = `/api/projects/${project.body.id}`;
      if (shared)
        await database.db
          .insert(projectMemberships)
          .values({ projectId: project.body.id, userId: bob.id });
      const doc = await api
        .post(base + "/documents")
        .set(headers)
        .send({
          title: "Collaborative document",
          folderId: null,
          operationId: randomUUID(),
        })
        .expect(201);
      return {
        projectId: project.body.id as string,
        id: doc.body.id as string,
        base,
      };
    }

    function connect(actor: Human, id: string, sv = 1, document = new Y.Doc()) {
      const closed: number[] = [];
      const denied: string[] = [];
      const statuses: { state: string; digest?: string; revision: string }[] =
        [];
      class CookieSocket extends WebSocket {
        constructor(location: string) {
          super(location, { origin, headers: { Cookie: actor.cookie } });
        }
      }
      const provider = new HocuspocusProvider({
        url: url + "?sv=" + sv,
        name: id,
        WebSocketPolyfill: CookieSocket,
        document,
        onClose: ({ event }) => closed.push(event.code),
        onAuthenticationFailed: ({ reason }) => denied.push(reason),
        onStateless: ({ payload }) => {
          statuses.push(JSON.parse(payload));
        },
      });
      const entry = { provider, document, closed, denied, statuses };
      opened.add(entry);
      return {
        ...entry,
        close() {
          provider.destroy();
          document.destroy();
          opened.delete(entry);
        },
      };
    }

    const body = (doc: Y.Doc) => doc.getXmlFragment("body");
    function append(doc: Y.Doc, content: string) {
      const text = new Y.XmlText();
      body(doc).insert(body(doc).length, [text]);
      text.insert(0, content);
      return text;
    }

    it("recovers committed agent edits into live state without duplicating them or losing human edits", async () => {
      const { projectId, id } = await create();
      const registered = await agentService(database.db).register(
        { kind: "human", id: alice.id },
        projectId,
        {
          name: "Document test agent",
          client: "codex",
          expiresInDays: 30,
          preset: "contributor",
        },
      );
      const actor = (await admitAgent(
        database.db,
        registered.credential.token,
      ))!;
      const human = connect(bob, id);
      try {
        await expect.poll(() => human.provider.synced).toBe(true);
        await collaboration.applyAgentEdit(actor, id, randomUUID(), [
          { op: "append", markdown: "First agent block" },
        ]);
        await expect
          .poll(() => body(human.document).toString())
          .toContain("First agent block");
        const current = (await loadAgentDocument(database.db, projectId, id))!;
        const operationId = randomUUID();
        const ops: AgentDocumentOps = [
          { op: "append", markdown: "Committed and not yet broadcast" },
        ];
        const fingerprint = createHash("sha256")
          .update(JSON.stringify(["edit", id, ops]))
          .digest("hex");
        const scratch = new Y.Doc();
        Y.applyUpdate(scratch, current.state!);
        editDocumentBlocks(scratch, ops);
        const state = Y.encodeStateAsUpdate(scratch);
        scratch.destroy();
        let replay!: ReturnType<typeof collaboration.applyAgentEdit>;
        await database.db.transaction(async (tx) => {
          const key = `doc-op:${projectId}:${actor.id}:${operationId}`;
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
          );
          const {
            rows: [holder],
          } = await tx.execute<{ pid: number }>(
            sql`select pg_backend_pid() as pid`,
          );
          replay = collaboration.applyAgentEdit(actor, id, operationId, ops);
          void replay.catch(() => {});
          // The request has loaded the earlier snapshot when it reaches
          // this lock. Commit a receipt before letting it read the receipt.
          await expect
            .poll(async () => {
              const { rows } = await database.db.execute<{
                waiting: boolean;
              }>(sql`
              select exists (
                select 1 from pg_locks
                where locktype = 'advisory' and not granted
                  and ${holder!.pid} = any(pg_blocking_pids(pid))
              ) as waiting
            `);
              return rows[0]?.waiting;
            })
            .toBe(true);
          const committed = await saveAgentDocument(tx, actor, id, {
            operationId,
            fingerprint,
            epoch: current.epoch,
            revision: current.revision,
            schemaVersion: current.schemaVersion,
            state,
          });
          expect(committed.outcome).toBe("saved");
          expect(body(human.document).toString()).not.toContain(
            "Committed and not yet broadcast",
          );
          append(human.document, "Ongoing human input");
        });
        expect((await replay).changed).toBe(false);
        await expect
          .poll(
            () =>
              body(human.document)
                .toString()
                .match(/Committed and not yet broadcast/g)?.length,
          )
          .toBe(1);
        await expect
          .poll(() => body(human.document).toString())
          .toContain("Ongoing human input");
        await expect
          .poll(async () => {
            const stored = await loadAgentDocument(database.db, projectId, id);
            const archive = new Y.Doc();
            try {
              Y.applyUpdate(archive, stored!.state!);
              return body(archive).toString();
            } finally {
              archive.destroy();
            }
          })
          .toContain("Ongoing human input");
        const retryId = randomUUID();
        const retryOps: AgentDocumentOps = [
          { op: "append", markdown: "Retry after failed commit" },
        ];
        await database.db.execute(
          sql`alter table document_states add constraint plan19_test_reject_snapshot check (revision < 0) not valid`,
        );
        try {
          await expect(
            collaboration.applyAgentEdit(actor, id, retryId, retryOps),
          ).rejects.toMatchObject({
            cause: { code: "23514" },
          });
          expect(body(human.document).toString()).not.toContain(
            "Retry after failed commit",
          );
        } finally {
          await database.db.execute(
            sql`alter table document_states drop constraint plan19_test_reject_snapshot`,
          );
        }
        await collaboration.applyAgentEdit(actor, id, retryId, retryOps);
        await expect
          .poll(
            () =>
              body(human.document)
                .toString()
                .match(/Retry after failed commit/g)?.length,
          )
          .toBe(1);

        await api
          .put(`/api/projects/${projectId}/documents/${id}/visibility`)
          .set({ Origin: origin, Cookie: alice.cookie })
          .send({
            visibility: "human_only",
            version: 1,
            operationId: randomUUID(),
          })
          .expect(200);
        await expect(
          collaboration.applyAgentEdit(actor, id, retryId, retryOps),
        ).rejects.toMatchObject({ status: 404 });
        await api
          .delete(`/api/projects/${projectId}/documents/${id}`)
          .set({ Origin: origin, Cookie: alice.cookie })
          .send({ version: 2, operationId: randomUUID() })
          .expect(200);
        await expect(
          collaboration.applyAgentEdit(actor, id, retryId, retryOps),
        ).rejects.toMatchObject({ status: 404 });
      } finally {
        human.close();
      }
    });

    it("refuses oversized agent updates without storing a revision", async () => {
      const { projectId, id } = await create();
      const { credential } = await agentService(database.db).register(
        { kind: "human", id: alice.id },
        projectId,
        {
          name: "Size limit agent",
          client: "codex",
          expiresInDays: 30,
          preset: "contributor",
        },
      );
      const actor = (await admitAgent(database.db, credential.token))!;
      const auth = createHumanAuth(database.db, {
        origin,
        secret: "disposable-collaboration-size-limit-secret",
      });
      const limited = collaborationServer(database.db, auth, {
        debounce: 150,
        maxDebounce: 800,
        revocationInterval: 200,
        maxDocumentBytes: 1024,
      });
      const baseline = await loadAgentDocument(database.db, projectId, id);
      try {
        await expect(
          limited.applyAgentEdit(actor, id, randomUUID(), [
            { op: "append", markdown: "Synthetic ".repeat(300) },
          ]),
        ).rejects.toMatchObject({ status: 413, code: "DOCUMENT_SIZE" });
        expect(await loadAgentDocument(database.db, projectId, id)).toEqual(
          baseline,
        );
      } finally {
        await limited.close();
      }
    });

    it("rejects missing cookies, foreign members and incompatible schema", async () => {
      const { id } = await create(false);
      const ws = new WebSocket(url, { origin });
      const code = await new Promise<number | undefined>((resolve, reject) => {
        ws.once("unexpected-response", (_request, response) => {
          response.resume();
          resolve(response.statusCode);
        });
        ws.once("error", reject);
      });
      expect(code).toBe(401);
      const foreign = connect(bob, id);
      const old = connect(alice, id, 2);
      try {
        await expect.poll(() => foreign.denied.length).toBeGreaterThan(0);
        await expect.poll(() => old.denied.length).toBeGreaterThan(0);
        expect(foreign.provider.synced).toBe(false);
        expect(old.provider.synced).toBe(false);
      } finally {
        foreign.close();
        old.close();
      }
    });

    it("syncs a body larger than the incremental limit, rewrites awareness, and persists delete-only edits", async () => {
      const { id } = await create();
      const seed = new Y.Doc({ gc: false });
      const content = randomBytes(600_000).toString("hex");
      const text = append(seed, content);
      const a = connect(alice, id, 1, seed);
      const b = connect(bob, id);
      try {
        await expect
          .poll(() => body(b.document).toString().length, { timeout: 5000 })
          .toEqual(content.length);
        a.provider.setAwarenessField("user", {
          userId: bob.id,
          name: "Spoofed",
        });
        const cursor = {
          anchor: Y.createRelativePositionFromTypeIndex(text, 0),
          head: Y.createRelativePositionFromTypeIndex(text, 1),
        };
        a.provider.setAwarenessField("cursor", cursor);
        await expect
          .poll(() => b.provider.awareness?.getStates().get(seed.clientID))
          .toEqual({
            user: { userId: alice.id },
            cursor: JSON.parse(JSON.stringify(cursor)),
          });
        await expect
          .poll(() =>
            a.statuses.some(
              (status) => status.state === "saved" && status.revision === "1",
            ),
          )
          .toBe(true);
        const digest = a.statuses.find(
          (status) => status.state === "saved" && status.revision === "1",
        )?.digest;
        const stateVector = Y.encodeStateVector(seed);
        text.delete(0, 100);
        expect(Y.encodeStateVector(seed)).toEqual(stateVector);
        const deletionDigest = createHash("sha256")
          .update(Y.encodeSnapshot(Y.snapshot(seed)))
          .digest("hex");
        expect(deletionDigest).not.toBe(digest);
        await expect
          .poll(() =>
            a.statuses.some(
              (status) =>
                status.state === "saved" &&
                Number(status.revision) > 1 &&
                status.digest === deletionDigest,
            ),
          )
          .toBe(true);
        await expect
          .poll(() => body(b.document).toString().length)
          .toEqual(content.length - 100);
        const [row] = await database.db
          .select()
          .from(documentStates)
          .where(eq(documentStates.documentId, id));
        const restored = new Y.Doc();
        try {
          Y.applyUpdate(restored, row!.state!);
          expect(body(restored).toString() === content.slice(100)).toBe(true);
        } finally {
          restored.destroy();
        }
      } finally {
        a.close();
        b.close();
      }
    });

    it("fences membership leave, session revocation and document deletion", async () => {
      const { id, base } = await create();
      const a = connect(alice, id);
      const b = connect(bob, id);
      try {
        await expect
          .poll(() => a.provider.synced && b.provider.synced)
          .toBe(true);
        await api
          .delete(base + "/members/me")
          .set({ Origin: origin, Cookie: bob.cookie })
          .expect(204);
        await expect.poll(() => b.closed).toContain(4403);
        await api
          .delete(base + "/documents/" + id)
          .set({ Origin: origin, Cookie: alice.cookie })
          .send({ operationId: randomUUID(), version: 1 })
          .expect(200);
        await expect.poll(() => a.closed).toContain(4403);
      } finally {
        a.close();
        b.close();
      }
      const other = await create(false);
      const revokee = await human("Revoked session");
      await database.db
        .insert(projectMemberships)
        .values({ projectId: other.projectId, userId: revokee.id });
      const c = connect(revokee, other.id);
      try {
        await expect.poll(() => c.provider.synced).toBe(true);
        await database.db.delete(session).where(eq(session.userId, revokee.id));
        await expect.poll(() => c.closed).toContain(4403);
      } finally {
        c.close();
      }
    });

    it("bounds incremental updates without corrupting a shared snapshot and converges concurrent edits", async () => {
      const { id } = await create();
      const a = connect(alice, id);
      const b = connect(bob, id);
      try {
        await expect
          .poll(() => a.provider.synced && b.provider.synced)
          .toBe(true);
        append(a.document, "Alice ");
        append(b.document, "Bob ");
        await expect
          .poll(() => body(a.document).toString().includes("Bob"))
          .toBe(true);
        await expect
          .poll(() => body(b.document).toString())
          .toBe(body(a.document).toString());
        const before = body(b.document).toString();
        const large = randomBytes(600_000).toString("hex");
        const text = body(a.document).get(0);
        if (!(text instanceof Y.XmlText))
          throw new Error("Expected document text.");
        text.insert(0, large);
        await expect.poll(() => a.closed).toContain(4409);
        expect(body(b.document).toString()).toBe(before);
      } finally {
        a.close();
        b.close();
      }
    });

    it("keeps document attachments private, tracks references and purges after the retention window", async () => {
      const { id, base, projectId } = await create();
      const other = await create();
      const source = await sharp({
        create: { width: 24, height: 18, channels: 3, background: "teal" },
      })
        .png()
        .toBuffer();
      const docPath = base + "/documents/" + id;
      const headers = { Cookie: alice.cookie, Origin: origin };
      const reserve = () =>
        api
          .post(docPath + "/files")
          .set(headers)
          .send({
            uploadId: randomUUID(),
            filename: "system.png",
            sizeBytes: source.length,
            contentType: "image/png",
          })
          .expect(201);
      const draft = await reserve();
      const fileId = draft.body.id as string;
      const filePath = docPath + "/files/" + fileId;
      await api
        .put(filePath + "/content")
        .set(headers)
        .type("application/octet-stream")
        .send(source)
        .expect(200);
      const preview = await api
        .get(filePath + "/preview")
        .set("Cookie", bob.cookie)
        .expect(200);
      expect(preview.headers["content-type"]).toBe("image/webp");
      expect(preview.headers["cache-control"]).toBe("private, no-store");
      const original = await api
        .get(filePath + "/download")
        .set("Cookie", bob.cookie)
        .expect(200);
      expect(Buffer.compare(original.body, source)).toBe(0);
      await api.get(filePath + "/download").expect(401);
      await api
        .get(
          other.base +
            "/documents/" +
            other.id +
            "/files/" +
            fileId +
            "/download",
        )
        .set("Cookie", bob.cookie)
        .expect(404, { code: "DOCUMENT_UNAVAILABLE" });
      await api
        .get(filePath)
        .set("Cookie", bob.cookie)
        .expect(404, { code: "DOCUMENT_UNAVAILABLE" });
      expect(
        (
          await api
            .get(docPath + "/files")
            .set("Cookie", bob.cookie)
            .expect(200)
        ).body[0].id,
      ).toBe(fileId);
      const abandoned = (await reserve()).body.id as string;
      await database.db
        .update(storedFiles)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(storedFiles.id, abandoned));
      await files.sweep();
      const [expired] = await database.db
        .select({ state: storedFiles.state })
        .from(storedFiles)
        .where(eq(storedFiles.id, abandoned));
      expect(expired?.state).toBe("purged");
      const a = connect(alice, id);
      const binding = async () =>
        (
          await database.db
            .select()
            .from(documentFileBindings)
            .where(eq(documentFileBindings.fileId, fileId))
        )[0]!;
      const file = async () =>
        (
          await database.db
            .select()
            .from(storedFiles)
            .where(eq(storedFiles.id, fileId))
        )[0]!;
      try {
        await expect.poll(() => a.provider.synced).toBe(true);
        const embed = () => new Y.XmlElement<{ fileId: string }>("image");
        const image = embed();
        image.setAttribute("fileId", fileId);
        body(a.document).insert(0, [image]);
        await expect.poll(async () => (await binding()).referenced).toBe(true);
        expect((await file()).state).toBe("attached");
        const [quota] = await database.db
          .select()
          .from(fileUsage)
          .where(
            and(
              eq(fileUsage.projectId, projectId),
              eq(fileUsage.uploaderId, alice.id),
            ),
          );
        expect(quota?.drafts).toBe(0);
        body(a.document).delete(0, 1);
        await expect.poll(async () => (await binding()).referenced).toBe(false);
        await database.db
          .update(documentFileBindings)
          .set({ unreferencedSince: new Date(Date.now() - 8 * 86_400_000) })
          .where(eq(documentFileBindings.fileId, fileId));
        await files.sweep();
        expect((await file()).state).toBe("attached");
        const restored = embed();
        restored.setAttribute("fileId", fileId);
        body(a.document).insert(0, [restored]);
        await expect.poll(async () => (await binding()).referenced).toBe(true);
        expect((await binding()).unreferencedSince).toBeNull();
        const [activeSession] = await database.db
          .select()
          .from(session)
          .where(eq(session.userId, bob.id));
        let notifyStarted!: () => void;
        const started = new Promise<void>((resolve) => {
          notifyStarted = resolve;
        });
        const transfer = files
          .download(
            {
              kind: "human",
              id: bob.id,
              sessionId: activeSession!.id,
              expiresAt: activeSession!.expiresAt,
            },
            { projectId, documentId: id },
            null,
            fileId,
            false,
            AbortSignal.timeout(5000),
            async (_stream, _file, guard) => {
              notifyStarted();
              if (!guard.aborted) await once(guard, "abort");
              guard.throwIfAborted();
            },
          )
          .catch((error: unknown) => error);
        await Promise.race([
          started,
          transfer.then(() => {
            throw new Error("Download authorization did not complete.");
          }),
        ]);
        await api
          .delete(base + "/members/me")
          .set({ Origin: origin, Cookie: bob.cookie })
          .expect(204);
        expect(await transfer).toMatchObject({ code: "DOCUMENT_UNAVAILABLE" });

        await api
          .delete(docPath)
          .set(headers)
          .send({ operationId: randomUUID(), version: 1 })
          .expect(200);
        await api
          .get(filePath + "/download")
          .set("Cookie", bob.cookie)
          .expect(404, { code: "DOCUMENT_UNAVAILABLE" });
        await database.db
          .update(documents)
          .set({
            deletedAt: new Date(Date.now() - 31 * 86_400_000),
            purgeAfter: new Date(Date.now() - 1),
          })
          .where(eq(documents.id, id));
        await files.sweep();
        expect((await file()).state).toBe("purged");
        const [cleared] = await database.db
          .select()
          .from(fileUsage)
          .where(
            and(
              eq(fileUsage.projectId, projectId),
              eq(fileUsage.uploaderId, alice.id),
            ),
          );
        expect(cleared).toMatchObject({ bytes: 0, drafts: 0 });
      } finally {
        a.close();
      }
    });

    it("retries a failed store and acknowledges the committed bytes", async () => {
      const { id } = await create(false);
      const a = connect(alice, id);
      try {
        await expect.poll(() => a.provider.synced).toBe(true);
        await database.db.execute(
          sql`alter table document_states rename to document_states_temporarily_unavailable`,
        );
        try {
          append(a.document, "Recovered content");
          await expect
            .poll(() => a.statuses.some(({ state }) => state === "failed"))
            .toBe(true);
          expect(
            a.statuses.some(
              (status) => status.state === "saved" && status.revision !== "0",
            ),
          ).toBe(false);
        } finally {
          await database.db.execute(
            sql`alter table document_states_temporarily_unavailable rename to document_states`,
          );
        }
        await expect
          .poll(
            () =>
              a.statuses.some(
                (status) => status.state === "saved" && status.revision !== "0",
              ),
            { timeout: 5000 },
          )
          .toBe(true);
      } finally {
        a.close();
      }
    });
  },
);
