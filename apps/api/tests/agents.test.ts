import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { and, eq, sql } from "drizzle-orm";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admitAgent, guardAgentWrite } from "../src/agents/guard.js";
import { agentService } from "../src/agents/service.js";
import { createDatabase } from "../src/db/client.js";
import {
  account,
  agentCredentials,
  agentEvents,
  agents,
  projectMemberships,
  session,
  taskActivity,
  tasks,
  user,
} from "../src/db/schema/index.js";
import {
  lockProject,
  projectService,
  type HumanActor,
} from "../src/projects/service.js";
import { taskService } from "../src/tasks/service.js";

const configured = process.env.PROBU_AGENT_TEST_DATABASE_URL;
const edit = (version: number, title: string, claimToken?: string) => ({
  operationId: randomUUID(),
  version,
  title,
  claimToken,
});

describe.skipIf(!configured)(
  "agents and tasks on disposable PostgreSQL",
  () => {
    let database: ReturnType<typeof createDatabase>;

    beforeAll(() => {
      const url = new URL(configured!);
      if (url.hostname !== "127.0.0.1" || url.pathname !== "/probu_plan19_test")
        throw new Error("Use the disposable local probu_plan19_test database.");
      database = createDatabase(url, {
        max: 20,
        options: "-c lock_timeout=3000 -c statement_timeout=5000",
      });
    });
    afterAll(async () => database?.close());

    async function human(name: string): Promise<HumanActor> {
      const id = randomUUID();
      await database.db
        .insert(user)
        .values({ id, name, email: id + "@example.test" });
      return { kind: "human", id };
    }

    async function setup() {
      const registrar = await human("Registrar");
      const teammate = await human("Teammate");
      const projects = projectService(database.db);
      const project = await projects.create(registrar, {
        creationKey: randomUUID(),
        name: "Synthetic project",
        description: "",
        icon: "folder",
        color: "teal",
      });
      await database.db
        .insert(projectMemberships)
        .values({ projectId: project.id, userId: teammate.id });
      const management = agentService(database.db);
      const taskApi = taskService(database.db);
      async function register(
        name: string,
        preset: "reader" | "contributor" = "contributor",
      ) {
        const registered = await management.register(registrar, project.id, {
          name,
          client: "codex",
          preset,
          expiresInDays: 90,
        });
        const actor = (await admitAgent(
          database.db,
          registered.credential.token,
        ))!;
        expect(actor.id).toBe(registered.id);
        return { actor, registered };
      }
      return {
        registrar,
        teammate,
        projects,
        projectId: project.id,
        management,
        taskApi,
        register,
      };
    }

    it("protects shadow principal tables and only returns a token at issuance", async () => {
      const { register, registrar, projectId, management, teammate } =
        await setup();
      const { actor, registered } = await register("Scribe", "reader");
      const expiresAt = new Date(Date.now() + 60_000);
      const constraintError = { cause: { code: "23514" } };
      await expect(
        database.db
          .insert(projectMemberships)
          .values({ projectId, userId: actor.id }),
      ).rejects.toMatchObject(constraintError);
      await expect(
        database.db.insert(session).values({
          id: randomUUID(),
          token: randomUUID(),
          userId: actor.id,
          expiresAt,
        }),
      ).rejects.toMatchObject(constraintError);
      await expect(
        database.db.insert(account).values({
          id: randomUUID(),
          accountId: randomUUID(),
          providerId: "credential",
          userId: actor.id,
        }),
      ).rejects.toMatchObject(constraintError);
      await expect(
        database.db
          .update(user)
          .set({ principalKind: "human", email: "other@example.test" })
          .where(eq(user.id, actor.id)),
      ).rejects.toMatchObject(constraintError);
      expect(
        JSON.stringify(await management.list(registrar, projectId)),
      ).not.toContain(registered.credential.token);
      await expect(
        management.change(teammate, projectId, actor.id, {
          action: "preset",
          preset: "contributor",
        }),
      ).rejects.toMatchObject({ code: "AGENT_REGISTRAR_REQUIRED" });
      const mail: string[] = [];
      const origin = "http://localhost:5173";
      const auth = createHumanAuth(database.db, {
        origin,
        secret: "plan19-disposable-auth-test-secret",
        mail: async ({ to }) => {
          mail.push(to);
        },
      });
      const api = request(
        createApp({
          database,
          auth,
          capabilities: { email: true, google: false, github: false },
        }),
      );
      const email = actor.id + "@agents.probu.invalid";
      const password = "synthetic-password-for-shadow";
      await api
        .post("/api/auth/sign-in/email")
        .set("Origin", origin)
        .send({ email, password })
        .expect(401);
      await api
        .post("/api/auth/request-password-reset")
        .set("Origin", origin)
        .send({ email, redirectTo: origin + "/set-new-password" })
        .expect(200);
      const signUp = await api
        .post("/api/auth/sign-up/email")
        .set("Origin", origin)
        .send({ email, password, name: "Shadow" });
      expect(signUp.headers["set-cookie"]).toBeUndefined();
      expect(mail).toEqual([]);
      expect(
        await database.db
          .select()
          .from(session)
          .where(eq(session.userId, actor.id)),
      ).toEqual([]);
      const rotated = await management.change(registrar, projectId, actor.id, {
        action: "rotate",
        grace: true,
        expiresInDays: 30,
      });
      expect("credential" in rotated).toBe(true);
      expect(
        await admitAgent(database.db, registered.credential.token),
      ).not.toBeNull();
      const [old] = await database.db
        .select()
        .from(agentCredentials)
        .where(eq(agentCredentials.id, actor.credentialId));
      expect(old!.expiresAt.getTime()).toBeLessThanOrEqual(
        Date.now() + 3_600_000,
      );
      await management.change(teammate, projectId, actor.id, {
        action: "disable",
      });
      expect(
        await admitAgent(database.db, registered.credential.token),
      ).toBeNull();
      await management.change(registrar, projectId, actor.id, {
        action: "enable",
      });
      await management.change(registrar, projectId, actor.id, {
        action: "rotate",
        grace: false,
        expiresInDays: 30,
      });
      expect(
        await admitAgent(database.db, registered.credential.token),
      ).toBeNull();
    });

    it("lets exactly one actor update a shared task version and preserves original receipts", async () => {
      const { register, projectId, taskApi, teammate } = await setup();
      const { actor } = await register("Builder");
      const input = { operationId: randomUUID(), title: "Initial" };
      const { id } = await taskApi.createAgent(actor, input);
      expect(await taskApi.createAgent(actor, input)).toEqual({ id });
      await expect(
        taskApi.createAgent(actor, { ...input, title: "Other" }),
      ).rejects.toMatchObject({ code: "TASK_OPERATION_CONFLICT" });
      const results = await Promise.allSettled([
        taskApi.edit(teammate, projectId, id, edit(1, "Human")),
        taskApi.editAgent(actor, id, edit(1, "Agent")),
      ]);
      expect(
        results.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      expect(results).toContainEqual(
        expect.objectContaining({
          status: "rejected",
          reason: expect.objectContaining({ code: "TASK_VERSION_CONFLICT" }),
        }),
      );
      const board = await taskApi.board(teammate, projectId);
      expect(board.tasks[0]).toMatchObject({ version: 2, reporter: actor.id });
      await database.db.transaction(async (tx) => {
        await lockProject(tx, projectId);
        await taskApi.editAgent(actor, id, edit(2, "Progress"));
        await taskApi.claim(actor, id, {});
      });
      await expect(
        taskApi.editAgent(actor, id, edit(2, "Late")),
      ).rejects.toMatchObject({ code: "TASK_VERSION_CONFLICT" });
    });

    it("serializes claims, enforces the cap, and rejects stale epochs on unclaimed tasks", async () => {
      const { register, projectId, taskApi, teammate } = await setup();
      const { actor } = await register("Builder");
      const { actor: second } = await register("Reviewer");
      const ids = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          taskApi.createAgent(actor, {
            operationId: randomUUID(),
            title: "Task " + i,
          }),
        ),
      );
      const id = ids[0]!.id;
      const outcomes = await Promise.allSettled(
        [actor, second].map((who) => taskApi.claim(who, id, {})),
      );
      expect(
        outcomes.filter((outcome) => outcome.status === "fulfilled"),
      ).toHaveLength(1);
      await taskApi.release(teammate, projectId, id, {});
      const first = await taskApi.claim(actor, id, {});
      expect((await taskApi.claim(actor, id, {})).claimToken).toBe(
        first.claimToken,
      );
      await database.db
        .update(tasks)
        .set({ claimExpiresAt: sql`clock_timestamp() - interval '1 second'` })
        .where(eq(tasks.id, id));
      await expect(
        taskApi.editAgent(actor, id, edit(1, "Expired", first.claimToken)),
      ).rejects.toMatchObject({ code: "STALE_CLAIM" });
      const secondLease = await taskApi.claim(actor, id, {});
      expect(secondLease.claimToken).not.toBe(first.claimToken);
      await expect(
        taskApi.editAgent(actor, id, edit(1, "Delayed", first.claimToken)),
      ).rejects.toMatchObject({ code: "STALE_CLAIM" });
      const capped = await Promise.allSettled(
        ids.slice(1).map(({ id }) => taskApi.claim(actor, id, {})),
      );
      expect(
        capped.filter((outcome) => outcome.status === "fulfilled"),
      ).toHaveLength(4);
      await taskApi.release(teammate, projectId, id, {});
      await expect(
        taskApi.editAgent(
          actor,
          id,
          edit(1, "Released", secondLease.claimToken),
        ),
      ).rejects.toMatchObject({ code: "STALE_CLAIM" });
      await taskApi.editAgent(actor, id, edit(1, "Unclaimed"));
    });

    it.each(["departure", "credential revocation"] as const)(
      "linearizes a guarded write against %s",
      async (action) => {
        const {
          register,
          registrar,
          projectId,
          taskApi,
          teammate,
          projects,
          management,
        } = await setup();
        const { actor, registered } = await register("Builder");
        const { id } = await taskApi.createAgent(actor, {
          operationId: randomUUID(),
          title: "Initial",
        });
        const claim = await taskApi.claim(actor, id, {});
        let resolveAuthorization!: () => void;
        let rejectAuthorization!: (error: unknown) => void;
        let releaseWriter!: () => void;
        const authorizationLocked = new Promise<void>((resolve, reject) => {
          resolveAuthorization = resolve;
          rejectAuthorization = reject;
        });
        const finishWrite = new Promise<void>((resolve) => {
          releaseWriter = resolve;
        });
        const writer = database.db.transaction(async (tx) => {
          try {
            await guardAgentWrite(tx, actor);
            resolveAuthorization();
            await finishWrite;
            await tx
              .update(tasks)
              .set({ title: "Authorized before revocation" })
              .where(eq(tasks.id, id));
          } catch (error) {
            rejectAuthorization(error);
            throw error;
          }
        });
        await authorizationLocked;
        const revocation =
          action === "departure"
            ? projects.leave(registrar, projectId)
            : management.change(teammate, projectId, actor.id, {
                action: "revoke-credentials",
              });
        try {
          for (let attempt = 0; attempt < 40; attempt++) {
            const { rows } = await database.db.execute<{
              waiting: boolean;
            }>(sql`
          select exists (select 1 from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock') as waiting
        `);
            if (rows[0]?.waiting) break;
            if (attempt === 39)
              throw new Error("Revocation never waited for the writer");
            await delay(20);
          }
        } finally {
          releaseWriter();
          await Promise.all([writer, revocation]);
        }
        expect(
          await admitAgent(database.db, registered.credential.token),
        ).toBeNull();
        await expect(
          taskApi.editAgent(actor, id, edit(1, "Too late", claim.claimToken)),
        ).rejects.toMatchObject({ code: "AGENT_UNAUTHORIZED" });
        const [task] = await database.db
          .select()
          .from(tasks)
          .where(eq(tasks.id, id));
        expect(task).toMatchObject({
          title: "Authorized before revocation",
          claimedBy: null,
          createdBy: actor.id,
        });
        if (action === "departure") {
          const [agent] = await database.db
            .select()
            .from(agents)
            .where(eq(agents.id, actor.id));
          expect(agent).toMatchObject({
            registeredBy: registrar.id,
            registrarMembershipUserId: null,
            status: "revoked",
          });
          const members = await projects.members(teammate, projectId);
          expect(members.map(({ id }) => id)).toEqual([teammate.id]);
          expect(
            await database.db
              .select()
              .from(agentEvents)
              .where(
                and(
                  eq(agentEvents.agentId, actor.id),
                  eq(agentEvents.action, "owner_left"),
                ),
              ),
          ).toHaveLength(1);
          expect(
            await database.db
              .select()
              .from(taskActivity)
              .where(
                and(
                  eq(taskActivity.taskId, id),
                  eq(taskActivity.actorId, actor.id),
                ),
              ),
          ).toHaveLength(2);
          await database.db
            .insert(projectMemberships)
            .values({ projectId, userId: registrar.id });
          expect(
            await admitAgent(database.db, registered.credential.token),
          ).toBeNull();
        }
      },
    );
  },
);
