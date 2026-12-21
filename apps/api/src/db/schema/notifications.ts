import { sql } from "drizzle-orm";
import {
  boolean,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { session, user } from "./auth.js";
import { projectMemberships } from "./projects.js";
import { chatConversations, chatMessages } from "./chat.js";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const notificationSettings = pgTable("notification_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  inApp: boolean("in_app").notNull(),
  push: boolean().notNull(),
  audience: text({ enum: ["all", "dm-mentions", "none"] }).notNull(),
  sound: boolean().notNull(),
  inAppPreview: boolean("in_app_preview").notNull(),
  nativePreview: boolean("native_preview").notNull(),
});

export const notificationMutes = pgTable(
  "notification_mutes",
  {
    userId: text("user_id").notNull(),
    projectId: uuid("project_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.conversationId] }),
    foreignKey({
      columns: [t.projectId, t.userId],
      foreignColumns: [projectMemberships.projectId, projectMemberships.userId],
      name: "notification_mutes_membership",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.projectId, t.conversationId],
      foreignColumns: [chatConversations.projectId, chatConversations.id],
      name: "notification_mutes_conversation",
    }).onDelete("cascade"),
  ],
);

export const chatMentionTargets = pgTable(
  "chat_mention_targets",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId] })],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid().defaultRandom().primaryKey(),
    installationId: uuid("installation_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => session.id, { onDelete: "cascade" }),
    label: text().notNull(),
    endpoint: text().notNull(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    keyId: text("key_id").notNull(),
    enrolledAt: time("enrolled_at").defaultNow().notNull(),
    lastUsedAt: time("last_used_at"),
  },
  (t) => [
    uniqueIndex("push_installation").on(t.installationId),
    uniqueIndex("push_endpoint").on(t.endpoint),
    index("push_subscriptions_user").on(t.userId),
    index("push_subscriptions_session").on(t.sessionId),
  ],
);

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid().defaultRandom().primaryKey(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => pushSubscriptions.id, { onDelete: "cascade" }),
    status: text({
      enum: ["pending", "sending", "sent", "foreground", "discarded"],
    })
      .default("pending")
      .notNull(),
    attempts: integer().default(0).notNull(),
    availableAt: time("available_at").defaultNow().notNull(),
    expiresAt: time("expires_at").notNull(),
    leaseId: uuid("lease_id"),
    presentedAt: time("presented_at"),
  },
  (t) => [
    uniqueIndex("notification_delivery_message_device").on(
      t.messageId,
      t.subscriptionId,
    ),
    index("notification_delivery_due")
      .on(t.availableAt)
      .where(sql`${t.status} in ('pending', 'sending')`),
    index("notification_delivery_expiry").on(t.expiresAt),
    index("notification_delivery_device").on(t.subscriptionId),
  ],
);
