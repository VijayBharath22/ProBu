import { taskPriorities } from "@probu/contracts";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { agents } from "./agents.js";
import { user } from "./auth.js";
import { projects, projectMemberships } from "./projects.js";

const time = (name: string) => timestamp(name, { withTimezone: true });
export const taskPriority = pgEnum("task_priority", taskPriorities);
export const taskBoards = pgTable(
  "task_boards",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    name: varchar({ length: 80 }).notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    revision: integer().default(1).notNull(),
  },
  (t) => [
    unique("task_boards_scope").on(t.projectId, t.id),
    uniqueIndex("task_boards_one_default")
      .on(t.projectId)
      .where(sql`${t.isDefault}`),
    check("task_boards_revision_positive", sql`${t.revision} > 0`),
  ],
);

export const taskColumns = pgTable(
  "task_columns",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id").notNull(),
    boardId: uuid("board_id").notNull(),
    key: varchar({ length: 40 }).notNull(),
    label: varchar({ length: 80 }).notNull(),
    position: integer().notNull(),
    complete: boolean().default(false).notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.boardId],
      foreignColumns: [taskBoards.projectId, taskBoards.id],
      name: "task_columns_board_scope",
    }),
    unique("task_columns_scope").on(t.projectId, t.boardId, t.id),
    unique("task_columns_board_key").on(t.boardId, t.key),
    unique("task_columns_board_position").on(t.boardId, t.position),
    check("task_columns_position_nonnegative", sql`${t.position} >= 0`),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id").notNull(),
    boardId: uuid("board_id").notNull(),
    columnId: uuid("column_id").notNull(),
    number: integer().notNull(),
    title: varchar({ length: 160 }).notNull(),
    description: text().notNull(),
    priority: taskPriority().notNull(),
    due: date(),
    blocked: boolean().default(false).notNull(),
    blocker: varchar({ length: 500 }).notNull(),
    subtasks: jsonb()
      .$type<{ id: string; title: string; done: boolean }[]>()
      .default([])
      .notNull(),
    position: integer().notNull(),
    version: integer().default(1).notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
    claimedBy: text("claimed_by"),
    claimedAt: time("claimed_at"),
    claimExpiresAt: time("claim_expires_at"),
    claimEpoch: bigint("claim_epoch", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    claimNote: varchar("claim_note", { length: 200 }),
    deletedAt: time("deleted_at"),
    deletedBy: text("deleted_by").references(() => user.id),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.boardId, t.columnId],
      foreignColumns: [
        taskColumns.projectId,
        taskColumns.boardId,
        taskColumns.id,
      ],
      name: "tasks_column_scope",
    }),
    foreignKey({
      columns: [t.projectId, t.claimedBy],
      foreignColumns: [agents.projectId, agents.id],
      name: "tasks_claim_agent_scope",
    }),
    index("tasks_claimed_by")
      .on(t.projectId, t.claimedBy)
      .where(sql`${t.claimedBy} is not null`),
    check(
      "tasks_claim_state",
      sql`
      ${t.claimEpoch} >= 0
      and (${t.claimedBy} is null) = (${t.claimExpiresAt} is null)
      and (${t.claimedBy} is null) = (${t.claimedAt} is null)
      and (${t.claimedBy} is not null or ${t.claimNote} is null)
    `,
    ),
    unique("tasks_scope").on(t.projectId, t.id),
    unique("tasks_project_number").on(t.projectId, t.number),
    uniqueIndex("tasks_column_active_position")
      .on(t.columnId, t.position)
      .where(sql`${t.deletedAt} is null`),
    check(
      "tasks_positive_values",
      sql`${t.number} > 0 and ${t.version} > 0 and ${t.position} >= 0`,
    ),
    check(
      "tasks_valid_deletion",
      sql`(${t.deletedAt} is null) = (${t.deletedBy} is null)`,
    ),
    check("tasks_valid_title", sql`length(trim(${t.title})) > 0`),
  ],
);

export const taskAssignees = pgTable(
  "task_assignees",
  {
    taskId: uuid("task_id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    userId: text("user_id").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.taskId],
      foreignColumns: [tasks.projectId, tasks.id],
      name: "task_assignees_task_scope",
    }),
    foreignKey({
      columns: [t.projectId, t.userId],
      foreignColumns: [projectMemberships.projectId, projectMemberships.userId],
      name: "task_assignees_current_membership",
    }).onDelete("cascade"),
    index("task_assignees_member").on(t.projectId, t.userId),
  ],
);

export const taskLabels = pgTable(
  "task_labels",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    name: varchar({ length: 32 }).notNull(),
    normalized: text().notNull(),
  },
  (t) => [
    unique("task_labels_scope").on(t.projectId, t.id),
    unique("task_labels_project_name").on(t.projectId, t.normalized),
  ],
);

export const taskLabelLinks = pgTable(
  "task_label_links",
  {
    taskId: uuid("task_id").notNull(),
    labelId: uuid("label_id").notNull(),
    projectId: uuid("project_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.taskId, t.labelId] }),
    foreignKey({
      columns: [t.projectId, t.taskId],
      foreignColumns: [tasks.projectId, tasks.id],
      name: "task_label_links_task_scope",
    }),
    foreignKey({
      columns: [t.projectId, t.labelId],
      foreignColumns: [taskLabels.projectId, taskLabels.id],
      name: "task_label_links_label_scope",
    }),
  ],
);

const taskEntry = () => ({
  id: uuid().defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull(),
  taskId: uuid("task_id").notNull(),
  actorId: text("actor_id")
    .notNull()
    .references(() => user.id),
  at: time("at").defaultNow().notNull(),
});

export const taskComments = pgTable(
  "task_comments",
  {
    ...taskEntry(),
    body: varchar({ length: 2000 }).notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.taskId],
      foreignColumns: [tasks.projectId, tasks.id],
      name: "task_comments_task_scope",
    }),
    index("task_comments_time").on(t.projectId, t.taskId, t.at),
  ],
);

export const taskActivity = pgTable(
  "task_activity",
  {
    ...taskEntry(),
    action: varchar({ length: 32 }).notNull(),
    operationId: uuid("operation_id"),
    fingerprint: varchar({ length: 64 }),
    details: jsonb().$type<{
      fromColumn?: string;
      toColumn?: string;
      assignee?: string | null;
      previousAssignee?: string | null;
      fields?: string[];
    }>(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.taskId],
      foreignColumns: [tasks.projectId, tasks.id],
      name: "task_activity_task_scope",
    }),
    unique("task_activity_operation").on(t.projectId, t.actorId, t.operationId),
    index("task_activity_time").on(t.projectId, t.taskId, t.at),
    check(
      "task_activity_operation_pair",
      sql`(${t.operationId} is null) = (${t.fingerprint} is null)`,
    ),
  ],
);
