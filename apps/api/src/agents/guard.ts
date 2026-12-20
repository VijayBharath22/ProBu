import { and, eq, gt, isNull, sql } from "drizzle-orm";
import {
  agentCredentials,
  agents,
  projectMemberships,
} from "../db/schema/index.js";
import type { Database, Transaction } from "../tasks/provision.js";
import { matchesAgentCredential, parseAgentCredential } from "./credentials.js";

export type AgentActor = {
  kind: "agent";
  id: string;
  projectId: string;
  credentialId: string;
  registrarId: string;
  preset: typeof agents.$inferSelect.preset;
};

export class AgentAccessError extends Error {
  constructor(readonly code: "AGENT_UNAUTHORIZED" | "CONTRIBUTOR_REQUIRED") {
    super(code);
  }
}

const clock = sql<Date>`clock_timestamp()`;
const membership = (projectId: string, registrarId: string) =>
  and(
    eq(projectMemberships.projectId, projectId),
    eq(projectMemberships.userId, registrarId),
  );

export function lockAgentMembership(
  tx: Transaction,
  projectId: string,
  registrarId: string,
  departing = false,
) {
  return tx
    .select({ id: projectMemberships.userId })
    .from(projectMemberships)
    .where(membership(projectId, registrarId))
    .for(departing ? "update" : "share");
}

export async function admitAgent(
  db: Database,
  token: string,
): Promise<AgentActor | null> {
  const parsed = parseAgentCredential(token);
  if (!parsed) return null;
  const [row] = await db
    .select({
      id: agents.id,
      projectId: agents.projectId,
      preset: agents.preset,
      registrarId: projectMemberships.userId,
      credentialId: agentCredentials.id,
      secretHash: agentCredentials.secretHash,
    })
    .from(agentCredentials)
    .innerJoin(
      agents,
      and(
        eq(agents.id, agentCredentials.agentId),
        eq(agents.projectId, agentCredentials.projectId),
      ),
    )
    .innerJoin(
      projectMemberships,
      and(
        eq(projectMemberships.projectId, agents.projectId),
        eq(projectMemberships.userId, agents.registrarMembershipUserId),
      ),
    )
    .where(
      and(
        eq(agentCredentials.publicId, parsed.publicId),
        isNull(agentCredentials.revokedAt),
        gt(agentCredentials.expiresAt, clock),
        eq(agents.status, "active"),
      ),
    );
  if (!row || !matchesAgentCredential(parsed.secretHash, row.secretHash))
    return null;
  return {
    kind: "agent",
    id: row.id,
    projectId: row.projectId,
    preset: row.preset,
    registrarId: row.registrarId,
    credentialId: row.credentialId,
  };
}

// Acquire authorization locks before operation receipts or domain rows. Claims
// take the stronger agent lock up front to serialize their per-agent cap.
export async function guardAgentWrite(
  tx: Transaction,
  actor: AgentActor,
  serializeClaims = false,
) {
  const unauthorized = () => new AgentAccessError("AGENT_UNAUTHORIZED");
  const [member] = await lockAgentMembership(
    tx,
    actor.projectId,
    actor.registrarId,
  );
  if (!member) throw unauthorized();
  const [agent] = await tx
    .select({ preset: agents.preset })
    .from(agents)
    .where(
      and(
        eq(agents.projectId, actor.projectId),
        eq(agents.id, actor.id),
        eq(agents.registrarMembershipUserId, actor.registrarId),
        eq(agents.status, "active"),
      ),
    )
    .for(serializeClaims ? "no key update" : "share");
  if (!agent) throw unauthorized();
  const {
    rows: [credential],
  } = await tx.execute<{ id: string }>(sql`
    with current_credential as materialized (
      select id, expires_at from agent_credentials
      where id = ${actor.credentialId} and project_id = ${actor.projectId}
        and agent_id = ${actor.id} and revoked_at is null
      for share
    )
    select id from current_credential where expires_at > clock_timestamp()
  `);
  if (!credential) throw unauthorized();
  if (agent.preset !== "contributor")
    throw new AgentAccessError("CONTRIBUTOR_REQUIRED");
}
