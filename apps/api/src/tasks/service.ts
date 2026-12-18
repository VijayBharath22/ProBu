import { createHash } from "node:crypto";
import {
  taskStatusSchema,
  type TaskCard,
  type TaskFieldsInput,
  type ProjectInvalidation,
  type createTaskSchema,
  type editTaskSchema,
  type deleteTaskSchema,
  type moveTaskSchema,
  type commentTaskSchema,
} from "@probu/contracts";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import {
  projects,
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
const now = sql`clock_timestamp()`;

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
  const [task] = await tx.select().from(tasks).where(active(projectId, id));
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
  for (const [normalized, name] of names) {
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
): Promise<TaskCard[]> {
  const rows = await tx
    .select({
      task: tasks,
      status: taskColumns.key,
      complete: taskColumns.complete,
      assignee: taskAssignees.userId,
      reporterName: user.name,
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
    .leftJoin(taskAssignees, eq(taskAssignees.taskId, tasks.id))
    .where(and(active(projectId, id), eq(tasks.boardId, boardId)))
    .orderBy(asc(taskColumns.position), asc(tasks.position));

  return rows.map(
    ({
      task,
      status,
      complete,
      assignee,
      labels,
      commentCount,
      reporterName,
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
};

type Details = typeof taskActivity.$inferInsert.details;
type Publish = (event: ProjectInvalidation) => void;

export function taskService(db: Database, publish?: Publish) {
  function read<T>(
    actor: HumanActor,
    projectId: string,
    work: (tx: Transaction) => Promise<T>,
  ) {
    return db.transaction(
      async (tx) => {
        if (!(await hasMembership(tx, actor, projectId))) throw missing();
        return work(tx);
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }

  async function mutate(
    actor: HumanActor,
    projectId: string,
    action: string,
    id: string | undefined,
    input: { operationId: string },
    work: (tx: Transaction) => Promise<{ taskId: string; details?: Details }>,
  ) {
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([action, id, input]))
      .digest("hex");
    const result = await db.transaction(async (tx) => {
      if (
        !(await hasMembership(tx, actor, projectId)) ||
        !(await lockProject(tx, projectId)) ||
        !(await hasMembership(tx, actor, projectId))
      )
        throw missing();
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
    detail: (actor: HumanActor, projectId: string, id: string) =>
      read(actor, projectId, async (tx) => {
        const board = await getBoard(tx, projectId);
        const [card] = await getCards(tx, projectId, board.id, id);
        if (!card) throw missing();
        const comments = await tx
          .select({
            id: taskComments.id,
            actor: taskComments.actorId,
            name: user.name,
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
          .orderBy(asc(taskComments.at), asc(taskComments.id));
        const activity = await tx
          .select({
            id: taskActivity.id,
            actor: taskActivity.actorId,
            name: user.name,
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
        return {
          ...card,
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
    create: (
      actor: HumanActor,
      projectId: string,
      input: z.infer<typeof createTaskSchema>,
    ) =>
      mutate(actor, projectId, "created", undefined, input, async (tx) => {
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
        await updateRelations(tx, projectId, task!.id, { labels, assignee });
        await bumpBoard(tx, board.id);
        return { taskId: task!.id, details: { toColumn: column.id, assignee } };
      }),
    edit: (
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof editTaskSchema>,
    ) =>
      mutate(actor, projectId, "edited", id, input, async (tx) => {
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
        } = input;
        const fields = {
          title,
          description,
          priority,
          due,
          blocked,
          blocker,
          subtasks,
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
        await updateRelations(tx, projectId, id, { assignee, labels });
        await tx
          .update(tasks)
          .set({
            ...fields,
            ...moved,
            version: increment(tasks.version),
            updatedAt: now,
            updatedBy: actor.id,
          })
          .where(active(projectId, id));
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
      }),
    move: (
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof moveTaskSchema>,
    ) =>
      mutate(actor, projectId, "moved", id, input, async (tx) => {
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
          await tx
            .update(tasks)
            .set({
              position,
              ...(taskId === id && {
                columnId: column.id,
                version: increment(tasks.version),
                updatedAt: now,
                updatedBy: actor.id,
              }),
            })
            .where(active(projectId, taskId));
        }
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
      mutate(actor, projectId, "deleted", id, input, async (tx) => {
        const current = await currentTask(tx, projectId, id, input.version);
        await tx
          .update(tasks)
          .set({
            deletedAt: now,
            deletedBy: actor.id,
            updatedAt: now,
            updatedBy: actor.id,
            version: increment(tasks.version),
          })
          .where(active(projectId, id));
        await tx.delete(taskAssignees).where(eq(taskAssignees.taskId, id));
        await bumpBoard(tx, current.boardId);
        return { taskId: id };
      }),
    comment: (
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof commentTaskSchema>,
    ) =>
      mutate(actor, projectId, "commented", id, input, async (tx) => {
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
