import { createHash } from "node:crypto";
import {
  taskStatusSchema,
  type TaskCard,
  agentCreateTaskSchema,
  agentUpdateTaskSchema,
  agentClaimTaskSchema,
  agentReleaseTaskSchema,
  type TaskFieldsInput,
  type ProjectInvalidation,
  type createTaskSchema,
  type editTaskSchema,
  type deleteTaskSchema,
  type moveTaskSchema,
  type commentTaskSchema,
} from "@probu/contracts";
import { and, asc, desc, eq, gt, isNull, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { alias, type PgUpdateSetSource } from "drizzle-orm/pg-core";
import {
  projects,
  projectMemberships,
  tasks,
  taskBoards,
  taskColumns,
  taskAssignees,
  taskLabels,
  taskLabelLinks,
  taskComments,
  taskActivity,
  user,
} from "../db/schema/index.js";
import {
  hasMembership,
  lockProject,
  ProjectError,
  type HumanActor,
} from "../projects/service.js";
import { guardAgentWrite, type AgentActor } from "../agents/guard.js";
import { emptyClaim } from "./claim-state.js";
import type { Database, Transaction } from "./provision.js";

const missing = () => new ProjectError(404, "TASK_NOT_FOUND");
const conflict = () => new ProjectError(409, "TASK_VERSION_CONFLICT");
const active = (projectId: string, id?: string) =>
  and(
    eq(tasks.projectId, projectId),
    isNull(tasks.deletedAt),
    id ? eq(tasks.id, id) : undefined,
  );
const increment = (column: typeof tasks.version | typeof taskBoards.revision) =>
  sql`${column} + 1`;
const now = sql<Date>`clock_timestamp()`;
const lease = sql<Date>`clock_timestamp() + interval '30 minutes'`;
type TaskActor = HumanActor | AgentActor;
type Task = typeof tasks.$inferSelect;

async function taskWriteAccess(
  tx: Transaction,
  actor: TaskActor,
  projectId: string,
  serializeProject: boolean,
) {
  if (actor.kind === "agent") {
    if (
      actor.projectId !== projectId ||
      (serializeProject && !(await lockProject(tx, projectId)))
    )
      throw missing();
    await guardAgentWrite(tx, actor);
    return;
  }
  if (
    serializeProject &&
    (!(await hasMembership(tx, actor, projectId)) ||
      !(await lockProject(tx, projectId)))
  )
    throw missing();
  const [member] = await tx
    .select({ id: projectMemberships.userId })
    .from(projectMemberships)
    .where(
      and(
        eq(projectMemberships.projectId, projectId),
        eq(projectMemberships.userId, actor.id),
      ),
    )
    .for("share");
  if (!member) throw missing();
}

async function requireVersionedUpdate(
  tx: Transaction,
  task: Task,
  changes: PgUpdateSetSource<typeof tasks>,
  fence?: SQL,
) {
  const [changed] = await tx
    .update(tasks)
    .set(changes)
    .where(
      and(
        active(task.projectId, task.id),
        eq(tasks.version, task.version),
        fence,
      ),
    )
    .returning({ id: tasks.id });
  if (!changed) {
    if (fence) throw new ProjectError(409, "STALE_CLAIM");
    throw conflict();
  }
}

async function clock(tx: Transaction) {
  const {
    rows: [time],
  } = await tx.execute<{ now: string }>(sql`select clock_timestamp() as now`);
  return new Date(time!.now);
}

function liveClaim(task: Task, time: Date) {
  return task.claimExpiresAt !== null && task.claimExpiresAt > time;
}

async function getBoard(tx: Transaction, projectId: string) {
  const [board] = await tx
    .select()
    .from(taskBoards)
    .where(
      and(eq(taskBoards.projectId, projectId), eq(taskBoards.isDefault, true)),
    );
  if (!board) throw missing();
  return board;
}

async function getColumn(
  tx: Transaction,
  boardId: string,
  key: TaskFieldsInput["status"],
) {
  const [column] = await tx
    .select()
    .from(taskColumns)
    .where(and(eq(taskColumns.boardId, boardId), eq(taskColumns.key, key)));
  if (!column) throw missing();
  return column;
}

async function currentTask(
  tx: Transaction,
  projectId: string,
  id: string,
  version?: number,
) {
  const [task] = await tx
    .select()
    .from(tasks)
    .where(active(projectId, id))
    .for("no key update");
  if (!task) throw missing();
  if (version !== undefined && task.version !== version) throw conflict();
  return task;
}

async function appendPosition(tx: Transaction, columnId: string) {
  const [row] = await tx
    .select({ next: sql<number>`coalesce(max(${tasks.position}) + 1, 0)` })
    .from(tasks)
    .where(and(eq(tasks.columnId, columnId), isNull(tasks.deletedAt)));
  return row!.next;
}

async function updateRelations(
  tx: Transaction,
  projectId: string,
  taskId: string,
  input: Partial<TaskFieldsInput>,
) {
  if (input.assignee !== undefined) {
    if (
      input.assignee !== null &&
      !(await hasMembership(
        tx,
        { kind: "human", id: input.assignee },
        projectId,
      ))
    )
      throw new ProjectError(422, "ASSIGNEE_NOT_CURRENT_MEMBER");
    await tx.delete(taskAssignees).where(eq(taskAssignees.taskId, taskId));
    if (input.assignee !== null)
      await tx
        .insert(taskAssignees)
        .values({ projectId, taskId, userId: input.assignee });
  }
  if (input.labels === undefined) return;
  await tx.delete(taskLabelLinks).where(eq(taskLabelLinks.taskId, taskId));
  const names = new Map(input.labels.map((name) => [name.toLowerCase(), name]));
  for (const [normalized, name] of [...names].sort(([a], [b]) =>
    Buffer.compare(Buffer.from(a), Buffer.from(b)),
  )) {
    await tx
      .insert(taskLabels)
      .values({ projectId, normalized, name })
      .onConflictDoNothing();
    const [label] = await tx
      .select({ id: taskLabels.id })
      .from(taskLabels)
      .where(
        and(
          eq(taskLabels.projectId, projectId),
          eq(taskLabels.normalized, normalized),
        ),
      );
    await tx
      .insert(taskLabelLinks)
      .values({ projectId, taskId, labelId: label!.id });
  }
}

async function getCards(
  tx: Transaction,
  projectId: string,
  boardId: string,
  id?: string,
  page?: { offset: number; limit: number; filter?: SQL },
): Promise<TaskCard[]> {
  const updater = alias(user, "task_updater");
  const claimant = alias(user, "task_claimant");
  const rows = await tx
    .select({
      task: tasks,
      status: taskColumns.key,
      complete: taskColumns.complete,
      assignee: taskAssignees.userId,
      reporterName: user.name,
      reporterKind: user.principalKind,
      updaterName: updater.name,
      updaterKind: updater.principalKind,
      claimant: claimant.name,
      labels: sql<
        string[]
      >`array(select ${taskLabels.name} from ${taskLabelLinks} join ${taskLabels}
      on ${taskLabels.id} = ${taskLabelLinks.labelId} where ${taskLabelLinks.taskId} = ${tasks.id}
      order by ${taskLabels.normalized})`,
      commentCount: sql<number>`(select count(*)::int from ${taskComments} where ${taskComments.taskId} = ${tasks.id})`,
    })
    .from(tasks)
    .innerJoin(taskColumns, eq(taskColumns.id, tasks.columnId))
    .innerJoin(user, eq(user.id, tasks.createdBy))
    .innerJoin(updater, eq(updater.id, tasks.updatedBy))
    .leftJoin(
      claimant,
      and(eq(claimant.id, tasks.claimedBy), gt(tasks.claimExpiresAt, now)),
    )
    .leftJoin(taskAssignees, eq(taskAssignees.taskId, tasks.id))
    .where(and(active(projectId, id), eq(tasks.boardId, boardId), page?.filter))
    .orderBy(asc(taskColumns.position), asc(tasks.position))
    .limit(page?.limit ?? 2147483647)
    .offset(page?.offset ?? 0);

  return rows.map(
    ({
      task,
      status,
      complete,
      assignee,
      labels,
      commentCount,
      reporterName,
      reporterKind,
      updaterName,
      updaterKind,
      claimant,
    }) => ({
      id: task.id,
      key: `TASK-${task.number}`,
      version: task.version,
      title: task.title,
      description: task.description,
      status: taskStatusSchema.parse(status),
      priority: task.priority,
      due: task.due,
      blocked: task.blocked,
      blocker: task.blocker,
      assignee,
      labels,
      complete,
      reporter: task.createdBy,
      reporterName,
      reporterKind,
      updaterName,
      updaterKind,
      activeClaim:
        claimant && task.claimedBy && task.claimExpiresAt
          ? {
              name: claimant,
              agentId: task.claimedBy,
              expiresAt: task.claimExpiresAt.toISOString(),
              note: task.claimNote,
            }
          : null,
      subtasks: task.subtasks,
      commentCount,
      created: task.createdAt.toISOString(),
      updated: task.updatedAt.toISOString(),
    }),
  );
}

const descriptions: Record<string, string> = {
  created: "Created this task.",
  edited: "Updated this task.",
  moved: "Moved this task.",
  commented: "Posted a comment.",
  deleted: "Deleted this task.",
  unassigned: "Assignment cleared when a member left.",
  claimed: "Claimed this task.",
  released: "Released the claim.",
};

type Details = typeof taskActivity.$inferInsert.details;
type Publish = (event: ProjectInvalidation) => void;

function editChecklist(
  current: Task["subtasks"],
  changes: NonNullable<z.infer<typeof agentUpdateTaskSchema>["checklist"]>,
) {
  const items = new Map(current.map((item) => [item.id, item]));
  for (const id of changes.remove ?? []) {
    if (!items.delete(id))
      throw new ProjectError(409, "TASK_CHECKLIST_CONFLICT");
  }
  for (const item of changes.set ?? []) {
    if (!items.has(item.id))
      throw new ProjectError(409, "TASK_CHECKLIST_CONFLICT");
    items.set(item.id, item);
  }
  for (const item of changes.add ?? []) {
    if (items.has(item.id))
      throw new ProjectError(409, "TASK_CHECKLIST_CONFLICT");
    items.set(item.id, item);
  }
  if (items.size > 50) throw new ProjectError(422, "TASK_CHECKLIST_LIMIT");
  return [...items.values()];
}

export function taskService(db: Database, publish?: Publish) {
  function read<T>(
    actor: TaskActor,
    projectId: string,
    work: (tx: Transaction) => Promise<T>,
  ) {
    return db.transaction(
      async (tx) => {
        if (
          actor.kind === "agent"
            ? actor.projectId !== projectId
            : !(await hasMembership(tx, actor, projectId))
        )
          throw missing();
        return work(tx);
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }

  async function mutate(
    actor: TaskActor,
    projectId: string,
    action: string,
    id: string | undefined,
    input: { operationId: string },
    serializeProject: boolean,
    work: (tx: Transaction) => Promise<{ taskId: string; details?: Details }>,
  ) {
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([action, id, input]))
      .digest("hex");
    const result = await db.transaction(async (tx) => {
      await taskWriteAccess(tx, actor, projectId, serializeProject);
      // Check the receipt under the same lock even when two retries target
      // different tasks. No project lock is taken for task-local updates.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(
        ${JSON.stringify(["task-operation", projectId, actor.id, input.operationId])}, 0))`);
      const [previous] = await tx
        .select()
        .from(taskActivity)
        .where(
          and(
            eq(taskActivity.projectId, projectId),
            eq(taskActivity.actorId, actor.id),
            eq(taskActivity.operationId, input.operationId),
          ),
        );
      if (previous) {
        if (previous.fingerprint !== fingerprint)
          throw new ProjectError(409, "TASK_OPERATION_CONFLICT");
        return { id: previous.taskId, changed: false };
      }
      const { taskId, details } = await work(tx);
      await tx.insert(taskActivity).values({
        taskId,
        projectId,
        actorId: actor.id,
        action,
        operationId: input.operationId,
        fingerprint,
        details,
      });
      return { id: taskId, changed: true };
    });
    if (result.changed) publish?.({ projectId, domain: "tasks" });
    return { id: result.id };
  }

  async function bumpBoard(tx: Transaction, boardId: string) {
    await tx
      .update(taskBoards)
      .set({ revision: increment(taskBoards.revision) })
      .where(eq(taskBoards.id, boardId));
  }

  function create(
    actor: TaskActor,
    projectId: string,
    input: z.infer<typeof createTaskSchema>,
  ) {
    return mutate(
      actor,
      projectId,
      "created",
      undefined,
      input,
      true,
      async (tx) => {
        const {
          status,
          labels,
          assignee,
          title,
          description,
          priority,
          due,
          blocked,
          blocker,
        } = input;
        const board = await getBoard(tx, projectId);
        const column = await getColumn(tx, board.id, status);
        const [sequence] = await tx
          .update(projects)
          .set({ nextTaskNumber: sql`${projects.nextTaskNumber} + 1` })
          .where(eq(projects.id, projectId))
          .returning({ number: sql<number>`${projects.nextTaskNumber} - 1` });
        const [task] = await tx
          .insert(tasks)
          .values({
            title,
            description,
            priority,
            due,
            blocked,
            blocker,
            projectId,
            boardId: board.id,
            columnId: column.id,
            number: sequence!.number,
            position: await appendPosition(tx, column.id),
            createdBy: actor.id,
            updatedBy: actor.id,
          })
          .returning({ id: tasks.id });
        await updateRelations(tx, projectId, task!.id, {
          labels,
          assignee: actor.kind === "human" ? assignee : undefined,
        });
        await bumpBoard(tx, board.id);
        return { taskId: task!.id, details: { toColumn: column.id, assignee } };
      },
    );
  }

  function edit(
    actor: TaskActor,
    projectId: string,
    id: string,
    input: z.infer<typeof editTaskSchema> &
      Pick<z.infer<typeof agentUpdateTaskSchema>, "claimToken" | "checklist">,
  ) {
    return mutate(
      actor,
      projectId,
      "edited",
      id,
      input,
      input.status !== undefined || input.assignee !== undefined,
      async (tx) => {
        const current = await currentTask(tx, projectId, id, input.version);
        const {
          assignee,
          labels,
          status,
          title,
          description,
          priority,
          due,
          blocked,
          blocker,
          subtasks,
          claimToken,
          checklist,
        } = input;
        let fence: SQL | undefined;
        if (actor.kind === "agent") {
          const claimed = liveClaim(current, await clock(tx));
          if (claimToken !== undefined) {
            if (
              !claimed ||
              current.claimedBy !== actor.id ||
              claimToken !== String(current.claimEpoch)
            )
              throw new ProjectError(409, "STALE_CLAIM");
            fence = and(
              eq(tasks.claimedBy, actor.id),
              eq(tasks.claimEpoch, BigInt(claimToken)),
              gt(tasks.claimExpiresAt, now),
            );
          } else if (claimed) {
            throw new ProjectError(
              409,
              current.claimedBy === actor.id ? "CLAIM_REQUIRED" : "CLAIM_HELD",
            );
          }
        }
        const items = checklist
          ? editChecklist(current.subtasks, checklist)
          : subtasks;
        const fields = {
          title,
          description,
          priority,
          due,
          blocked,
          blocker,
          subtasks: items,
        };
        const column =
          status === undefined
            ? undefined
            : await getColumn(tx, current.boardId, status);
        const moved =
          column && column.id !== current.columnId
            ? {
                columnId: column.id,
                position: await appendPosition(tx, column.id),
              }
            : undefined;
        const [previous] =
          assignee === undefined
            ? []
            : await tx
                .select({ id: taskAssignees.userId })
                .from(taskAssignees)
                .where(eq(taskAssignees.taskId, id));
        await updateRelations(tx, projectId, id, {
          assignee: actor.kind === "human" ? assignee : undefined,
          labels,
        });
        await requireVersionedUpdate(
          tx,
          current,
          {
            ...fields,
            ...moved,
            ...(column?.complete
              ? emptyClaim
              : fence
                ? { claimExpiresAt: lease }
                : {}),
            version: increment(tasks.version),
            updatedAt: now,
            updatedBy: actor.id,
          },
          fence,
        );
        if (column?.complete && current.claimedBy)
          await tx.insert(taskActivity).values({
            taskId: id,
            projectId,
            actorId: actor.id,
            action: "released",
          });
        if (moved) await bumpBoard(tx, current.boardId);
        return {
          taskId: id,
          details: {
            fields: Object.entries(fields)
              .filter(([, value]) => value !== undefined)
              .map(([key]) => key),
            ...(moved && {
              fromColumn: current.columnId,
              toColumn: moved.columnId,
            }),
            ...(assignee !== undefined && {
              assignee,
              previousAssignee: previous?.id ?? null,
            }),
          },
        };
      },
    );
  }

  return {
    board: (actor: HumanActor, projectId: string) =>
      read(actor, projectId, async (tx) => {
        const board = await getBoard(tx, projectId);
        const labels = await tx
          .select({ name: taskLabels.name })
          .from(taskLabels)
          .where(eq(taskLabels.projectId, projectId))
          .orderBy(asc(taskLabels.normalized));
        return {
          viewer: actor.id,
          revision: board.revision,
          tasks: await getCards(tx, projectId, board.id),
          labels: labels.map(({ name }) => name),
        };
      }),
    summary: (actor: HumanActor, projectId: string) =>
      read(actor, projectId, async (tx) => {
        const board = await getBoard(tx, projectId);
        const cards = await getCards(tx, projectId, board.id);
        const open = cards.filter((task) => !task.complete);
        const today = new Date().toISOString().slice(0, 10);
        return {
          open: open.length,
          done: cards.length - open.length,
          overdue: open.filter((task) => task.due && task.due < today).length,
          unassigned: open.filter((task) => !task.assignee).length,
          tasks: open
            .sort((a, b) => b.updated.localeCompare(a.updated))
            .slice(0, 5),
        };
      }),
    detail: (actor: TaskActor, projectId: string, id: string) =>
      read(actor, projectId, async (tx) => {
        const board = await getBoard(tx, projectId);
        const [card] = await getCards(tx, projectId, board.id, id);
        if (!card) throw missing();
        const comments = await tx
          .select({
            id: taskComments.id,
            actor: taskComments.actorId,
            name: user.name,
            kind: user.principalKind,
            at: taskComments.at,
            text: taskComments.body,
          })
          .from(taskComments)
          .innerJoin(user, eq(user.id, taskComments.actorId))
          .where(
            and(
              eq(taskComments.projectId, projectId),
              eq(taskComments.taskId, id),
            ),
          )
          .orderBy(
            actor.kind === "agent"
              ? desc(taskComments.at)
              : asc(taskComments.at),
            actor.kind === "agent"
              ? desc(taskComments.id)
              : asc(taskComments.id),
          )
          .limit(actor.kind === "agent" ? 20 : 2147483647);
        const activity =
          actor.kind === "agent"
            ? []
            : await tx
                .select({
                  id: taskActivity.id,
                  actor: taskActivity.actorId,
                  name: user.name,
                  kind: user.principalKind,
                  at: taskActivity.at,
                  action: taskActivity.action,
                })
                .from(taskActivity)
                .innerJoin(user, eq(user.id, taskActivity.actorId))
                .where(
                  and(
                    eq(taskActivity.projectId, projectId),
                    eq(taskActivity.taskId, id),
                  ),
                )
                .orderBy(desc(taskActivity.at), desc(taskActivity.id));
        const claim =
          actor.kind === "agent"
            ? (
                await tx
                  .select({
                    holder: tasks.claimedBy,
                    expiresAt: tasks.claimExpiresAt,
                    epoch: tasks.claimEpoch,
                  })
                  .from(tasks)
                  .where(
                    and(active(projectId, id), gt(tasks.claimExpiresAt, now)),
                  )
              )[0]
            : undefined;
        return {
          ...card,
          ...(actor.kind === "agent" && {
            claim: claim
              ? {
                  holder: claim.holder,
                  expiresAt: claim.expiresAt!.toISOString(),
                  ...(claim.holder === actor.id && {
                    claimToken: String(claim.epoch),
                  }),
                }
              : null,
          }),
          comments: comments.map(({ at, ...entry }) => ({
            ...entry,
            date: at.toISOString(),
          })),
          activity: activity.map(({ at, action, ...entry }) => ({
            ...entry,
            date: at.toISOString(),
            text: descriptions[action] ?? "Updated this task.",
          })),
        };
      }),
    listAgent(
      actor: AgentActor,
      input: {
        cursor: number;
        limit: number;
        status?: TaskFieldsInput["status"];
        claimed?: "me" | "any" | "none";
        assignee?: string;
        query?: string;
      },
    ) {
      const { projectId } = actor;
      return read(actor, projectId, async (tx) => {
        const board = await getBoard(tx, projectId);
        return getCards(tx, projectId, board.id, undefined, {
          offset: input.cursor,
          limit: input.limit + 1,
          filter: and(
            input.status ? eq(taskColumns.key, input.status) : undefined,
            input.assignee
              ? eq(taskAssignees.userId, input.assignee)
              : undefined,
            input.query
              ? sql`strpos(lower(${tasks.title} || ' ' || ${tasks.description}), lower(${input.query})) > 0`
              : undefined,
            input.claimed === "me"
              ? and(
                  eq(tasks.claimedBy, actor.id),
                  gt(tasks.claimExpiresAt, now),
                )
              : input.claimed === "any"
                ? gt(tasks.claimExpiresAt, now)
                : input.claimed === "none"
                  ? sql`(${tasks.claimExpiresAt} is null or ${tasks.claimExpiresAt} <= clock_timestamp())`
                  : undefined,
          ),
        });
      });
    },
    create: (
      actor: HumanActor,
      projectId: string,
      input: z.infer<typeof createTaskSchema>,
    ) => create(actor, projectId, input),
    edit: (
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof editTaskSchema>,
    ) => edit(actor, projectId, id, input),
    createAgent(
      actor: AgentActor,
      rawInput: z.input<typeof agentCreateTaskSchema>,
    ) {
      const input = agentCreateTaskSchema.parse(rawInput);
      return create(actor, actor.projectId, {
        description: "",
        status: "to do",
        priority: "medium",
        due: null,
        labels: [],
        blocked: false,
        blocker: "",
        ...input,
        assignee: null,
      });
    },
    editAgent(
      actor: AgentActor,
      id: string,
      rawInput: z.input<typeof agentUpdateTaskSchema>,
    ) {
      return edit(
        actor,
        actor.projectId,
        id,
        agentUpdateTaskSchema.parse(rawInput),
      );
    },
    async claim(
      actor: AgentActor,
      id: string,
      rawInput: z.input<typeof agentClaimTaskSchema>,
    ) {
      const { note } = agentClaimTaskSchema.parse(rawInput);
      const { projectId } = actor;
      const result = await db.transaction(async (tx) => {
        await guardAgentWrite(tx, actor, true);
        const task = await currentTask(tx, projectId, id);
        const time = await clock(tx);
        const claimed = liveClaim(task, time);
        if (claimed && task.claimedBy !== actor.id)
          throw new ProjectError(409, "CLAIM_HELD");
        const renewed = claimed && task.claimedBy === actor.id;
        if (!renewed) {
          const [count] = await tx
            .select({ total: sql<number>`count(*)::int` })
            .from(tasks)
            .where(
              and(
                active(projectId),
                eq(tasks.claimedBy, actor.id),
                gt(tasks.claimExpiresAt, time),
              ),
            );
          if (count!.total >= 5) throw new ProjectError(409, "CLAIM_LIMIT");
        }
        const [saved] = await tx
          .update(tasks)
          .set({
            claimedBy: actor.id,
            claimedAt: renewed ? task.claimedAt! : time,
            claimExpiresAt: lease,
            claimEpoch: renewed ? task.claimEpoch : task.claimEpoch + 1n,
            claimNote: note ?? (renewed ? task.claimNote : null),
          })
          .where(active(projectId, id))
          .returning({
            epoch: tasks.claimEpoch,
            expiresAt: tasks.claimExpiresAt,
          });
        if (!renewed)
          await tx.insert(taskActivity).values({
            projectId,
            taskId: id,
            actorId: actor.id,
            action: "claimed",
          });
        return {
          claimToken: String(saved!.epoch),
          expiresAt: saved!.expiresAt!.toISOString(),
          renewed,
        };
      });
      publish?.({ projectId, domain: "tasks" });
      return result;
    },
    async release(
      actor: TaskActor,
      projectId: string,
      id: string,
      rawInput: z.input<typeof agentReleaseTaskSchema>,
    ) {
      const { claimToken } = agentReleaseTaskSchema.parse(rawInput);
      const changed = await db.transaction(async (tx) => {
        await taskWriteAccess(tx, actor, projectId, false);
        const task = await currentTask(tx, projectId, id);
        if (actor.kind === "agent") {
          const claimed = liveClaim(task, await clock(tx));
          if (
            claimToken !== undefined &&
            (!claimed ||
              task.claimedBy !== actor.id ||
              claimToken !== String(task.claimEpoch))
          )
            throw new ProjectError(409, "STALE_CLAIM");
          if (!claimed) return false;
          if (task.claimedBy !== actor.id)
            throw new ProjectError(409, "CLAIM_HELD");
          if (claimToken === undefined)
            throw new ProjectError(409, "CLAIM_REQUIRED");
        }
        if (!task.claimedBy) return false;
        await tx.update(tasks).set(emptyClaim).where(active(projectId, id));
        await tx.insert(taskActivity).values({
          projectId,
          taskId: id,
          actorId: actor.id,
          action: "released",
        });
        return true;
      });
      if (changed) publish?.({ projectId, domain: "tasks" });
      return { ok: true as const };
    },
    move: (
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof moveTaskSchema>,
    ) =>
      mutate(actor, projectId, "moved", id, input, true, async (tx) => {
        const current = await currentTask(tx, projectId, id, input.version);
        const board = await getBoard(tx, projectId);
        if (board.id !== current.boardId || board.revision !== input.revision)
          throw conflict();
        const column = await getColumn(tx, board.id, input.status);
        const ordered = await tx
          .select({ id: tasks.id, position: tasks.position })
          .from(tasks)
          .where(and(active(projectId), eq(tasks.columnId, column.id)))
          .orderBy(asc(tasks.position));
        const siblings = ordered.filter((task) => task.id !== id);
        let target = siblings.length;
        if (input.anchor) {
          target = siblings.findIndex((task) => task.id === input.anchor?.id);
          if (target < 0) throw conflict();
          if (input.anchor.side === "after") target++;
        }
        const ids = siblings.map((task) => task.id);
        ids.splice(target, 0, id);
        const offset = (ordered.at(-1)?.position ?? 0) + ids.length + 1;
        if (ordered.length)
          await tx
            .update(tasks)
            .set({ position: sql`${tasks.position} + ${offset}` })
            .where(and(active(projectId), eq(tasks.columnId, column.id)));
        for (const [position, taskId] of ids.entries()) {
          if (taskId === id) {
            await requireVersionedUpdate(tx, current, {
              position,
              columnId: column.id,
              version: increment(tasks.version),
              updatedAt: now,
              updatedBy: actor.id,
              ...(column.complete ? emptyClaim : {}),
            });
          } else {
            await tx
              .update(tasks)
              .set({ position })
              .where(active(projectId, taskId));
          }
        }
        if (column.complete && current.claimedBy)
          await tx.insert(taskActivity).values({
            taskId: id,
            projectId,
            actorId: actor.id,
            action: "released",
          });
        await bumpBoard(tx, board.id);
        return {
          taskId: id,
          details: { fromColumn: current.columnId, toColumn: column.id },
        };
      }),
    remove: (
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof deleteTaskSchema>,
    ) =>
      mutate(actor, projectId, "deleted", id, input, true, async (tx) => {
        const current = await currentTask(tx, projectId, id, input.version);
        await requireVersionedUpdate(tx, current, {
          deletedAt: now,
          deletedBy: actor.id,
          updatedAt: now,
          updatedBy: actor.id,
          version: increment(tasks.version),
          ...emptyClaim,
        });
        if (current.claimedBy)
          await tx.insert(taskActivity).values({
            taskId: id,
            projectId,
            actorId: actor.id,
            action: "released",
          });
        await tx.delete(taskAssignees).where(eq(taskAssignees.taskId, id));
        await bumpBoard(tx, current.boardId);
        return { taskId: id };
      }),
    comment: (
      actor: TaskActor,
      projectId: string,
      id: string,
      input: z.infer<typeof commentTaskSchema>,
    ) =>
      mutate(actor, projectId, "commented", id, input, false, async (tx) => {
        await currentTask(tx, projectId, id);
        await tx.insert(taskComments).values({
          projectId,
          taskId: id,
          actorId: actor.id,
          body: input.text,
        });
        return { taskId: id };
      }),
  };
}
