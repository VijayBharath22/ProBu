import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import request from "supertest";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { createDatabase } from "../src/db/client.js";
import {
  canvasActivity,
  canvases,
  canvasFileBindings,
  storedFiles,
  user,
} from "../src/db/schema/index.js";
import { aiEligibleCanvas } from "../src/canvas/service.js";
import { fileService } from "../src/files/service.js";
import { fileConfig } from "../src/files/config.js";
import { localStorage } from "../src/files/storage.js";
import { sweepCanvasFiles } from "../src/files/canvas-bindings.js";

const configured = process.env.PROBU_CANVAS_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
const password = "disposable-plan17-canvas-password";
describe.skipIf(!configured)("Canvas on disposable PostgreSQL", () => {
  let database: ReturnType<typeof createDatabase>;
  let api: ReturnType<typeof request>;
  let files: ReturnType<typeof fileService>;
  let root: string;
  beforeAll(async () => {
    const url = new URL(configured!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/probu_plan17_test")
      throw Error("Use a disposable Canvas database");
    database = createDatabase(url, {});
    root = await mkdtemp(join(tmpdir(), "probu-canvas-test-"));
    const cfg = fileConfig({ FILE_STORAGE_ROOT: root });
    files = fileService(
      database.db,
      cfg,
      await localStorage(root, cfg.headroom),
    );
  });
  beforeEach(() => {
    const auth = createHumanAuth(database.db, {
      origin,
      secret: "disposable-plan17-canvas-test-authentication",
      mail: async () => {},
    });
    api = request(
      createApp({
        database,
        auth,
        files,
        capabilities: { email: true, google: false, github: false },
      }),
    );
  });
  afterAll(async () => {
    await files?.close();
    await database?.close();
    if (root) await rm(root, { force: true, recursive: true });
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
    return { id: created.body.id as string, path: path + "/canvases" };
  }

  const box = {
    kind: "box",
    id: "gateway",
    label: "Gateway",
    role: "compute",
    shape: "rounded",
    x: 10,
    y: 20,
    w: 120,
    h: 70,
  };
  it("isolates projects, atomically commits operations, deduplicates retries and soft deletes", async () => {
    const [alice, bob, eve] = await Promise.all([
      human("Alice"),
      human("Bob"),
      human("Eve"),
    ]);
    const project = await projectWithMember(alice, bob);
    const a = { Origin: origin, Cookie: alice.cookie },
      b = { Origin: origin, Cookie: bob.cookie },
      e = { Origin: origin, Cookie: eve.cookie };
    const input = { title: "System architecture", operationId: randomUUID() };
    const created = await api.post(project.path).set(a).send(input).expect(201);
    await api.post(project.path).set(a).send(input).expect(201, created.body);
    await api.get(project.path).set(e).expect(404);
    const path = project.path + "/" + created.body.id;
    await api.get(path).set(e).expect(404);
    const one = {
      operationId: randomUUID(),
      baseRevision: 0,
      ops: [{ op: "add", el: box }],
    };
    const two = {
      operationId: randomUUID(),
      baseRevision: 0,
      ops: [{ op: "add", el: { ...box, id: "other" } }],
    };
    const results = await Promise.all([
      api
        .post(path + "/ops")
        .set(a)
        .send(one),
      api
        .post(path + "/ops")
        .set(b)
        .send(two),
    ]);
    expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
    const winner = results[0]!.ok ? one : two,
      headers = results[0]!.ok ? a : b;
    await api
      .post(path + "/ops")
      .set(headers)
      .send(winner)
      .expect(200);
    await api
      .post(path + "/ops")
      .set(headers)
      .send({ ...winner, ops: [{ op: "delete", id: "gateway" }] })
      .expect(409);
    await api
      .post(path + "/ops")
      .set(a)
      .send({
        operationId: randomUUID(),
        baseRevision: 1,
        ops: [
          {
            op: "update",
            id: winner.ops[0]!.el.id,
            patch: { fileId: randomUUID() },
          },
        ],
      })
      .expect(400);
    const fresh = await api.get(path).set(b).expect(200);
    expect(fresh.body.scene.revision).toBe(1);
    expect(fresh.body.scene.order).toEqual([winner.ops[0]!.el.id]);
    expect(
      await aiEligibleCanvas(database.db, project.id, created.body.id),
    ).not.toBeNull();
    await api
      .patch(path)
      .set(b)
      .send({
        operationId: randomUUID(),
        version: 1,
        visibility: "human_only",
        title: "Private architecture",
      })
      .expect(200);
    expect(
      await aiEligibleCanvas(database.db, project.id, created.body.id),
    ).toBeNull();
    const search = await api
      .get(project.path)
      .set(a)
      .query({ q: "private" })
      .expect(200);
    expect(search.body.map((item: { id: string }) => item.id)).toEqual([
      created.body.id,
    ]);
    const activity = await database.db
      .select()
      .from(canvasActivity)
      .where(eq(canvasActivity.canvasId, created.body.id));
    expect(activity.filter((event) => event.action === "ops")).toHaveLength(1);
    const removal = { operationId: randomUUID(), version: 2 };
    await api.delete(path).set(b).send(removal).expect(200);
    await api.delete(path).set(b).send(removal).expect(200);
    await api.get(path).set(a).expect(404);
    const surviving = await api
      .post(project.path)
      .set(b)
      .send({ title: "Surviving canvas", operationId: randomUUID() })
      .expect(201);
    await api
      .delete("/api/projects/" + project.id + "/members/me")
      .set(a)
      .expect(204);
    await api
      .get(project.path + "/" + surviving.body.id)
      .set(a)
      .expect(404);
    await api
      .get(project.path + "/" + surviving.body.id)
      .set(b)
      .expect(200);
  });
  it("validates private image references and retains detached bytes until grace expires", async () => {
    const alice = await human("Image editor"),
      bob = await human("Image reader"),
      eve = await human("Image outsider");
    const project = await projectWithMember(alice, bob);
    const a = { Origin: origin, Cookie: alice.cookie },
      b = { Origin: origin, Cookie: bob.cookie },
      e = { Origin: origin, Cookie: eve.cookie };
    const created = await api
      .post(project.path)
      .set(a)
      .send({ operationId: randomUUID(), title: "Images" })
      .expect(201);
    const other = await api
      .post(project.path)
      .set(a)
      .send({ operationId: randomUUID(), title: "Other canvas" })
      .expect(201);
    const path = project.path + "/" + created.body.id;
    const png = await sharp({
      create: { width: 32, height: 24, channels: 3, background: "#209080" },
    })
      .png()
      .toBuffer();
    const reservation = await api
      .post(path + "/files")
      .set(a)
      .send({
        uploadId: randomUUID(),
        filename: "shot.png",
        contentType: "image/png",
        sizeBytes: png.length,
      })
      .expect(201);
    const fileId = reservation.body.id;
    const filePath = path + "/files/" + fileId;
    await api
      .put(filePath + "/content")
      .set(a)
      .type("application/octet-stream")
      .send(png)
      .expect(200);
    const el = {
      kind: "image",
      id: "screenshot",
      fileId,
      x: 0,
      y: 0,
      w: 32,
      h: 24,
    };
    const operation = (baseRevision: number, ops: unknown[]) => ({
      operationId: randomUUID(),
      baseRevision,
      ops,
    });
    await api
      .post(project.path + "/" + other.body.id + "/ops")
      .set(a)
      .send(operation(0, [{ op: "add", el }]))
      .expect(400);
    await api
      .post(path + "/ops")
      .set(a)
      .send(operation(0, [{ op: "add", el }]))
      .expect(200);
    await api
      .get(filePath + "/preview")
      .set(b)
      .expect(200)
      .expect("Cache-Control", "private, no-store");
    await api
      .get(filePath + "/preview")
      .set(e)
      .expect(404);
    await api
      .post(path + "/ops")
      .set(b)
      .send(operation(1, [{ op: "delete", id: el.id }]))
      .expect(200);
    await sweepCanvasFiles(database.db);
    await api
      .post(path + "/ops")
      .set(b)
      .send(operation(2, [{ op: "add", el }]))
      .expect(200);
    await api
      .post(path + "/ops")
      .set(b)
      .send(operation(3, [{ op: "delete", id: el.id }]))
      .expect(200);
    await database.db
      .update(canvasFileBindings)
      .set({ unreferencedSince: new Date(Date.now() - 8 * 86400000) })
      .where(eq(canvasFileBindings.fileId, fileId));
    await sweepCanvasFiles(database.db);
    const [row] = await database.db
      .select()
      .from(storedFiles)
      .where(eq(storedFiles.id, fileId));
    expect(row?.state).toBe("purging");
    await api
      .post(path + "/ops")
      .set(a)
      .send(operation(4, [{ op: "add", el }]))
      .expect(400);
    await api
      .delete(path)
      .set(b)
      .send({ operationId: randomUUID(), version: 1 })
      .expect(200);
    await api
      .get(filePath + "/preview")
      .set(b)
      .expect(404);
    await database.db
      .update(canvases)
      .set({ purgeAfter: new Date(0) })
      .where(eq(canvases.id, created.body.id));
    await sweepCanvasFiles(database.db);
    const [tombstone] = await database.db
      .select()
      .from(canvases)
      .where(eq(canvases.id, created.body.id));
    expect(tombstone?.title).toBeNull();
  });
});
