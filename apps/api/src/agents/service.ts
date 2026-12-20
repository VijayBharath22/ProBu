import { randomUUID } from "node:crypto";
import type {
  changeAgentSchema,
  ProjectInvalidation,
  registerAgentSchema,
} from "@probu/contracts";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm";
import type { z } from "zod";
import {
  agentCredentials,
  agentEvents,
  agents,
  tasks,
  user,
} from "../db/schema/index.js";
import {
  hasMembership,
  lockProject,
  ProjectError,
  type HumanActor,
} from "../projects/service.js";
import { clearAgentClaims } from "../tasks/claim-state.js";
import type { Database, Transaction } from "../tasks/provision.js";
import { newAgentCredential } from "./credentials.js";
import { lockAgentMembership } from "./guard.js";

const missing = () => new ProjectError(404, "AGENT_NOT_FOUND");
const forbidden = () => new ProjectError(403, "AGENT_REGISTRAR_REQUIRED");
const clock = sql<Date>`clock_timestamp()`;

function record(
  tx: Transaction,
  actor: HumanActor,
  agent: typeof agents.$inferSelect,
  action: typeof agentEvents.$inferInsert.action,
) {
  return tx.insert(agentEvents).values({
    actorId: actor.id,
    projectId: agent.projectId,
    agentId: agent.id,
    action,
  });
}

function credentialScope(agent: typeof agents.$inferSelect) {
  return and(
    eq(agentCredentials.projectId, agent.projectId),
    eq(agentCredentials.agentId, agent.id),
  );
}

async function revokeCredentials(
  tx: Transaction,
  actor: HumanActor,
  agent: typeof agents.$inferSelect,
  reason: string,
  publicId?: string,
) {
  const changed = await tx
    .update(agentCredentials)
    .set({ revokedAt: clock, revokedBy: actor.id, revokeReason: reason })
    .where(
      and(
        credentialScope(agent),
        isNull(agentCredentials.revokedAt),
        publicId === undefined
          ? undefined
          : eq(agentCredentials.publicId, publicId),
      ),
    )
    .returning({ id: agentCredentials.id });
  if (changed.length) await record(tx, actor, agent, "credentials_revoked");
  return changed.length;
}

async function releaseClaims(
  tx: Transaction,
  actor: HumanActor,
  projectId: string,
  affected: (typeof agents.$inferSelect)[],
) {
  if (!affected.length) return false;
  const cleared = await clearAgentClaims(
    tx,
    projectId,
    affected.map(({ id }) => id),
    actor.id,
  );
  for (const agent of affected)
    if (cleared.has(agent.id)) await record(tx, actor, agent, "claims_cleared");
  return Boolean(cleared.size);
}

export async function revokeDepartingAgents(
  tx: Transaction,
  actor: HumanActor,
  projectId: string,
) {
  // The caller already holds the project lock. Clear all credentials before
  // taking any task locks, and retain revoked agent and audit rows.
  const [member] = await lockAgentMembership(tx, projectId, actor.id, true);
  if (!member) throw missing();
  const affected = await tx
    .select()
    .from(agents)
    .where(
      and(
        eq(agents.projectId, projectId),
        eq(agents.registrarMembershipUserId, actor.id),
      ),
    )
    .orderBy(asc(agents.id))
    .for("no key update");
  for (const agent of affected) {
    await revokeCredentials(tx, actor, agent, "owner_left");
    await tx
      .update(agents)
      .set({
        status: "revoked",
        registrarMembershipUserId: null,
        revokedBy: agent.revokedBy ?? actor.id,
        revokedAt: agent.revokedAt ?? clock,
        version: sql`${agents.version} + 1`,
      })
      .where(eq(agents.id, agent.id));
    await record(tx, actor, agent, "owner_left");
  }
  const claimsCleared = await releaseClaims(tx, actor, projectId, affected);
  return { changed: Boolean(affected.length), claimsCleared };
}

async function issue(
  tx: Transaction,
  actor: HumanActor,
  agent: typeof agents.$inferSelect,
  days: 30 | 90 | 365,
) {
  const credential = newAgentCredential();
  const [saved] = await tx
    .insert(agentCredentials)
    .values({
      publicId: credential.publicId,
      secretHash: credential.secretHash,
      agentId: agent.id,
      projectId: agent.projectId,
      createdBy: actor.id,
      expiresAt: sql`clock_timestamp() + ${days} * interval '1 day'`,
    })
    .returning({ expiresAt: agentCredentials.expiresAt });
  return {
    publicId: credential.publicId,
    token: credential.token,
    expiresAt: saved!.expiresAt.toISOString(),
  };
}

export function agentService(
  db: Database,
  publish?: (event: ProjectInvalidation) => void,
) {
  function manage<T>(
    actor: HumanActor,
    projectId: string,
    work: (tx: Transaction) => Promise<T>,
  ) {
    return db.transaction(async (tx) => {
      if (
        actor.kind !== "human" ||
        !(await hasMembership(tx, actor, projectId)) ||
        !(await lockProject(tx, projectId)) ||
        !(await hasMembership(tx, actor, projectId))
      )
        throw missing();
      return work(tx);
    });
  }

  return {
    list(actor: HumanActor, projectId: string) {
      return db.transaction(
        async (tx) => {
          if (
            actor.kind !== "human" ||
            !(await hasMembership(tx, actor, projectId))
          )
            throw missing();
          const rows = await tx
            .select({
              id: agents.id,
              name: agents.name,
              client: agents.client,
              preset: agents.preset,
              status: agents.status,
              version: agents.version,
              registeredBy: agents.registeredBy,
              registrarName: user.name,
              activeClaims: sql<number>`(select count(*)::int from ${tasks}
            where ${tasks.projectId} = ${agents.projectId} and ${tasks.claimedBy} = ${agents.id}
            and ${tasks.claimExpiresAt} > clock_timestamp() and ${tasks.deletedAt} is null)`,
            })
            .from(agents)
            .innerJoin(user, eq(user.id, agents.registeredBy))
            .where(eq(agents.projectId, projectId))
            .orderBy(asc(agents.name), asc(agents.id));
          const credentials = rows.length
            ? await tx
                .select({
                  agentId: agentCredentials.agentId,
                  publicId: agentCredentials.publicId,
                  expiresAt: agentCredentials.expiresAt,
                  revokedAt: agentCredentials.revokedAt,
                  lastUsedAt: agentCredentials.lastUsedAt,
                  lastClientName: agentCredentials.lastClientName,
                })
                .from(agentCredentials)
                .where(
                  and(
                    eq(agentCredentials.projectId, projectId),
                    inArray(
                      agentCredentials.agentId,
                      rows.map(({ id }) => id),
                    ),
                  ),
                )
                .orderBy(
                  desc(agentCredentials.createdAt),
                  desc(agentCredentials.id),
                )
            : [];
          return rows.map((row) => ({
            ...row,
            isRegistrar: row.registeredBy === actor.id,
            credentials: credentials
              .filter(({ agentId }) => agentId === row.id)
              .map((credential) => ({
                publicId: credential.publicId,
                expiresAt: credential.expiresAt.toISOString(),
                revokedAt: credential.revokedAt?.toISOString() ?? null,
                lastUsedAt: credential.lastUsedAt?.toISOString() ?? null,
                lastClientName: credential.lastClientName,
              })),
          }));
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },

    async register(
      actor: HumanActor,
      projectId: string,
      input: z.infer<typeof registerAgentSchema>,
    ) {
      const result = await manage(actor, projectId, async (tx) => {
        await lockAgentMembership(tx, projectId, actor.id);
        const id = randomUUID();
        await tx.insert(user).values({
          id,
          name: input.name,
          email: id + "@agents.probu.invalid",
          principalKind: "agent",
        });
        const [agent] = await tx
          .insert(agents)
          .values({
            id,
            projectId,
            registeredBy: actor.id,
            registrarMembershipUserId: actor.id,
            name: input.name,
            client: input.client,
            preset: input.preset,
          })
          .onConflictDoNothing()
          .returning();
        if (!agent) throw new ProjectError(409, "AGENT_NAME_EXISTS");
        await record(tx, actor, agent, "created");
        const credential = await issue(tx, actor, agent, input.expiresInDays);
        await record(tx, actor, agent, "credential_issued");
        return { id, credential };
      });
      publish?.({ projectId, domain: "agents" });
      return result;
    },

    async change(
      actor: HumanActor,
      projectId: string,
      agentId: string,
      input: z.infer<typeof changeAgentSchema>,
    ) {
      const result = await manage(actor, projectId, async (tx) => {
        const scope = and(
          eq(agents.projectId, projectId),
          eq(agents.id, agentId),
        );
        const [found] = await tx
          .select({ registrar: agents.registrarMembershipUserId })
          .from(agents)
          .where(scope);
        if (!found?.registrar) throw missing();
        await lockAgentMembership(tx, projectId, found.registrar);
        const [agent] = await tx
          .select()
          .from(agents)
          .where(scope)
          .for("no key update");
        if (!agent) throw missing();
        const registrar = actor.id === agent.registrarMembershipUserId;
        const { action } = input;
        if (
          !registrar &&
          (action === "rename" ||
            action === "enable" ||
            action === "rotate" ||
            (action === "preset" && input.preset === "contributor"))
        )
          throw forbidden();
        if (agent.status === "revoked")
          throw new ProjectError(409, "AGENT_REVOKED");

        const update = (values: {
          [Key in keyof typeof agents.$inferInsert]?:
            (typeof agents.$inferInsert)[Key] | SQL;
        }) =>
          tx
            .update(agents)
            .set({ ...values, version: sql`${agents.version} + 1` })
            .where(scope);
        let credential: Awaited<ReturnType<typeof issue>> | undefined;
        let claimsCleared = false;
        switch (action) {
          case "rename": {
            const [duplicate] = await tx
              .select({ id: agents.id })
              .from(agents)
              .where(
                and(
                  eq(agents.projectId, projectId),
                  sql`lower(${agents.name}) = lower(${input.name})`,
                ),
              );
            if (duplicate && duplicate.id !== agentId)
              throw new ProjectError(409, "AGENT_NAME_EXISTS");
            await update({ name: input.name });
            await tx
              .update(user)
              .set({ name: input.name })
              .where(eq(user.id, agentId));
            await record(tx, actor, agent, "renamed");
            break;
          }
          case "preset":
            await update({ preset: input.preset });
            if (input.preset === "reader")
              claimsCleared = await releaseClaims(tx, actor, projectId, [
                agent,
              ]);
            await record(tx, actor, agent, "preset_changed");
            break;
          case "disable":
            await update({
              status: "disabled",
              disabledAt: clock,
              disabledBy: actor.id,
            });
            claimsCleared = await releaseClaims(tx, actor, projectId, [agent]);
            await record(tx, actor, agent, "disabled");
            break;
          case "enable":
            await update({
              status: "active",
              disabledAt: null,
              disabledBy: null,
            });
            await record(tx, actor, agent, "enabled");
            break;
          case "rotate":
            if (input.grace)
              await tx
                .update(agentCredentials)
                .set({
                  expiresAt: sql`least(${agentCredentials.expiresAt}, clock_timestamp() + interval '1 hour')`,
                })
                .where(
                  and(
                    credentialScope(agent),
                    isNull(agentCredentials.revokedAt),
                    gt(agentCredentials.expiresAt, clock),
                  ),
                );
            else await revokeCredentials(tx, actor, agent, "rotated");
            credential = await issue(tx, actor, agent, input.expiresInDays);
            await record(tx, actor, agent, "credential_rotated");
            break;
          case "revoke-credential":
            await revokeCredentials(
              tx,
              actor,
              agent,
              "revoked",
              input.publicId,
            );
            break;
          case "revoke-credentials":
            await revokeCredentials(tx, actor, agent, "revoked");
            claimsCleared = await releaseClaims(tx, actor, projectId, [agent]);
            break;
          case "revoke":
            await revokeCredentials(tx, actor, agent, "agent_revoked");
            await update({
              status: "revoked",
              revokedAt: clock,
              revokedBy: actor.id,
            });
            claimsCleared = await releaseClaims(tx, actor, projectId, [agent]);
            await record(tx, actor, agent, "revoked");
            break;
        }
        return { credential, claimsCleared };
      });
      publish?.({ projectId, domain: "agents" });
      if (result.claimsCleared) publish?.({ projectId, domain: "tasks" });
      return result.credential
        ? { credential: result.credential }
        : { ok: true as const };
    },
  };
}
