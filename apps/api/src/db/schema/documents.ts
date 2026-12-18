import { documentVisibilities } from "@probu/contracts";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { storedFiles } from "./files.js";
import { projects } from "./projects.js";

const time = (name: string) => timestamp(name, { withTimezone: true });
const revision = (name: string) => bigint(name, { mode: "bigint" });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

export const documentVisibility = pgEnum(
  "document_visibility",
  documentVisibilities,
);
export const documentSubjectKind = pgEnum("document_subject_kind", [
  "document",
  "folder",
]);
export const documentAction = pgEnum("document_action", [
  "document_created",
  "document_renamed",
  "document_moved",
  "document_visibility_changed",
  "document_deleted",
  "document_edited",
  "folder_created",
  "folder_renamed",
  "folder_moved",
  "folder_deleted",
]);

export const documentFolders = pgTable(
  "document_folders",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    parentId: uuid("parent_id"),
    name: text().notNull(),
    version: integer().default(1).notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    unique("document_folder_scope").on(t.projectId, t.id),
    foreignKey({
      name: "document_folder_parent",
      columns: [t.projectId, t.parentId],
      foreignColumns: [t.projectId, t.id],
    }).onDelete("restrict"),
    index("document_folder_parent_idx").on(t.projectId, t.parentId),
    check("document_folder_version", sql`${t.version} > 0`),
    check(
      "document_folder_name",
      sql`char_length(${t.name}) between 1 and 80 and ${t.name} = btrim(${t.name})`,
    ),
    check("document_folder_not_own_parent", sql`${t.parentId} <> ${t.id}`),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    folderId: uuid("folder_id"),
    title: text(),
    visibility: documentVisibility().default("ai_enabled").notNull(),
    visibilityEpoch: integer("visibility_epoch").default(1).notNull(),
    version: integer().default(1).notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
    deletedAt: time("deleted_at"),
    deletedBy: text("deleted_by").references(() => user.id),
    purgeAfter: time("purge_after"),
  },
  (t) => [
    unique("document_scope").on(t.projectId, t.id),
    foreignKey({
      name: "document_folder",
      columns: [t.projectId, t.folderId],
      foreignColumns: [documentFolders.projectId, documentFolders.id],
    }).onDelete("restrict"),
    index("document_live_folder")
      .on(t.projectId, t.folderId)
      .where(sql`${t.deletedAt} is null`),
    index("document_purge_due")
      .on(t.purgeAfter)
      .where(sql`${t.deletedAt} is not null and ${t.purgeAfter} is not null`),
    check(
      "document_positive_versions",
      sql`${t.version} > 0 and ${t.visibilityEpoch} > 0`,
    ),
    check(
      "document_title",
      sql`(${t.title} is not null or ${t.deletedAt} is not null)
      and char_length(${t.title}) between 1 and 160 and ${t.title} = btrim(${t.title})`,
    ),
    check(
      "document_deletion",
      sql`(${t.deletedAt} is null) = (${t.deletedBy} is null)
      and (${t.deletedAt} is null and ${t.purgeAfter} is null
        or ${t.deletedAt} is not null and ${t.folderId} is null
          and ((${t.title} is null and ${t.purgeAfter} is null) or
               (${t.title} is not null and ${t.purgeAfter} is not null and ${t.purgeAfter} >= ${t.deletedAt})))`,
    ),
  ],
);

export const documentStates = pgTable(
  "document_states",
  {
    documentId: uuid("document_id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    state: bytea(),
    revision: revision("revision")
      .default(sql`0`)
      .notNull(),
    schemaVersion: integer("schema_version").notNull(),
    lastEditorId: text("last_editor_id").references(() => user.id),
    updatedAt: time("updated_at").defaultNow().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "document_state_scope",
      columns: [t.projectId, t.documentId],
      foreignColumns: [documents.projectId, documents.id],
    }),
    check("document_state_size", sql`octet_length(${t.state}) <= 8388608`),
    check(
      "document_state_versions",
      sql`${t.revision} >= 0 and ${t.schemaVersion} > 0`,
    ),
  ],
);

export const documentSearchContent = pgTable(
  "document_search_content",
  {
    documentId: uuid("document_id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    sourceRevision: revision("source_revision").notNull(),
    bodyText: text("body_text").notNull(),
    truncated: boolean().default(false).notNull(),
    tsv: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple'::regconfig, body_text)`,
    ),
    projectedAt: time("projected_at").defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "document_search_scope",
      columns: [t.projectId, t.documentId],
      foreignColumns: [documents.projectId, documents.id],
    }).onDelete("cascade"),
    index("document_search_tsv").using("gin", t.tsv),
    check(
      "document_search_bounds",
      sql`${t.sourceRevision} >= 0 and octet_length(${t.bodyText}) <= 262144`,
    ),
  ],
);

export const documentFileBindings = pgTable(
  "document_file_bindings",
  {
    fileId: uuid("file_id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    documentId: uuid("document_id").notNull(),
    referenced: boolean().default(false).notNull(),
    unreferencedSince: time("unreferenced_since"),
  },
  (t) => [
    foreignKey({
      name: "document_file_scope",
      columns: [t.projectId, t.fileId],
      foreignColumns: [storedFiles.projectId, storedFiles.id],
    }),
    foreignKey({
      name: "document_file_document",
      columns: [t.projectId, t.documentId],
      foreignColumns: [documents.projectId, documents.id],
    }),
    index("document_files_by_document").on(t.documentId),
    check(
      "document_file_reference",
      sql`not ${t.referenced} or ${t.unreferencedSince} is null`,
    ),
  ],
);

export const documentActivity = pgTable(
  "document_activity",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    subjectKind: documentSubjectKind("subject_kind").notNull(),
    subjectId: uuid("subject_id").notNull(),
    action: documentAction().notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    operationId: uuid("operation_id"),
    fingerprint: text(),
    details: jsonb()
      .$type<Record<string, string | number | null>>()
      .notNull()
      .default({}),
    occurredAt: time("occurred_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("document_operation_receipt")
      .on(t.projectId, t.actorId, t.operationId)
      .where(sql`${t.operationId} is not null`),
    index("document_activity_subject").on(
      t.projectId,
      t.subjectId,
      t.occurredAt.desc(),
    ),
    check(
      "document_activity_operation",
      sql`(${t.operationId} is null) = (${t.fingerprint} is null)
      and (${t.fingerprint} is null or ${t.fingerprint} ~ '^[0-9a-f]{64}$')`,
    ),
    check(
      "document_activity_details",
      sql`jsonb_typeof(${t.details}) = 'object' and octet_length(${t.details}::text) <= 1024`,
    ),
  ],
);
