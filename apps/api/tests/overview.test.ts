import { randomUUID } from "node:crypto";
import { projectOverviewSchema } from "@probu/contracts";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { createDatabase } from "../src/db/client.js";
import { user } from "../src/db/schema/index.js";

const configured = process.env.PROBU_OVERVIEW_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
const password = "disposable-overview-test-password";

describe.skipIf(!configured)(
  "Project overview on disposable PostgreSQL",
  () => {
    let database: ReturnType<typeof createDatabase>;
    let api: ReturnType<typeof request>;

    beforeAll(() => {
      const url = new URL(configured!);
      if (
        url.hostname !== "127.0.0.1" ||
        url.pathname !== "/probu_overview_test"
      )
        throw Error("Use the disposable probu_overview_test database");
      database = createDatabase(url, {});
      const auth = createHumanAuth(database.db, {
        origin,
        secret: "disposable-overview-test-authentication-secret",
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
        headers: {
          Origin: origin,
          Cookie: (
            signed.headers["set-cookie"] as unknown as string[]
          )[0]!.split(";")[0]!,
        },
      };
    }

    it("serves bounded attributed data to members and hides restricted content", async () => {
      const [alice, bob, eve] = await Promise.all([
        human("Alice"),
        human("Bob"),
        human("Eve"),
      ]);
      const created = await api
        .post("/api/projects")
        .set(alice.headers)
        .send({
          name: "Overview project",
          color: "teal",
          icon: "folder",
          description: "",
          creationKey: randomUUID(),
        })
        .expect(201);
      const path = "/api/projects/" + created.body.id;
      const issued = await api
        .post(path + "/invitations")
        .set(alice.headers)
        .expect(201);
      await api
        .post("/api/project-invitations/accept")
        .set(bob.headers)
        .send({ code: issued.body.code })
        .expect(200);

      // Authorization: signed out, nonmember and unknown project look identical.
      await api.get(path + "/overview").expect(401);
      const outsider = await api
        .get(path + "/overview")
        .set(eve.headers)
        .expect(404);
      const unknown = await api
        .get("/api/projects/" + randomUUID() + "/overview")
        .set(eve.headers)
        .expect(404);
      expect(outsider.body).toEqual(unknown.body);

      // Empty projects return honest zeros, no placeholders.
      const empty = projectOverviewSchema.parse(
        (
          await api
            .get(path + "/overview")
            .set(alice.headers)
            .expect(200)
        ).body,
      );
      expect(empty.tasks).toMatchObject({ total: 0, done: 0, open: 0 });
      expect(empty.activity).toEqual([]);
      expect(empty.documents).toEqual([]);
      expect(empty.canvases).toEqual({ recent: [], preview: null });
      expect(empty.agents).toEqual([]);

      const task = (fields: Record<string, unknown>) =>
        api
          .post(path + "/tasks")
          .set(alice.headers)
          .send({
            description: "",
            priority: "medium",
            assignee: null,
            due: null,
            labels: [],
            blocked: false,
            blocker: "",
            operationId: randomUUID(),
            ...fields,
          })
          .expect(201);
      const today = new Date().toISOString().slice(0, 10);
      await task({ title: "Mine open", status: "to do", assignee: alice.id });
      await task({ title: "Done one", status: "done" });
      await task({
        title: "Late and unassigned",
        status: "in progress",
        due: "2000-01-01",
      });
      await task({ title: "Due today", status: "to do", due: today });

      // Restricted content that must never reach the overview.
      const humanDoc = await api
        .post(path + "/documents")
        .set(alice.headers)
        .send({
          title: "HUMAN-ONLY-DOC-TITLE",
          folderId: null,
          visibility: "human_only",
          operationId: randomUUID(),
        })
        .expect(201);
      await api
        .post(path + "/documents")
        .set(alice.headers)
        .send({
          title: "Shared notes",
          folderId: null,
          visibility: "ai_enabled",
          operationId: randomUUID(),
        })
        .expect(201);
      const box = (id: string, label: string) => ({
        kind: "box",
        id,
        label,
        role: "compute",
        shape: "rounded",
        x: 10,
        y: 20,
        w: 120,
        h: 70,
      });
      const makeCanvas = async (title: string, visibility: string) => {
        const canvas = await api
          .post(path + "/canvases")
          .set(alice.headers)
          .send({ title, visibility, operationId: randomUUID() })
          .expect(201);
        await api
          .post(path + "/canvases/" + canvas.body.id + "/ops")
          .set(alice.headers)
          .send({
            operationId: randomUUID(),
            baseRevision: 0,
            ops: [
              { op: "add", el: box("a", title + " node") },
              { op: "add", el: { ...box("b", "Second"), x: 300 } },
              {
                op: "add",
                el: {
                  kind: "edge",
                  id: "e",
                  from: { id: "a" },
                  to: { id: "b" },
                  route: "straight",
                  style: "solid",
                  head: "end",
                },
              },
            ],
          })
          .expect(200);
        return canvas.body.id as string;
      };
      await makeCanvas("Shared canvas", "ai_enabled");
      await makeCanvas("HUMAN-ONLY-CANVAS-TITLE", "human_only");
      await api
        .post(path + "/chat/channels")
        .set(alice.headers)
        .send({ name: "private-room", kind: "human" })
        .expect(201);
      const dm = await api
        .post(path + "/chat/direct")
        .set(alice.headers)
        .send({ teammateId: bob.id })
        .expect(200);
      await api
        .post(path + "/chat/conversations/" + dm.body.id + "/messages")
        .set(alice.headers)
        .send({ body: "DIRECT-MESSAGE-BODY", submissionId: randomUUID() })
        .expect(201);

      const read = async (who: typeof alice) =>
        (
          await api
            .get(path + "/overview")
            .set(who.headers)
            .expect(200)
        ).body;
      const [aliceView, bobView] = [await read(alice), await read(bob)];
      const parsed = projectOverviewSchema.parse(aliceView);

      // Counts agree with the existing task summary endpoint.
      const summary = (
        await api
          .get(path + "/tasks/summary")
          .set(alice.headers)
          .expect(200)
      ).body;
      expect(parsed.tasks).toMatchObject({
        open: summary.open,
        done: summary.done,
        overdue: summary.overdue,
        unassigned: summary.unassigned,
        total: summary.open + summary.done,
      });
      expect(parsed.tasks.overdue).toBe(1);
      expect(parsed.tasks.statusCounts).toEqual({
        backlog: 0,
        "to do": 2,
        "in progress": 1,
        "in review": 0,
        done: 1,
      });
      expect(parsed.tasks.mine.map((item) => item.title)).toEqual([
        "Mine open",
      ]);
      expect(bobView.tasks.mine).toEqual([]);
      expect(parsed.tasks.dueDates).toContainEqual({ date: today, count: 1 });

      // Restricted content: DMs, human-only channels and message bodies never appear.
      const serialized = JSON.stringify(aliceView);
      expect(serialized).not.toContain("DIRECT-MESSAGE-BODY");
      expect(serialized).not.toContain("private-room");
      // Human-only documents and canvases are visible to the human member's own
      // recent lists, flagged, but excluded from activity and from the preview.
      expect(
        parsed.documents.find((d) => d.id === humanDoc.body.id),
      ).toMatchObject({ visibility: "human_only" });
      expect(JSON.stringify(parsed.activity)).not.toContain("HUMAN-ONLY");
      expect(parsed.canvases.preview?.title).toBe("Shared canvas");
      expect(parsed.canvases.preview?.scene).toMatchObject({
        nodes: [{ label: "Shared canvas node" }, { label: "Second" }],
        edges: [{ from: "a", to: "b" }],
      });
      expect(JSON.stringify(parsed.canvases.preview)).not.toContain(
        "HUMAN-ONLY",
      );

      // Attribution is the real actor and the feed is bounded and newest first.
      expect(parsed.activity.length).toBeLessThanOrEqual(8);
      expect(
        parsed.activity.every((event) => event.actor.name === "Alice"),
      ).toBe(true);
      const times = parsed.activity.map((event) => event.at);
      expect([...times].sort().reverse()).toEqual(times);
      expect(parsed.documents.length).toBeLessThanOrEqual(3);
      expect(parsed.canvases.recent.length).toBeLessThanOrEqual(4);
      expect(parsed.tasks.mine.length).toBeLessThanOrEqual(5);
      expect(aliceView.activity).toEqual(bobView.activity);

      const mine = parsed.tasks.mine[0]!;
      const position = path + "/tasks/" + mine.id + "/position";
      await api
        .patch(position)
        .set(bob.headers)
        .send({
          revision: parsed.tasks.revision,
          version: mine.version,
          status: "in review",
          anchor: null,
          operationId: randomUUID(),
        })
        .expect(200);
      const snapshot = projectOverviewSchema.parse(await read(alice));
      const move = {
        revision: snapshot.tasks.revision,
        version: snapshot.tasks.mine[0]!.version,
        status: "done",
        anchor: null,
        operationId: randomUUID(),
      };
      await api.patch(position).set(eve.headers).send(move).expect(404);
      await api.patch(position).set(alice.headers).send(move).expect(200);
      await api.patch(position).set(alice.headers).send(move).expect(200);
      const completed = projectOverviewSchema.parse(await read(alice));
      expect(completed.tasks.mine).toEqual([]);
      expect(completed.tasks.statusCounts).toMatchObject({
        "to do": 1,
        done: 2,
      });
      expect(completed.activity).toContainEqual(
        expect.objectContaining({
          action: "task_completed",
          actor: expect.objectContaining({ id: alice.id }),
          subject: expect.objectContaining({ id: mine.id }),
        }),
      );
      expect(completed.activity).toContainEqual(
        expect.objectContaining({
          action: "task_moved",
          actor: expect.objectContaining({ id: bob.id }),
          subject: expect.objectContaining({ id: mine.id }),
        }),
      );

      // Leaving no trace after access is lost is covered by project tests; a
      // removed or never-member session cannot read the endpoint at all.
      await api
        .get(path + "/overview")
        .set(eve.headers)
        .expect(404);
    });
  },
);
