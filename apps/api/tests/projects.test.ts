import { createHash, randomUUID } from "node:crypto";
import { and, count, eq, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { AuthMail } from "../src/auth/email.js";
import { createHumanAuth } from "../src/auth/service.js";
import { createDatabase } from "../src/db/client.js";
import {
  projectInvitations,
  projectLifecycleEvents,
  projectMemberships,
  projects,
  user,
} from "../src/db/schema/index.js";

const origin = "http://localhost:5173";
const password = "disposable-test-password";
const configured = process.env.PROBU_PROJECT_TEST_DATABASE_URL;
const details = {
  name: "Hackathon notebook",
  description: "Plans",
  icon: "folder",
  color: "purple",
};
const missing = { code: "PROJECT_NOT_FOUND" };
const unavailable = { code: "INVITATION_UNAVAILABLE" };

describe.skipIf(!configured)(
  "project membership on disposable PostgreSQL",
  () => {
    let database: ReturnType<typeof createDatabase>;
    let api: ReturnType<typeof request>;
    let auth: ReturnType<typeof createHumanAuth>;
    const mailbox: Parameters<AuthMail>[0][] = [];

    beforeAll(() => {
      const url = new URL(configured!);
      if (
        !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
        url.pathname !== "/probu_plan12_test"
      )
        throw new Error(
          "Use the isolated loopback probu_plan12_test database.",
        );
      database = createDatabase(url, {});
      auth = createHumanAuth(database.db, {
        origin,
        secret: "probu-plan12-disposable-project-test-secret",
        mail: async (message) => {
          mailbox.push(message);
        },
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

    async function human(name: string) {
      const email = randomUUID() + "@example.test";
      await api
        .post("/api/auth/sign-up/email")
        .set("Origin", origin)
        .send({ name, email, password })
        .expect(200);
      await expect
        .poll(() => mailbox.find((entry) => entry.to === email)?.url)
        .toBeTruthy();
      const link = new URL(mailbox.find((entry) => entry.to === email)!.url);
      await api.get(link.pathname + link.search).expect(302);
      const signed = await api
        .post("/api/auth/sign-in/email")
        .set("Origin", origin)
        .send({ email, password, rememberMe: true })
        .expect(200);
      const cookies: unknown = signed.headers["set-cookie"];
      if (!Array.isArray(cookies) || typeof cookies[0] !== "string")
        throw new Error("Sign-in did not return a session cookie.");
      const cookie = cookies[0].split(";")[0]!;
      const [account] = await database.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, email));
      return { cookie, id: account!.id };
    }

    const create = (cookie: string, creationKey = randomUUID()) =>
      api
        .post("/api/projects")
        .set({ Cookie: cookie, Origin: origin })
        .send({ ...details, creationKey });
    const issue = (cookie: string, id: string) =>
      api
        .post(`/api/projects/${id}/invitations`)
        .set({ Cookie: cookie, Origin: origin });
    const accept = (cookie: string, code: string) =>
      api
        .post("/api/project-invitations/accept")
        .set({ Cookie: cookie, Origin: origin })
        .send({ code });
    const leave = (cookie: string, id: string) =>
      api
        .delete(`/api/projects/${id}/members/me`)
        .set({ Cookie: cookie, Origin: origin });

    it("creates once, remembers the selected project and scopes every project endpoint to members", async () => {
      const [a, b] = await Promise.all([human("Ada"), human("Ben")]);
      await api.get("/api/projects").expect(401);
      await api
        .get("/api/projects")
        .set("Cookie", b.cookie)
        .expect(200, { projects: [], lastProjectId: null });
      const key = randomUUID();
      const first = await Promise.all([
        create(a.cookie, key).expect(201),
        create(a.cookie, key).expect(201),
      ]);
      const id = first[0]!.body.id as string;
      expect(first[1]!.body).toEqual(first[0]!.body);
      const second = await create(a.cookie).expect(201);
      await api
        .put(`/api/projects/${id}/last-accessed`)
        .set({ Cookie: a.cookie, Origin: origin })
        .expect(200);
      const listed = await api
        .get("/api/projects")
        .set("Cookie", a.cookie)
        .expect(200);
      expect(listed.body.lastProjectId).toBe(id);
      expect(listed.body.projects).toHaveLength(2);
      expect(second.body.id).not.toBe(id);

      for (const target of [id, randomUUID(), "invalid"]) {
        const path = `/api/projects/${target}`;
        await Promise.all([
          api.get(path).set("Cookie", b.cookie).expect(404, missing),
          api
            .get(path + "/members")
            .set("Cookie", b.cookie)
            .expect(404, missing),
          api
            .get(path + "/invitations")
            .set("Cookie", b.cookie)
            .expect(404, missing),
          api
            .patch(path)
            .set({ Cookie: b.cookie, Origin: origin })
            .send({ ...details, version: 1 })
            .expect(404, missing),
          api
            .put(path + "/last-accessed")
            .set({ Cookie: b.cookie, Origin: origin })
            .expect(404, missing),
          issue(b.cookie, target).expect(404, missing),
          api
            .delete(path + "/invitations/" + randomUUID())
            .set({ Cookie: b.cookie, Origin: origin })
            .expect(404, missing),
          leave(b.cookie, target).expect(404, missing),
        ]);
      }
      await api
        .post("/api/projects")
        .set({ Cookie: a.cookie, Origin: "https://unrelated.example" })
        .send({ ...details, creationKey: randomUUID() })
        .expect(403);
      await api
        .post("/api/projects")
        .set({ Cookie: a.cookie, Origin: origin })
        .send({ ...details, name: "" })
        .expect(400);
      await api
        .post("/api/auth/sign-out")
        .set({ Cookie: a.cookie, Origin: origin })
        .send({})
        .expect(200);
      await api.get(`/api/projects/${id}`).set("Cookie", a.cookie).expect(401);
    });

    it("reuses a link for separate humans, deduplicates joins and preserves equal authority", async () => {
      const [a, b, c] = await Promise.all([
        human("Ada"),
        human("Ben"),
        human("Chen"),
      ]);
      const {
        body: { id },
      } = await create(a.cookie).expect(201);
      const {
        body: { code, expiresAt },
      } = await issue(a.cookie, id).expect(201);
      const path = `/api/projects/${id}`;
      expect(
        Math.abs(new Date(expiresAt).getTime() - Date.now() - 604800000),
      ).toBeLessThan(5000);
      await api
        .post("/api/project-invitations/accept")
        .set("Origin", origin)
        .send({ code })
        .expect(401);
      const [invitation] = await database.db
        .select()
        .from(projectInvitations)
        .where(eq(projectInvitations.projectId, id));
      expect(invitation!.digest).toBe(
        createHash("sha256").update(code).digest("hex"),
      );
      const list = await api
        .get(path + "/invitations")
        .set("Cookie", a.cookie)
        .expect(200);
      expect(list.body[0]).toMatchObject({
        status: "active",
        createdBy: "Ada",
      });
      expect(JSON.stringify(list.body)).not.toContain(code);
      expect(JSON.stringify(list.body)).not.toContain(invitation!.digest);

      await Promise.all([
        accept(b.cookie, code).expect(200),
        accept(b.cookie, code).expect(200),
        accept(c.cookie, code).expect(200),
      ]);
      const roster = await api
        .get(path + "/members")
        .set("Cookie", b.cookie)
        .expect(200);
      expect(
        roster.body.map((member: { name: string }) => member.name).sort(),
      ).toEqual(["Ada", "Ben", "Chen"]);
      expect(roster.body.every((member: object) => !("email" in member))).toBe(
        true,
      );
      const joins = await database.db
        .select({ actorId: projectLifecycleEvents.actorId })
        .from(projectLifecycleEvents)
        .where(
          and(
            eq(projectLifecycleEvents.projectId, id),
            eq(projectLifecycleEvents.type, "joined"),
          ),
        );
      expect(joins.map(({ actorId }) => actorId).sort()).toEqual(
        [b.id, c.id].sort(),
      );
      await api
        .patch(path)
        .set({ Cookie: b.cookie, Origin: origin })
        .send({ ...details, name: "Shared edits", version: 1 })
        .expect(200);
      await api
        .patch(path)
        .set({ Cookie: a.cookie, Origin: origin })
        .send({ ...details, version: 1 })
        .expect(409, { code: "PROJECT_VERSION_CONFLICT" });
      await issue(c.cookie, id).expect(201);
      const otherProject = await create(b.cookie).expect(201);
      await api
        .delete(
          `/api/projects/${otherProject.body.id}/invitations/${invitation!.id}`,
        )
        .set({ Cookie: b.cookie, Origin: origin })
        .expect(404, missing);
      await api
        .delete(path + "/invitations/" + invitation!.id)
        .set({ Cookie: b.cookie, Origin: origin })
        .expect(204);
      await accept(c.cookie, code).expect(404, unavailable);
      await api.get(path).set("Cookie", c.cookie).expect(200);
    });

    it("expires invitations, preserves one member during concurrent leaves and requires a fresh invitation to rejoin", async () => {
      const [a, b] = await Promise.all([human("Ada"), human("Ben")]);
      const {
        body: { id },
      } = await create(a.cookie).expect(201);
      const {
        body: { code: expired },
      } = await issue(a.cookie, id).expect(201);
      await database.db
        .update(projectInvitations)
        .set({
          createdAt: sql`clock_timestamp() - interval '8 days'`,
          expiresAt: sql`clock_timestamp() - interval '1 day'`,
        })
        .where(eq(projectInvitations.projectId, id));
      await accept(b.cookie, expired).expect(404, unavailable);
      await accept(b.cookie, "Q".repeat(43)).expect(404, unavailable);
      const {
        body: { code },
      } = await issue(a.cookie, id).expect(201);
      await accept(b.cookie, code).expect(200);
      await leave(b.cookie, id).expect(204);
      await accept(b.cookie, code).expect(404, unavailable);
      await api
        .get("/api/projects")
        .set("Cookie", b.cookie)
        .expect(200, { projects: [], lastProjectId: null });
      await leave(a.cookie, id).expect(409, { code: "FINAL_PROJECT_MEMBER" });
      const fresh = await issue(a.cookie, id).expect(201);
      await accept(b.cookie, fresh.body.code).expect(200);
      const outcomes = await Promise.all([
        leave(a.cookie, id),
        leave(b.cookie, id),
      ]);
      expect(outcomes.map(({ status }) => status).sort()).toEqual([204, 409]);
      const [remaining] = await database.db
        .select({ total: count() })
        .from(projectMemberships)
        .where(eq(projectMemberships.projectId, id));
      expect(remaining!.total).toBe(1);
      const departed = outcomes[0]!.status === 204 ? a : b;
      await api
        .get(`/api/projects/${id}`)
        .set("Cookie", departed.cookie)
        .expect(404, missing);
    });

    it("serializes revocation with join and rate-limits redemption", async () => {
      const [a, b] = await Promise.all([human("Ada"), human("Ben")]);
      const {
        body: { id },
      } = await create(a.cookie).expect(201);
      const {
        body: { code },
      } = await issue(a.cookie, id).expect(201);
      const [invitation] = await database.db
        .select()
        .from(projectInvitations)
        .where(eq(projectInvitations.projectId, id));
      const [joined, revoked] = await Promise.all([
        accept(b.cookie, code),
        api
          .delete(`/api/projects/${id}/invitations/${invitation!.id}`)
          .set({ Cookie: a.cookie, Origin: origin }),
      ]);
      expect(revoked.status).toBe(204);
      expect([200, 404]).toContain(joined.status);
      await api
        .get(`/api/projects/${id}`)
        .set("Cookie", b.cookie)
        .expect(joined.status);
      const [joins] = await database.db
        .select({ total: count() })
        .from(projectLifecycleEvents)
        .where(
          and(
            eq(projectLifecycleEvents.invitationId, invitation!.id),
            eq(projectLifecycleEvents.type, "joined"),
          ),
        );
      expect(joins!.total).toBe(joined.status === 200 ? 1 : 0);
      for (let attempt = 0; attempt < 29; attempt += 1)
        await accept(b.cookie, code).expect(404, unavailable);
      await accept(b.cookie, code).expect(429, { code: "RATE_LIMITED" });
    });

    it("rolls back project creation when its lifecycle record cannot be written", async () => {
      const a = await human("Ada");
      await database.db.execute(
        sql`alter table project_lifecycle_events add constraint test_reject_new_events check (false) not valid`,
      );
      const key = randomUUID();
      try {
        await create(a.cookie, key).expect(503);
        await api
          .get("/api/projects")
          .set("Cookie", a.cookie)
          .expect(200, { projects: [], lastProjectId: null });
        const [row] = await database.db
          .select()
          .from(projects)
          .where(eq(projects.creationKey, key));
        expect(row).toBeUndefined();
      } finally {
        await database.db.execute(
          sql`alter table project_lifecycle_events drop constraint test_reject_new_events`,
        );
      }
      await create(a.cookie, key).expect(201);
    });
  },
);
