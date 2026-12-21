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
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { projects, projectMemberships } from "./projects.js";

const time = (name: string) => timestamp(name, { withTimezone: true });
const sequence = (name: string) => bigint(name, { mode: "bigint" });
export const conversationKind = pgEnum("chat_conversation_kind", [
  "shared",
  "human",
  "dm",
]);
export const chatActivityKind = pgEnum("chat_activity_kind", [
  "channel_created",
  "message_edited",
  "message_deleted",
]);

export const chatConversations = pgTable(
  "chat_conversations",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    kind: conversationKind().notNull(),
    name: varchar({ length: 40 }),
    seedKey: varchar("seed_key", { length: 40 }),
    firstUser: text("first_user").references(() => user.id),
    secondUser: text("second_user").references(() => user.id),
    createdBy: text("created_by").references(() => user.id),
    createdAt: time("created_at").defaultNow().notNull(),
    lastSequence: sequence("last_sequence")
      .default(sql`0`)
      .notNull(),
  },
  (t) => [
    unique("chat_conversation_project_id").on(t.projectId, t.id),
    unique("chat_conversation_kind_scope").on(t.projectId, t.id, t.kind),
    unique("chat_channel_name").on(t.projectId, t.name),
    unique("chat_seed_key").on(t.projectId, t.seedKey),
    uniqueIndex("chat_dm_pair")
      .on(t.projectId, t.firstUser, t.secondUser)
      .where(sql`${t.kind} = 'dm'`),
    check(
      "chat_conversation_shape",
      sql`(
    ${t.kind} = 'dm' and ${t.firstUser} is not null and ${t.secondUser} is not null
    and ${t.firstUser} COLLATE "C" < ${t.secondUser} COLLATE "C" and ${t.name} is null and ${t.seedKey} is null
    and ${t.createdBy} is not null and ${t.createdBy} in (${t.firstUser}, ${t.secondUser})
  ) or (
    ${t.kind} <> 'dm' and ${t.firstUser} is null and ${t.secondUser} is null and ${t.name} is not null
    and ${t.name} ~ '^[a-z0-9][a-z0-9_-]{0,39}$' and ((${t.seedKey} is null) = (${t.createdBy} is not null))
  )`,
    ),
    check("chat_sequence_nonnegative", sql`${t.lastSequence} >= 0`),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    sequence: sequence("sequence").notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    body: text(),
    attachmentCount: integer("attachment_count").default(0).notNull(),
    attachmentFingerprint: text("attachment_fingerprint"),
    notificationPendingAt: time("notification_pending_at"),
    quoteId: uuid("quote_id"),
    threadRootId: uuid("thread_root_id"),
    submissionId: uuid("submission_id").notNull(),
    version: integer().default(1).notNull(),
    createdAt: time("created_at").notNull(),
    editedAt: time("edited_at"),
    deletedAt: time("deleted_at"),
    deletedBy: text("deleted_by").references(() => user.id),
  },
  (t) => [
    index("chat_notification_pending")
      .on(t.notificationPendingAt)
      .where(sql`${t.notificationPendingAt} is not null`),
    unique("chat_message_scope").on(t.projectId, t.conversationId, t.id),
    unique("chat_message_sequence").on(
      t.projectId,
      t.conversationId,
      t.sequence,
    ),
    unique("chat_message_submission").on(
      t.conversationId,
      t.authorId,
      t.submissionId,
    ),
    foreignKey({
      columns: [t.projectId, t.conversationId],
      foreignColumns: [chatConversations.projectId, chatConversations.id],
      name: "chat_message_conversation",
    }),
    foreignKey({
      columns: [t.projectId, t.conversationId, t.quoteId],
      foreignColumns: [t.projectId, t.conversationId, t.id],
      name: "chat_message_quote",
    }),
    index("chat_message_live_project_date")
      .on(t.projectId, t.createdAt, t.id)
      .where(sql`${t.deletedAt} is null`),
    foreignKey({
      columns: [t.projectId, t.conversationId, t.threadRootId],
      foreignColumns: [t.projectId, t.conversationId, t.id],
      name: "chat_message_thread_root",
    }),
    index("chat_message_thread_sequence").on(
      t.projectId,
      t.conversationId,
      t.threadRootId,
      t.sequence,
    ),
    check("chat_message_thread_not_self", sql`${t.threadRootId} <> ${t.id}`),
    check(
      "chat_message_state",
      sql`${t.sequence} > 0 and ${t.version} > 0 and (
    (${t.deletedAt} is null and ${t.deletedBy} is null and ${t.body} is not null and length(${t.body}) <= 16000 and ${t.attachmentCount} between 0 and 20 and (length(btrim(${t.body})) > 0 or ${t.attachmentCount} > 0))
    or (${t.deletedAt} is not null and ${t.deletedBy} is not null and ${t.body} is null and ${t.quoteId} is null and ${t.attachmentCount} = 0)
  )`,
    ),
  ],
);

export const chatReactions = pgTable(
  "chat_reactions",
  {
    projectId: uuid("project_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    messageId: uuid("message_id").notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    emoji: varchar({ length: 32 }).notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.messageId, t.actorId] }),
    foreignKey({
      columns: [t.projectId, t.conversationId, t.messageId],
      foreignColumns: [
        chatMessages.projectId,
        chatMessages.conversationId,
        chatMessages.id,
      ],
      name: "chat_reaction_message",
    }),
  ],
);

export const chatReadStates = pgTable(
  "chat_read_states",
  {
    projectId: uuid("project_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    userId: text("user_id").notNull(),
    sequence: sequence("sequence").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.conversationId, t.userId] }),
    index("chat_read_membership_idx").on(t.projectId, t.userId),
    foreignKey({
      columns: [t.projectId, t.userId],
      foreignColumns: [projectMemberships.projectId, projectMemberships.userId],
      name: "chat_read_membership",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.projectId, t.conversationId, t.sequence],
      foreignColumns: [
        chatMessages.projectId,
        chatMessages.conversationId,
        chatMessages.sequence,
      ],
      name: "chat_read_message",
    }),
  ],
);

// The existing conversation cursor is the historical baseline and the explicit
// "mark conversation as read" cursor. Opening one surface advances only that surface.
export const chatSurfaceReads = pgTable(
  "chat_surface_reads",
  {
    projectId: uuid("project_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    userId: text("user_id").notNull(),
    surfaceId: uuid("surface_id").notNull(),
    sequence: sequence("sequence").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.conversationId, t.userId, t.surfaceId] }),
    index("chat_surface_read_membership_idx").on(t.projectId, t.userId),
    foreignKey({
      columns: [t.projectId, t.userId],
      foreignColumns: [projectMemberships.projectId, projectMemberships.userId],
      name: "chat_surface_read_membership",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.projectId, t.conversationId, t.sequence],
      foreignColumns: [
        chatMessages.projectId,
        chatMessages.conversationId,
        chatMessages.sequence,
      ],
      name: "chat_surface_read_message",
    }),
  ],
);

export const chatSharedActivity = pgTable(
  "chat_shared_activity",
  {
    id: uuid().defaultRandom().primaryKey(),
    projectId: uuid("project_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    conversationKind: conversationKind("conversation_kind")
      .default("shared")
      .notNull(),
    messageId: uuid("message_id"),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    kind: chatActivityKind().notNull(),
    at: time("at").defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.projectId, t.conversationId, t.conversationKind],
      foreignColumns: [
        chatConversations.projectId,
        chatConversations.id,
        chatConversations.kind,
      ],
      name: "chat_activity_shared_conversation",
    }),
    foreignKey({
      columns: [t.projectId, t.conversationId, t.messageId],
      foreignColumns: [
        chatMessages.projectId,
        chatMessages.conversationId,
        chatMessages.id,
      ],
      name: "chat_activity_message",
    }),
    index("chat_activity_project_date").on(t.projectId, t.at),
    check(
      "chat_activity_shape",
      sql`${t.conversationKind} = 'shared' and ((${t.kind} = 'channel_created') = (${t.messageId} is null))`,
    ),
  ],
);
