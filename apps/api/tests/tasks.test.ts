import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { createDatabase } from "../src/db/client.js";
import {
  projectMemberships,
  taskBoards,
  taskColumns,
  taskComments,
  tasks,
  user,
} from "../src/db/schema/index.js";

const configured = process.env.PROBU_TASK_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
const password = "plan13-disposable-test-password";
const fields = {
  title: "Persist the board",
  description: "Task details",
  assignee: null,
  due: "2000-01-01",
  blocked: true,
  blocker: "Pending input",
  labels: [" Backend ", "backend"],
  priority: "high",
  status: "to do",
};

describe.skipIf(!configured)(
  "persistent tasks on disposable PostgreSQL",
  () => {
    let database: ReturnType<typeof createDatabase>;
    let api: ReturnType<typeof request>;

    beforeAll(() => {
      const url = new URL(configured!);
      if (url.hostname !== "127.0.0.1" || url.pathname !== "/probu_plan13_test")
        throw new Error(
          "Use the disposable loopback probu_plan13_test database.",
        );
      database = createDatabase(url, {});
      const auth = createHumanAuth(database.db, {
        origin,
        secret: "disposable-plan13-real-task-authentication",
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
        .set({ Origin: origin })
        .send({ name, email, password })
        .expect(200);
      const [account] = await database.db
        .update(user)
        .set({ emailVerified: true })
        .where(eq(user.email, email))
        .returning({ id: user.id });
      const signed = await api
        .post("/api/auth/sign-in/email")
        .set({ Origin: origin })
        .send({ email, password })
        .expect(200);
      const cookie = (
        signed.headers["set-cookie"] as unknown as string[]
      )[0]!.split(";")[0]!;
      return { id: account!.id, cookie };
    }

    async function project(cookie: string) {
      const payload = {
        creationKey: randomUUID(),
        name: "Tasks project",
        description: "",
        icon: "folder",
        color: "teal",
      };
      const create = () =>
        api
          .post("/api/projects")
          .set({ Cookie: cookie, Origin: origin })
          .send(payload)
          .expect(201);
      const first = await create();
      expect((await create()).body.id).toBe(first.body.id);
      return first.body.id as string;
    }

    it("provisions five columns once and protects scoped, versioned task operations", async () => {
      const owner = await human("Alex");
      const teammate = await human("Sam");
      const outsider = await human("Morgan");
      const projectId = await project(owner.cookie);
      const foreignProject = await project(outsider.cookie);
      const path = `/api/projects/${projectId}/tasks`;
      const ownerHeaders = { Cookie: owner.cookie, Origin: origin };
      await database.db
        .insert(projectMemberships)
        .values({ projectId, userId: teammate.id });

      const boards = await database.db
        .select()
        .from(taskBoards)
        .where(eq(taskBoards.projectId, projectId));
      expect(boards).toHaveLength(1);
      const columns = await database.db
        .select()
        .from(taskColumns)
        .where(eq(taskColumns.boardId, boards[0]!.id))
        .orderBy(taskColumns.position);
      expect(columns.map(({ key, complete }) => [key, complete])).toEqual([
        ["backlog", false],
        ["to do", false],
        ["in progress", false],
        ["in review", false],
        ["done", true],
      ]);

      await api.get(path).expect(401);
      await api.get(path).set("Cookie", outsider.cookie).expect(404);
      await api
        .post(path)
        .set({ ...ownerHeaders, Origin: "https://foreign.example" })
        .send(fields)
        .expect(403);
      const payload = {
        ...fields,
        assignee: teammate.id,
        operationId: randomUUID(),
      };
      const created = await api
        .post(path)
        .set(ownerHeaders)
        .send(payload)
        .expect(201);
      const id = created.body.id as string;
      const detail = `${path}/${id}`;
      expect(
        (await api.post(path).set(ownerHeaders).send(payload).expect(201)).body
          .id,
      ).toBe(id);
      await api
        .post(path)
        .set(ownerHeaders)
        .send({ ...payload, title: "Conflicting retry" })
        .expect(409);
      await api
        .get(`/api/projects/${foreignProject}/tasks/${id}`)
        .set("Cookie", outsider.cookie)
        .expect(404);
      await api
        .patch(detail)
        .set(ownerHeaders)
        .send({ operationId: randomUUID(), version: 1, assignee: outsider.id })
        .expect(422);
      const first = await api.get(detail).set(ownerHeaders).expect(200);
      expect(first.body).toMatchObject({
        title: fields.title,
        assignee: teammate.id,
        labels: ["backend"],
        version: 1,
      });
      await expect(
        database.db
          .update(tasks)
          .set({ boardId: randomUUID() })
          .where(eq(tasks.id, id)),
      ).rejects.toThrow();

      const edit = (title: string) =>
        api
          .patch(detail)
          .set(ownerHeaders)
          .send({ operationId: randomUUID(), version: 1, title });
      expect(
        (await Promise.all([edit("Concurrent A"), edit("Concurrent B")]))
          .map((result) => result.status)
          .sort(),
      ).toEqual([200, 409]);

      const second = await api
        .post(path)
        .set(ownerHeaders)
        .send({ ...fields, title: "Second", operationId: randomUUID() })
        .expect(201);
      const board = await api.get(path).set(ownerHeaders).expect(200);
      const move = (taskId: string, status: string, anchor: unknown) =>
        api
          .patch(`${path}/${taskId}/position`)
          .set(ownerHeaders)
          .send({
            operationId: randomUUID(),
            version: board.body.tasks.find(
              (item: { id: string }) => item.id === taskId,
            ).version,
            revision: board.body.revision,
            status,
            anchor,
          });
      await move(second.body.id, "to do", { id, side: "before" }).expect(200);
      await move(id, "in review", null).expect(409);
      const reordered = await api.get(path).set(ownerHeaders).expect(200);
      expect(reordered.body.tasks.map(({ id }: { id: string }) => id)).toEqual([
        second.body.id,
        id,
      ]);

      const comment = { operationId: randomUUID(), text: "I can take this." };
      const teammateHeaders = { Cookie: teammate.cookie, Origin: origin };
      await api
        .post(detail + "/comments")
        .set(teammateHeaders)
        .send(comment)
        .expect(201);
      await api
        .post(detail + "/comments")
        .set(teammateHeaders)
        .send(comment)
        .expect(201);
      await api
        .delete(`/api/projects/${projectId}/members/me`)
        .set(teammateHeaders)
        .expect(204);
      await api.get(detail).set(teammateHeaders).expect(404);
      const afterLeave = await api.get(detail).set(ownerHeaders).expect(200);
      expect(afterLeave.body.assignee).toBeNull();
      expect(afterLeave.body.comments).toMatchObject([
        { name: "Sam", actor: teammate.id, text: comment.text },
      ]);
      expect(
        afterLeave.body.activity.some(
          (item: { actor: string; text: string }) =>
            item.actor === teammate.id && item.text.includes("Assignment"),
        ),
      ).toBe(true);
      expect(
        (
          await api
            .get(path + "/summary")
            .set(ownerHeaders)
            .expect(200)
        ).body.overdue,
      ).toBe(2);

      await api
        .delete(detail)
        .set(ownerHeaders)
        .send({ operationId: randomUUID(), version: afterLeave.body.version })
        .expect(200);
      await api.get(detail).set(ownerHeaders).expect(404);
      await api
        .post(detail + "/comments")
        .set(ownerHeaders)
        .send({ ...comment, operationId: randomUUID() })
        .expect(404);
      expect(
        (
          await api
            .get(path + "/summary")
            .set(ownerHeaders)
            .expect(200)
        ).body.open,
      ).toBe(1);
      const retained = await database.db
        .select()
        .from(tasks)
        .where(eq(tasks.id, id));
      expect(retained[0]).toMatchObject({
        description: fields.description,
        deletedBy: owner.id,
      });
      expect(
        await database.db
          .select()
          .from(taskComments)
          .where(
            and(
              eq(taskComments.projectId, projectId),
              eq(taskComments.taskId, id),
            ),
          ),
      ).toHaveLength(1);
    }, 20_000);

    it("serializes competing reorders and assignment versus departure", async () => {
      const editor = await human("Reorder editor");
      const member = await human("Departing assignee");
      const projectId = await project(editor.cookie);
      const path = `/api/projects/${projectId}/tasks`;
      const editorHeaders = { Cookie: editor.cookie, Origin: origin };
      const memberHeaders = { Cookie: member.cookie, Origin: origin };
      await database.db
        .insert(projectMemberships)
        .values({ projectId, userId: member.id });
      const first = await api
        .post(path)
        .set(editorHeaders)
        .send({ ...fields, operationId: randomUUID() })
        .expect(201);
      const second = await api
        .post(path)
        .set(editorHeaders)
        .send({ ...fields, operationId: randomUUID() })
        .expect(201);
      const board = await api.get(path).set(editorHeaders).expect(200);
      const results = await Promise.all(
        [first.body.id, second.body.id].map((id) =>
          api.patch(`${path}/${id}/position`).set(editorHeaders).send({
            operationId: randomUUID(),
            version: 1,
            revision: board.body.revision,
            status: "done",
            anchor: null,
          }),
        ),
      );
      expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);

      const afterMoves = await api.get(path).set(editorHeaders).expect(200);
      const completed = afterMoves.body.tasks.filter(
        ({ complete }: { complete: boolean }) => complete,
      );
      expect(completed).toHaveLength(1);
      const [assignment, departure] = await Promise.all([
        api.patch(`${path}/${completed[0].id}`).set(editorHeaders).send({
          operationId: randomUUID(),
          version: completed[0].version,
          assignee: member.id,
        }),
        api.delete(`/api/projects/${projectId}/members/me`).set(memberHeaders),
      ]);
      expect([200, 422]).toContain(assignment.status);
      expect(departure.status).toBe(204);
      const task = await api
        .get(`${path}/${completed[0].id}`)
        .set(editorHeaders)
        .expect(200);
      expect(task.body.assignee).toBeNull();
      expect(
        (
          await api
            .get(path + "/summary")
            .set(editorHeaders)
            .expect(200)
        ).body,
      ).toMatchObject({
        done: 1,
        open: 1,
        overdue: 1,
      });
    }, 20_000);
  },
);
