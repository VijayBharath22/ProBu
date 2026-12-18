import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { chatConversations, chatMessages } from "./chat.js";
import { projects } from "./projects.js";

const time = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "date" });
const bytes = (name: string) => bigint(name, { mode: "number" });
export const fileState = pgEnum("file_state", [
  "reserved",
  "uploading",
  "ready",
  "attached",
  "purging",
  "purged",
]);

export const storedFiles = pgTable(
  "stored_files",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    uploaderId: text("uploader_id")
      .notNull()
      .references(() => user.id),
    uploadId: uuid("upload_id").notNull(),
    filename: text(),
    mediaType: text("media_type"),
    sizeBytes: bytes("size_bytes").notNull(),
    chargedBytes: bytes("charged_bytes").notNull(),
    checksum: text(),
    originalKey: text("original_key").unique(),
    previewKey: text("preview_key").unique(),
    previewBytes: integer("preview_bytes"),
    state: fileState().default("reserved").notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    expiresAt: time("expires_at").notNull(),
    purgeAfter: time("purge_after"),
    purgeAttempts: integer("purge_attempts").default(0).notNull(),
    removedBy: text("removed_by").references(() => user.id),
    removedAt: time("removed_at"),
  },
  (t) => [
    unique("file_scope").on(t.projectId, t.id),
    unique("file_upload_id").on(t.projectId, t.uploaderId, t.uploadId),
    index("file_expiry")
      .on(t.expiresAt)
      .where(sql`${t.state} in ('reserved','uploading','ready')`),
    index("file_purge")
      .on(t.purgeAfter)
      .where(sql`${t.state} = 'purging'`),
    check(
      "stored_file_state",
      sql`${t.sizeBytes} > 0 and ${t.chargedBytes} >= ${t.sizeBytes} and
    (${t.state} = 'purged' or (${t.originalKey} is not null and ${t.filename} is not null and ${t.mediaType} is not null)) and
    (${t.state} not in ('ready','attached') or (${t.checksum} is not null and (${t.previewKey} is null or ${t.previewBytes} > 0)))`,
    ),
  ],
);

export const chatFileBindings = pgTable(
  "chat_file_bindings",
  {
    fileId: uuid("file_id").primaryKey(),
    projectId: uuid("project_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    messageId: uuid("message_id"),
    position: integer(),
  },
  (t) => [
    foreignKey({
      name: "chat_file_scope",
      columns: [t.projectId, t.fileId],
      foreignColumns: [storedFiles.projectId, storedFiles.id],
    }),
    foreignKey({
      name: "chat_file_conversation",
      columns: [t.projectId, t.conversationId],
      foreignColumns: [chatConversations.projectId, chatConversations.id],
    }),
    foreignKey({
      name: "chat_file_message",
      columns: [t.projectId, t.conversationId, t.messageId],
      foreignColumns: [
        chatMessages.projectId,
        chatMessages.conversationId,
        chatMessages.id,
      ],
    }),
    uniqueIndex("chat_file_position").on(t.messageId, t.position),
    check(
      "chat_file_position_state",
      sql`(${t.messageId} is null and ${t.position} is null) or (${t.messageId} is not null and ${t.position} is not null and ${t.position} >= 0)`,
    ),
  ],
);

export const fileUsage = pgTable(
  "file_usage",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    uploaderId: text("uploader_id")
      .notNull()
      .references(() => user.id),
    bytes: bytes("bytes").default(0).notNull(),
    drafts: integer().default(0).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.uploaderId] }),
    check("file_usage_nonnegative", sql`${t.bytes} >= 0 and ${t.drafts} >= 0`),
  ],
);
