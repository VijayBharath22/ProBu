import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createApp } from "../src/app.js";
import type { AuthMail } from "../src/auth/email.js";
import { createHumanAuth } from "../src/auth/service.js";
import { createDatabase } from "../src/db/client.js";
import {
  documentActivity,
  documentSearchContent,
  documentStates,
  projectMemberships,
  user,
} from "../src/db/schema/index.js";
import {
  documentProjection,
  extractDocument,
} from "../src/documents/projection.js";
import { aiEligibleDocument } from "../src/documents/policy.js";

const configured = process.env.PROBU_DOCUMENT_TEST_DATABASE_URL;
const origin = "http://localhost:5173";

describe.skipIf(!configured)(
  "Documents metadata on disposable PostgreSQL",
  () => {
    let database: ReturnType<typeof createDatabase>;
    let api: ReturnType<typeof request>;
    let member: { id: string; cookie: string };
    let outsider: { id: string; cookie: string };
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
      const signed = await api
        .post("/api/auth/sign-in/email")
        .set("Origin", origin)
        .send({ email, password, rememberMe: true })
        .expect(200);
      const cookies: unknown = signed.headers["set-cookie"];
      if (!Array.isArray(cookies) || typeof cookies[0] !== "string")
        throw new Error("Missing session cookie.");
      const [account] = await database.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, email));
      return { id: account!.id, cookie: cookies[0].split(";")[0]! };
    }

    beforeAll(async () => {
      const url = new URL(configured!);
      if (
        !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
        url.pathname !== "/probu_plan16_test"
      )
        throw new Error(
          "Use the isolated loopback probu_plan16_test database.",
        );
      database = createDatabase(url, {});
      const auth = createHumanAuth(database.db, {
        origin,
        secret: "probu-plan16-disposable-document-test-secret",
        mail: async (message) => {
          mailbox.push(message);
        },
      });
      api = request(
        createApp({
          database,
          auth,
          capabilities: { email: true, google: false, github: false },
        }),
      );
      member = await human("Member");
      outsider = await human("Outsider");
    });

    afterAll(async () => {
      await database?.close();
    });

    async function project() {
      const response = await api
        .post("/api/projects")
        .set({ Cookie: member.cookie, Origin: origin })
        .send({
          name: "Project notebook",
          description: "",
          icon: "folder",
          color: "purple",
          creationKey: randomUUID(),
        })
        .expect(201);
      return response.body.id as string;
    }

    function routes(projectId: string, cookie = member.cookie) {
      const base = `/api/projects/${projectId}/documents`;
      const headers = { Cookie: cookie, Origin: origin };
      return {
        tree: () => api.get(base + "/tree").set(headers),
        get: (id: string) => api.get(`${base}/${id}`).set(headers),
        create: (
          title: string,
          folderId: string | null = null,
          operationId = randomUUID(),
        ) => api.post(base).set(headers).send({ operationId, title, folderId }),
        edit: (id: string, version: number, fields: Record<string, unknown>) =>
          api
            .patch(`${base}/${id}`)
            .set(headers)
            .send({ operationId: randomUUID(), version, ...fields }),
        delete: (id: string, version: number) =>
          api
            .delete(`${base}/${id}`)
            .set(headers)
            .send({ operationId: randomUUID(), version }),
        visibility: (
          id: string,
          version: number,
          visibility: string,
          confirm?: boolean,
        ) =>
          api
            .put(`${base}/${id}/visibility`)
            .set(headers)
            .send({ operationId: randomUUID(), version, visibility, confirm }),
        folder: (name: string, parentId: string | null = null) =>
          api
            .post(`${base}/folders`)
            .set(headers)
            .send({ operationId: randomUUID(), name, parentId }),
        moveFolder: (id: string, parentId: string | null, version = 1) =>
          api
            .patch(`${base}/folders/${id}`)
            .set(headers)
            .send({ operationId: randomUUID(), version, parentId }),
        deleteFolder: (id: string, version = 1) =>
          api
            .delete(`${base}/folders/${id}`)
            .set(headers)
            .send({ operationId: randomUUID(), version }),
      };
    }

    it("initializes once, moves across folders, and detaches a tombstone from its folder", async () => {
      const id = await project();
      const docs = routes(id);
      expect((await docs.tree().expect(200)).body.documents).toEqual([]);
      const folder = (await docs.folder("Engineering").expect(201)).body;
      const nested = (await docs.folder("API", folder.id).expect(201)).body;
      const key = randomUUID();
      const results = await Promise.all([
        docs.create("API contract", null, key).expect(201),
        docs.create("API contract", null, key).expect(201),
      ]);
      const doc = results[0]!.body;
      expect(results[1]!.body).toEqual(doc);
      await docs
        .create("Other text", null, key)
        .expect(409, { code: "DOCUMENT_OPERATION_CONFLICT" });
      expect(
        await database.db.$count(
          documentStates,
          eq(documentStates.documentId, doc.id),
        ),
      ).toBe(1);
      await docs
        .edit(doc.id, 1, {})
        .expect(400, { code: "INVALID_DOCUMENT_INPUT" });
      await docs
        .edit(doc.id, 1, { title: "API architecture", folderId: nested.id })
        .expect(200);
      await docs
        .edit(doc.id, 1, { title: "Stale" })
        .expect(409, { code: "DOCUMENT_VERSION_CONFLICT" });
      const detail = await docs.get(doc.id).expect(200);
      expect(
        detail.body.folderPath.map((item: { name: string }) => item.name),
      ).toEqual(["Engineering", "API"]);
      expect(detail.body).toMatchObject({
        title: "API architecture",
        visibility: "ai_enabled",
        editedAt: null,
      });
      await docs
        .deleteFolder(nested.id)
        .expect(409, { code: "FOLDER_NOT_EMPTY" });
      await docs.delete(doc.id, 2).expect(200);
      await docs.get(doc.id).expect(404, { code: "DOCUMENT_UNAVAILABLE" });
      await docs.deleteFolder(nested.id).expect(200);
      await docs.deleteFolder(folder.id).expect(200);
      const history = await database.db
        .select()
        .from(documentActivity)
        .where(eq(documentActivity.projectId, id));
      expect(
        history
          .filter((entry) => entry.subjectId === doc.id)
          .map(({ actorId }) => actorId),
      ).toEqual([member.id, member.id, member.id]);
      expect(JSON.stringify(history)).not.toContain("API architecture");
    });

    it("serializes concurrent moves, checks entire subtree depth and protects non-empty folders", async () => {
      const docs = routes(await project());
      const a = (await docs.folder("A").expect(201)).body.id as string;
      const b = (await docs.folder("B").expect(201)).body.id as string;
      const results = await Promise.all([
        docs.moveFolder(a, b),
        docs.moveFolder(b, a),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(results.find(({ status }) => status === 409)?.body).toEqual({
        code: "FOLDER_CYCLE",
      });
      let parent = (await docs.folder("Depth root").expect(201)).body
        .id as string;
      for (let depth = 2; depth <= 8; depth++)
        parent = (await docs.folder("Nested", parent).expect(201)).body.id;
      await docs
        .folder("Too deep", parent)
        .expect(409, { code: "FOLDER_DEPTH_LIMIT" });
      await docs
        .moveFolder(results[0]?.status === 200 ? b : a, parent)
        .expect(409, { code: "FOLDER_DEPTH_LIMIT" });

      const empty = (await docs.folder("Contended").expect(201)).body
        .id as string;
      const [added, removed] = await Promise.all([
        docs.create("Draft", empty),
        docs.deleteFolder(empty),
      ]);
      expect([
        [201, 409],
        [404, 200],
      ]).toContainEqual([added.status, removed.status]);
    });

    it("scope-checks members, revokes future AI eligibility and requires consent to re-enable", async () => {
      const id = await project();
      const docs = routes(id);
      const doc = (await docs.create("Architecture").expect(201)).body;
      const foreign = routes(await project());
      await foreign.get(doc.id).expect(404, { code: "DOCUMENT_UNAVAILABLE" });
      await routes(id, outsider.cookie)
        .get(doc.id)
        .expect(404, { code: "DOCUMENT_UNAVAILABLE" });
      await routes(id, outsider.cookie)
        .tree()
        .expect(404, { code: "DOCUMENT_UNAVAILABLE" });
      await api.get(`/api/projects/${id}/documents/tree`).expect(401);
      expect(await aiEligibleDocument(database.db, id, doc.id)).toEqual({
        id: doc.id,
        visibilityEpoch: 1,
      });

      await database.db
        .insert(projectMemberships)
        .values({ projectId: id, userId: outsider.id });
      const peer = routes(id, outsider.cookie);
      await peer
        .visibility(doc.id, 1, "human_only")
        .expect(200, { id: doc.id, version: 2, visibilityEpoch: 2 });
      expect(await aiEligibleDocument(database.db, id, doc.id)).toBeNull();
      expect((await docs.get(doc.id).expect(200)).body.visibility).toBe(
        "human_only",
      );
      await peer
        .visibility(doc.id, 2, "ai_enabled")
        .expect(409, { code: "DOCUMENT_VISIBILITY_CONFIRMATION_REQUIRED" });
      await peer
        .visibility(doc.id, 2, "ai_enabled", true)
        .expect(200, { id: doc.id, version: 3, visibilityEpoch: 3 });
      await docs.delete(doc.id, 3).expect(200);
      expect(await aiEligibleDocument(database.db, id, doc.id)).toBeNull();
    });
    it("rebuilds the human search projection from committed content and excludes tombstones", async () => {
      const id = await project();
      const docs = routes(id);
      const doc = (await docs.create("Onboarding").expect(201)).body;
      await docs.visibility(doc.id, 1, "human_only").expect(200);
      const state = new Y.Doc();
      const body = state.getXmlFragment("body");
      const heading = new Y.XmlElement("heading");
      const text = new Y.XmlText();
      body.insert(0, [heading]);
      heading.insert(0, [text]);
      text.insert(0, "Réunion and telemetry notes");
      const snapshot = Buffer.from(Y.encodeStateAsUpdate(state));
      state.destroy();
      expect(extractDocument(snapshot)).toMatchObject({
        text: "Réunion and telemetry notes",
        truncated: false,
      });
      await database.db
        .update(documentStates)
        .set({ state: snapshot, revision: 1n })
        .where(eq(documentStates.documentId, doc.id));
      const projection = documentProjection(database.db, 10);
      const search = (q: string, cookie = member.cookie) =>
        api
          .get(`/api/projects/${id}/documents/search`)
          .set("Cookie", cookie)
          .query({ q });
      try {
        projection.queue(doc.id);
        await expect
          .poll(async () => (await search("télémetry").expect(200)).body)
          .toEqual([]);
        await expect
          .poll(async () => (await search("telemetry").expect(200)).body)
          .toMatchObject([
            { documentId: doc.id, snippet: "Réunion and telemetry notes" },
          ]);
        expect((await search("Onboard").expect(200)).body[0].documentId).toBe(
          doc.id,
        );
        await search("telemetry", outsider.cookie).expect(404, {
          code: "DOCUMENT_UNAVAILABLE",
        });
        await database.db
          .delete(documentSearchContent)
          .where(eq(documentSearchContent.documentId, doc.id));
        projection.queue(doc.id, true);
        await expect
          .poll(async () => (await search("telemetry").expect(200)).body.length)
          .toBe(1);
        await docs.delete(doc.id, 2).expect(200);
        expect((await search("telemetry").expect(200)).body).toEqual([]);
      } finally {
        await projection.close();
      }
    });
  },
);
