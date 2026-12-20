import { and, asc, eq, inArray } from "drizzle-orm";
import { taskActivity, tasks } from "../db/schema/index.js";
import type { Transaction } from "./provision.js";

export const emptyClaim = {
  claimedBy: null,
  claimedAt: null,
  claimExpiresAt: null,
  claimNote: null,
} as const;

export async function clearAgentClaims(
  tx: Transaction,
  projectId: string,
  agentIds: string[],
  actorId: string,
) {
  const affected = await tx
    .select({ id: tasks.id, agentId: tasks.claimedBy })
    .from(tasks)
    .where(
      and(eq(tasks.projectId, projectId), inArray(tasks.claimedBy, agentIds)),
    )
    .orderBy(asc(tasks.id))
    .for("no key update");
  if (affected.length) {
    await tx
      .update(tasks)
      .set(emptyClaim)
      .where(
        and(
          eq(tasks.projectId, projectId),
          inArray(
            tasks.id,
            affected.map(({ id }) => id),
          ),
        ),
      );
    await tx.insert(taskActivity).values(
      affected.map(({ id }) => ({
        projectId,
        taskId: id,
        actorId,
        action: "released",
      })),
    );
  }
  return new Set(affected.map(({ agentId }) => agentId));
}
