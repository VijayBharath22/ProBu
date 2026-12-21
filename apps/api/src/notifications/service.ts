import {
  defaultNotificationPreferences,
  type notificationHint,
  type notificationPreferences,
} from "@probu/contracts";
import { and, eq, gt, isNull, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { visibleConversation } from "../chat/policy.js";
import {
  chatMentionTargets,
  chatMessages,
  chatReadStates,
  chatSurfaceReads,
  notificationMutes,
  notificationSettings,
  user,
} from "../db/schema/index.js";
import type { HumanActor } from "../projects/service.js";
import type { Database, Transaction } from "../tasks/provision.js";

export type NotificationHint = z.infer<typeof notificationHint>;
type Preferences = z.infer<typeof notificationPreferences>;
type Reader = Database | Transaction;

export function notificationService(db: Database) {
  async function preferences(
    userId: string,
    reader: Reader = db,
  ): Promise<Preferences> {
    const [row] = await reader
      .select()
      .from(notificationSettings)
      .where(eq(notificationSettings.userId, userId));
    return row
      ? {
          inApp: row.inApp,
          push: row.push,
          audience: row.audience,
          sound: row.sound,
          inAppPreview: row.inAppPreview,
          nativePreview: row.nativePreview,
        }
      : defaultNotificationPreferences;
  }

  function muteScope(
    actor: HumanActor,
    hint: Pick<NotificationHint, "projectId" | "conversationId">,
  ) {
    return and(
      eq(notificationMutes.userId, actor.id),
      eq(notificationMutes.projectId, hint.projectId),
      eq(notificationMutes.conversationId, hint.conversationId),
    );
  }

  async function eligible(
    reader: Reader,
    actor: HumanActor,
    hint: NotificationHint,
    path: "inApp" | "push",
  ) {
    if (actor.kind !== "human") return null;
    const conversation = await visibleConversation(
      reader,
      actor,
      hint.projectId,
      hint.conversationId,
    );
    if (!conversation) return null;
    const prefs = await preferences(actor.id, reader);
    if (!prefs[path] || prefs.audience === "none") return null;
    const [mute] = await reader
      .select({ id: notificationMutes.userId })
      .from(notificationMutes)
      .where(muteScope(actor, hint));
    if (mute) return null;
    let mention: SQL | undefined;
    if (prefs.audience === "dm-mentions" && conversation.kind !== "dm") {
      mention = sql`exists (select 1 from ${chatMentionTargets}
        where ${chatMentionTargets.messageId} = ${chatMessages.id}
        and ${chatMentionTargets.userId} = ${actor.id})`;
    }
    const [message] = await reader
      .select({
        body: chatMessages.body,
        author: user.name,
        threadRootId: chatMessages.threadRootId,
        createdAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .innerJoin(user, eq(user.id, chatMessages.authorId))
      .where(
        and(
          eq(chatMessages.id, hint.messageId),
          eq(chatMessages.projectId, hint.projectId),
          eq(chatMessages.conversationId, hint.conversationId),
          isNull(chatMessages.deletedAt),
          mention,
          sql`${chatMessages.authorId} <> ${actor.id}`,
          sql`exists (select 1 from project_memberships membership
          where membership.user_id = ${actor.id} and membership.project_id = ${chatMessages.projectId}
          and membership.joined_at <= ${chatMessages.createdAt})`,
          gt(
            chatMessages.sequence,
            sql`greatest(coalesce((
          select ${chatReadStates.sequence} from ${chatReadStates}
          where ${chatReadStates.conversationId} = ${hint.conversationId}
          and ${chatReadStates.userId} = ${actor.id}
        ), 0), coalesce((
          select ${chatSurfaceReads.sequence} from ${chatSurfaceReads}
          where ${chatSurfaceReads.conversationId} = ${hint.conversationId}
          and ${chatSurfaceReads.userId} = ${actor.id}
          and ${chatSurfaceReads.surfaceId} = coalesce(${chatMessages.threadRootId}, ${chatMessages.conversationId})
        ), 0))`,
          ),
        ),
      );
    if (!message) return null;
    return { prefs, conversation, message };
  }

  function sanitize(body: string | null) {
    return (
      body
        ?.replace(/https?:\/\/\S+/gi, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 160) || null
    );
  }

  return {
    preferences,
    async update(userId: string, next: Preferences) {
      await db
        .insert(notificationSettings)
        .values({ userId, ...next })
        .onConflictDoUpdate({ target: notificationSettings.userId, set: next });
      return next;
    },
    async mute(
      actor: HumanActor,
      hint: Pick<NotificationHint, "projectId" | "conversationId">,
      muted?: boolean,
    ) {
      return db.transaction(async (tx) => {
        if (
          !(await visibleConversation(
            tx,
            actor,
            hint.projectId,
            hint.conversationId,
          ))
        )
          return null;
        if (muted === true) {
          await tx
            .insert(notificationMutes)
            .values({ userId: actor.id, ...hint })
            .onConflictDoNothing();
        } else if (muted === false) {
          await tx.delete(notificationMutes).where(muteScope(actor, hint));
        }
        const [row] = await tx
          .select({ id: notificationMutes.userId })
          .from(notificationMutes)
          .where(muteScope(actor, hint));
        return { muted: Boolean(row) };
      });
    },
    eligible,
    async present(
      actor: HumanActor,
      hint: NotificationHint,
      path: "inApp" | "push",
      privatePreview = false,
    ) {
      return db.transaction(
        async (tx) => {
          const result = await eligible(tx, actor, hint, path);
          if (!result) return null;
          const { prefs, conversation, message } = result;
          if (
            path === "inApp" &&
            Date.now() - message.createdAt.getTime() > 120000
          )
            return null;
          const preview =
            path === "inApp"
              ? prefs.inAppPreview
              : conversation.kind === "dm"
                ? privatePreview
                : prefs.nativePreview && conversation.kind === "shared";
          return {
            ...hint,
            title: preview
              ? message.author +
                (conversation.name ? " · #" + conversation.name : "")
              : "New ProBu message",
            preview: preview ? sanitize(message.body) : null,
            sound: path === "inApp" && prefs.sound,
            ...(path === "push" ? { previewAllowed: preview } : {}),
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
