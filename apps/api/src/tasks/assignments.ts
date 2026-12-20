import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { tasks, taskActivity, taskAssignees } from "../db/schema/index.js";
import type { HumanActor } from "../projects/service.js";
import type { Transaction } from "./provision.js";

export async function clearDepartingAssignments(
  tx: Transaction,
  projectId: string,
  actor: HumanActor,
) {
  const assignments = await tx
    .select({ taskId: taskAssignees.taskId })
    .from(taskAssignees)
    .where(
      and(
        eq(taskAssignees.projectId, projectId),
        eq(taskAssignees.userId, actor.id),
      ),
    )
    .orderBy(asc(taskAssignees.taskId));
  for (const { taskId } of assignments) {
    const [changed] = await tx
      .update(tasks)
      .set({
        version: sql`${tasks.version} + 1`,
        updatedAt: sql`clock_timestamp()`,
        updatedBy: actor.id,
      })
      .where(
        and(
          eq(tasks.projectId, projectId),
          eq(tasks.id, taskId),
          isNull(tasks.deletedAt),
        ),
      )
      .returning({ id: tasks.id });
    if (changed)
      await tx.insert(taskActivity).values({
        projectId,
        taskId,
        actorId: actor.id,
        action: "unassigned",
        details: { previousAssignee: actor.id, assignee: null },
      });
  }
}
