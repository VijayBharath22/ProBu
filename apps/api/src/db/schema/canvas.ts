import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  bigint,
  boolean,
  unique,
  index,
  check,
  foreignKey,
  primaryKey,
} from "drizzle-orm/pg-core";
import type { Scene } from "@probu/contracts/canvas";
import { user } from "./auth.js";
import { projects } from "./projects.js";
import { storedFiles } from "./files.js";
import { documentVisibility } from "./documents.js";
const time = (name: string) => timestamp(name, { withTimezone: true });
const actor = (name: string) =>
  text(name)
    .notNull()
    .references(() => user.id);
export const canvases = pgTable(
  "canvases",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    title: text(),
    visibility: documentVisibility().default("ai_enabled").notNull(),
    visibilityEpoch: integer("visibility_epoch").default(1).notNull(),
    version: integer().default(1).notNull(),
    createdBy: actor("created_by"),
    updatedBy: actor("updated_by"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
    deletedAt: time("deleted_at"),
    purgeAfter: time("purge_after"),
  },
  (t) => [
    unique().on(t.projectId, t.id),
    index()
      .on(t.projectId, t.title, t.id)
      .where(sql`${t.deletedAt} is null`),
    check(
      "canvas_title",
      sql`(${t.title} is not null and length(${t.title}) between 1 and 160) or ${t.deletedAt} is not null`,
    ),
  ],
);
const scope = () => ({
  projectId: uuid("project_id").notNull(),
  canvasId: uuid("canvas_id").notNull(),
});
export const canvasStates = pgTable(
  "canvas_states",
  {
    ...scope(),
    body: jsonb().$type<Pick<Scene, "elements" | "order">>().notNull(),
    schemaVersion: integer("schema_version").notNull(),
    revision: bigint({ mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.canvasId] }),
    foreignKey({
      columns: [t.projectId, t.canvasId],
      foreignColumns: [canvases.projectId, canvases.id],
    }),
    check("canvas_size", sql`octet_length(${t.body}::text)<=8388608`),
  ],
);
export const canvasMutations = pgTable(
  "canvas_mutations",
  {
    ...scope(),
    actorId: actor("actor_id"),
    operationId: uuid("operation_id").notNull(),
    fingerprint: text().notNull(),
    receipt: jsonb()
      .$type<{ id: string; version: number; revision?: number }>()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.actorId, t.operationId] }),
    foreignKey({
      columns: [t.projectId, t.canvasId],
      foreignColumns: [canvases.projectId, canvases.id],
    }),
  ],
);
export const canvasActivity = pgTable(
  "canvas_activity",
  {
    id: uuid().defaultRandom().primaryKey(),
    ...scope(),
    actorId: actor("actor_id"),
    action: text().notNull(),
    occurredAt: time("occurred_at").defaultNow().notNull(),
  },
  (t) => [
    index().on(t.canvasId, t.actorId, t.occurredAt),
    foreignKey({
      columns: [t.projectId, t.canvasId],
      foreignColumns: [canvases.projectId, canvases.id],
    }),
  ],
);
export const canvasFileBindings = pgTable(
  "canvas_file_bindings",
  {
    ...scope(),
    fileId: uuid("file_id").primaryKey(),
    referenced: boolean().default(false).notNull(),
    unreferencedSince: time("unreferenced_since"),
  },
  (t) => [
    index().on(t.canvasId, t.unreferencedSince),
    foreignKey({
      columns: [t.projectId, t.canvasId],
      foreignColumns: [canvases.projectId, canvases.id],
    }),
    foreignKey({
      columns: [t.projectId, t.fileId],
      foreignColumns: [storedFiles.projectId, storedFiles.id],
    }),
  ],
);
