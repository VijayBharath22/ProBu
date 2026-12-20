import { ProjectError } from "../http/project-error.js";
export { ProjectError } from "../http/project-error.js";
import { createHash, randomBytes } from "node:crypto";
import type {
  createProjectSchema,
  updateProjectSchema,
} from "@probu/contracts";
import { and, asc, count, desc, eq, exists, sql } from "drizzle-orm";
import type { z } from "zod";
import type { createDatabase } from "../db/client.js";
import type { ProjectInvalidation } from "@probu/contracts";
import { clearDepartingAssignments } from "../tasks/assignments.js";
import { provisionTaskBoard } from "../tasks/provision.js";
import { revokeDepartingAgents } from "../agents/service.js";
import { provisionChat } from "../chat/provision.js";
import {
  humanProjectPreferences as preferences,
  projectInvitations as invitations,
  projectLifecycleEvents as events,
  projectMemberships as memberships,
  projects,
  vaultEnvironments,
  user,
} from "../db/schema/index.js";

type Database = ReturnType<typeof createDatabase>["db"];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type HumanActor = { kind: "human"; id: string };

const notFound = () => new ProjectError(404, "PROJECT_NOT_FOUND");
const unavailableInvitation = () =>
  new ProjectError(404, "INVITATION_UNAVAILABLE");
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const selection = {
  id: projects.id,
  name: projects.name,
  description: projects.description,
  icon: projects.icon,
  color: projects.color,
  version: projects.version,
};
const membership = (actor: HumanActor, projectId: string) =>
  and(eq(memberships.projectId, projectId), eq(memberships.userId, actor.id));

export async function lockProject(tx: Transaction, projectId: string) {
  const [project] = await tx
    .select(selection)
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("no key update");
  return project;
}

export async function hasMembership(
  tx: Transaction,
  actor: HumanActor,
  projectId: string,
) {
  const [member] = await tx
    .select({ id: memberships.userId })
    .from(memberships)
    .where(membership(actor, projectId));
  return Boolean(member);
}

async function remember(tx: Transaction, actor: HumanActor, projectId: string) {
  await tx
    .insert(preferences)
    .values({ userId: actor.id, projectId })
    .onConflictDoUpdate({ target: preferences.userId, set: { projectId } });
}

async function record(
  tx: Transaction,
  actor: HumanActor,
  projectId: string,
  type: typeof events.$inferInsert.type,
  invitationId?: string,
) {
  await tx
    .insert(events)
    .values({ projectId, actorId: actor.id, type, invitationId });
}

async function clock(tx: Transaction) {
  const result = await tx.execute<{ now: string | Date }>(
    sql`select clock_timestamp() as now`,
  );
  return new Date(result.rows[0]!.now);
}

export function projectService(
  db: Database,
  publish?: (event: ProjectInvalidation) => void,
) {
  // All mutations on an existing project take its lock before checking access.
  function mutate<T>(
    actor: HumanActor,
    id: string,
    work: (
      tx: Transaction,
      project: Pick<typeof projects.$inferSelect, keyof typeof selection>,
    ) => Promise<T>,
  ) {
    return db.transaction(async (tx) => {
      if (!(await hasMembership(tx, actor, id))) throw notFound();
      const project = await lockProject(tx, id);
      if (!project || !(await hasMembership(tx, actor, id))) throw notFound();
      return work(tx, project);
    });
  }

  return {
    async list(actor: HumanActor) {
      const rows = await db
        .select({ project: selection, lastProjectId: preferences.projectId })
        .from(memberships)
        .innerJoin(projects, eq(projects.id, memberships.projectId))
        .leftJoin(preferences, eq(preferences.userId, memberships.userId))
        .where(eq(memberships.userId, actor.id))
        .orderBy(asc(memberships.joinedAt), asc(projects.id));
      return {
        projects: rows.map((row) => row.project),
        lastProjectId: rows[0]?.lastProjectId ?? null,
      };
    },

    async get(actor: HumanActor, id: string) {
      const [project] = await db
        .select(selection)
        .from(projects)
        .innerJoin(memberships, eq(projects.id, memberships.projectId))
        .where(membership(actor, id));
      if (!project) throw notFound();
      return project;
    },

    create(
      actor: HumanActor,
      { creationKey, ...details }: z.infer<typeof createProjectSchema>,
    ) {
      const creationFingerprint = digest(JSON.stringify(details));
      return db.transaction(async (tx) => {
        const [created] = await tx
          .insert(projects)
          .values({
            ...details,
            creationKey,
            creationFingerprint,
            createdBy: actor.id,
            updatedBy: actor.id,
          })
          .onConflictDoNothing({
            target: [projects.createdBy, projects.creationKey],
          })
          .returning(selection);
        if (!created) {
          const [existing] = await tx
            .select({
              project: selection,
              fingerprint: projects.creationFingerprint,
            })
            .from(projects)
            .innerJoin(
              memberships,
              and(
                eq(projects.id, memberships.projectId),
                eq(memberships.userId, actor.id),
              ),
            )
            .where(
              and(
                eq(projects.createdBy, actor.id),
                eq(projects.creationKey, creationKey),
              ),
            );
          if (existing?.fingerprint !== creationFingerprint)
            throw new ProjectError(409, "CREATION_KEY_CONFLICT");
          return existing.project;
        }
        await tx
          .insert(memberships)
          .values({ projectId: created.id, userId: actor.id });
        await provisionTaskBoard(tx, created.id);
        await provisionChat(tx, created.id);
        await tx.insert(vaultEnvironments).values({
          projectId: created.id,
          name: "Development",
          createdBy: actor.id,
        });
        await remember(tx, actor, created.id);
        await record(tx, actor, created.id, "created");
        return created;
      });
    },

    update(
      actor: HumanActor,
      id: string,
      { version, ...details }: z.infer<typeof updateProjectSchema>,
    ) {
      return mutate(actor, id, async (tx, current) => {
        if (current.version !== version)
          throw new ProjectError(409, "PROJECT_VERSION_CONFLICT");
        const [updated] = await tx
          .update(projects)
          .set({
            ...details,
            version: version + 1,
            updatedBy: actor.id,
            updatedAt: sql`clock_timestamp()`,
          })
          .where(eq(projects.id, id))
          .returning(selection);
        await record(tx, actor, id, "updated");
        return updated!;
      });
    },

    remember(actor: HumanActor, id: string) {
      return mutate(actor, id, async (tx, project) => {
        await remember(tx, actor, id);
        return project;
      });
    },

    async members(actor: HumanActor, id: string) {
      const authorized = db
        .select({ id: memberships.userId })
        .from(memberships)
        .where(membership(actor, id));
      const rows = await db
        .select({
          id: user.id,
          name: user.name,
          image: user.image,
          joinedAt: memberships.joinedAt,
        })
        .from(memberships)
        .innerJoin(user, eq(user.id, memberships.userId))
        .where(and(eq(memberships.projectId, id), exists(authorized)))
        .orderBy(asc(memberships.joinedAt), asc(user.id));
      if (!rows.length) throw notFound();
      return rows.map((member) => ({
        ...member,
        image: member.image?.startsWith("https://") ? member.image : null,
        joinedAt: member.joinedAt.toISOString(),
      }));
    },

    async leave(actor: HumanActor, id: string) {
      const agentChanges = await mutate(actor, id, async (tx) => {
        const [remaining] = await tx
          .select({ total: count() })
          .from(memberships)
          .where(eq(memberships.projectId, id));
        if (remaining!.total === 1)
          throw new ProjectError(409, "FINAL_PROJECT_MEMBER");
        const agentChanges = await revokeDepartingAgents(tx, actor, id);
        await clearDepartingAssignments(tx, id, actor);
        await tx.delete(memberships).where(membership(actor, id));
        await record(tx, actor, id, "left");
        return agentChanges;
      });
      if (agentChanges.changed) publish?.({ projectId: id, domain: "agents" });
      if (agentChanges.claimsCleared)
        publish?.({ projectId: id, domain: "tasks" });
      publish?.({ projectId: id, domain: "members" });
    },

    async invitations(actor: HumanActor, id: string) {
      const rows = await db
        .select({
          id: invitations.id,
          name: user.name,
          createdAt: invitations.createdAt,
          expiresAt: invitations.expiresAt,
          revokedAt: invitations.revokedAt,
          status: sql<string>`case when ${invitations.revokedAt} is not null then 'revoked'
          when ${invitations.expiresAt} <= statement_timestamp() then 'expired' else 'active' end`,
        })
        .from(memberships)
        .leftJoin(invitations, eq(invitations.projectId, memberships.projectId))
        .leftJoin(user, eq(user.id, invitations.createdBy))
        .where(membership(actor, id))
        .orderBy(desc(invitations.createdAt), desc(invitations.id));
      if (!rows.length) throw notFound();
      return rows.flatMap((row) =>
        row.id
          ? [
              {
                id: row.id,
                createdBy: row.name!,
                status: row.status,
                createdAt: row.createdAt!.toISOString(),
                expiresAt: row.expiresAt!.toISOString(),
                revokedAt: row.revokedAt?.toISOString() ?? null,
              },
            ]
          : [],
      );
    },

    issue(actor: HumanActor, id: string) {
      return mutate(actor, id, async (tx) => {
        const code = randomBytes(32).toString("base64url");
        const createdAt = await clock(tx);
        const expiresAt = new Date(
          createdAt.getTime() + 7 * 24 * 60 * 60 * 1000,
        );
        const [invitation] = await tx
          .insert(invitations)
          .values({
            projectId: id,
            digest: digest(code),
            createdBy: actor.id,
            createdAt,
            expiresAt,
          })
          .returning({ id: invitations.id });
        await record(tx, actor, id, "invitation_created", invitation!.id);
        return { code, expiresAt: expiresAt.toISOString() };
      });
    },

    revoke(actor: HumanActor, id: string, invitationId: string) {
      return mutate(actor, id, async (tx) => {
        const scope = and(
          eq(invitations.id, invitationId),
          eq(invitations.projectId, id),
        );
        const [found] = await tx
          .select({ revokedAt: invitations.revokedAt })
          .from(invitations)
          .where(scope);
        if (!found) throw notFound();
        if (found.revokedAt) return;
        await tx
          .update(invitations)
          .set({ revokedBy: actor.id, revokedAt: sql`clock_timestamp()` })
          .where(scope);
        await record(tx, actor, id, "invitation_revoked", invitationId);
      });
    },

    async accept(actor: HumanActor, code: string) {
      const hash = digest(code);
      const result = await db.transaction(async (tx) => {
        const [match] = await tx
          .select({ projectId: invitations.projectId })
          .from(invitations)
          .where(eq(invitations.digest, hash));
        if (!match) throw unavailableInvitation();
        const { projectId } = match;
        const project = await lockProject(tx, projectId);
        const [active] = await tx
          .select({ id: invitations.id })
          .from(invitations)
          .where(
            and(
              eq(invitations.digest, hash),
              sql`${invitations.revokedAt} is null and ${invitations.expiresAt} > clock_timestamp()`,
            ),
          );
        if (!project || !active) throw unavailableInvitation();
        const joined = !(await hasMembership(tx, actor, projectId));
        if (joined) {
          const [previousJoin] = await tx
            .select({ id: events.id })
            .from(events)
            .where(
              and(
                eq(events.projectId, projectId),
                eq(events.actorId, actor.id),
                eq(events.invitationId, active.id),
                eq(events.type, "joined"),
              ),
            )
            .limit(1);
          if (previousJoin) throw unavailableInvitation();
          await tx
            .insert(memberships)
            .values({ projectId, userId: actor.id, invitationId: active.id });
          await record(tx, actor, projectId, "joined", active.id);
        }
        await remember(tx, actor, projectId);
        return { project, joined };
      });
      if (result.joined)
        publish?.({ projectId: result.project.id, domain: "members" });
      return result.project;
    },
  };
}
