import { randomUUID } from "node:crypto";
import { notificationSubscription } from "@probu/contracts";
import { and, asc, eq, gt, isNotNull, lte, sql } from "drizzle-orm";
import type { z } from "zod";
import {
  chatMessages,
  notificationDeliveries as deliveries,
  notificationSettings,
  projectMemberships,
  pushSubscriptions as subscriptions,
  session,
} from "../db/schema/index.js";
import { notificationService } from "./service.js";
import type { Database } from "../tasks/provision.js";
import { ProjectError } from "../projects/service.js";
import { visibleConversation } from "../chat/policy.js";
import {
  pushEndpoint,
  type PushTransport,
  type pushConfig,
} from "./transport.js";

type Identity = { userId: string; sessionId: string };
const minute = 60000;
const transportTtl = 15 * minute;
const retention = 7 * 24 * 60 * minute;
const iso = (milliseconds: number) => new Date(milliseconds);
const unavailable = () => new ProjectError(404, "NOTIFICATION_UNAVAILABLE");

export function pushDelivery(
  db: Database,
  config: NonNullable<ReturnType<typeof pushConfig>>,
  transport: PushTransport,
) {
  const notifications = notificationService(db);
  let queued: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;
  let closed = false;
  let configurationError = false;

  async function targets(id: string) {
    const [row] = await db
      .select({
        delivery: deliveries,
        subscription: subscriptions,
        projectId: chatMessages.projectId,
        conversationId: chatMessages.conversationId,
        messageId: chatMessages.id,
        createdAt: chatMessages.createdAt,
      })
      .from(deliveries)
      .innerJoin(subscriptions, eq(deliveries.subscriptionId, subscriptions.id))
      .innerJoin(
        session,
        and(
          eq(session.id, subscriptions.sessionId),
          eq(session.userId, subscriptions.userId),
        ),
      )
      .innerJoin(chatMessages, eq(chatMessages.id, deliveries.messageId))
      .where(
        and(
          eq(deliveries.id, id),
          gt(deliveries.expiresAt, new Date()),
          gt(session.expiresAt, new Date()),
          eq(subscriptions.keyId, config.keyId),
        ),
      );
    return row;
  }

  async function fanout() {
    return db.transaction(async (tx) => {
      const entries = await tx
        .select({
          id: chatMessages.id,
          projectId: chatMessages.projectId,
          conversationId: chatMessages.conversationId,
          createdAt: chatMessages.createdAt,
          author: chatMessages.authorId,
        })
        .from(chatMessages)
        .where(isNotNull(chatMessages.notificationPendingAt))
        .orderBy(asc(chatMessages.notificationPendingAt))
        .limit(25)
        .for("update", { skipLocked: true });

      for (const entry of entries) {
        const { id, projectId, conversationId } = entry;
        const deadline = entry.createdAt.getTime() + transportTtl;
        if (deadline > Date.now()) {
          const candidates = await tx
            .select({
              id: subscriptions.id,
              userId: subscriptions.userId,
            })
            .from(subscriptions)
            .innerJoin(
              projectMemberships,
              and(
                eq(projectMemberships.userId, subscriptions.userId),
                eq(projectMemberships.projectId, projectId),
                lte(projectMemberships.joinedAt, entry.createdAt),
              ),
            )
            .innerJoin(
              notificationSettings,
              and(
                eq(notificationSettings.userId, subscriptions.userId),
                eq(notificationSettings.push, true),
              ),
            )
            .where(
              and(
                lte(subscriptions.enrolledAt, entry.createdAt),
                eq(subscriptions.keyId, config.keyId),
              ),
            );
          const recipientIds = new Set<string>();
          for (const userId of new Set(candidates.map((item) => item.userId))) {
            if (userId === entry.author) continue;
            if (
              await notifications.eligible(
                tx,
                { kind: "human", id: userId },
                { projectId, conversationId, messageId: id },
                "push",
              )
            )
              recipientIds.add(userId);
          }
          const permitted = candidates.filter(({ userId }) =>
            recipientIds.has(userId),
          );
          if (permitted.length) {
            await tx
              .insert(deliveries)
              .values(
                permitted.map(({ id: subscriptionId }) => ({
                  messageId: id,
                  subscriptionId,
                  expiresAt: iso(deadline),
                  availableAt: iso(Date.now() + 2000),
                })),
              )
              .onConflictDoNothing();
          }
        }
        await tx
          .update(chatMessages)
          .set({ notificationPendingAt: null })
          .where(eq(chatMessages.id, id));
      }
      return entries.length;
    });
  }

  async function claim() {
    return db.transaction(async (tx) => {
      const candidates = await tx
        .select()
        .from(deliveries)
        .where(
          and(
            sql`(${deliveries.status} in ('pending', 'sending') or (${deliveries.status} = 'foreground' and ${deliveries.presentedAt} is null))`,
            lte(deliveries.availableAt, new Date()),
            gt(deliveries.expiresAt, new Date()),
          ),
        )
        .orderBy(asc(deliveries.availableAt))
        .limit(4)
        .for("update", { skipLocked: true });
      const claimed = [];
      for (const row of candidates) {
        const leaseId = randomUUID();
        const [leased] = await tx
          .update(deliveries)
          .set({
            leaseId,
            status: "sending",
            availableAt: iso(Date.now() + 20000),
            attempts: row.attempts + 1,
          })
          .where(eq(deliveries.id, row.id))
          .returning();
        if (leased) claimed.push(leased);
      }
      return claimed;
    });
  }

  async function attempt(job: typeof deliveries.$inferSelect) {
    if (!job.leaseId) return;
    const fence = and(
      eq(deliveries.id, job.id),
      eq(deliveries.leaseId, job.leaseId),
    );
    const result = await targets(job.id);
    if (
      !result ||
      result.delivery.leaseId !== job.leaseId ||
      job.attempts > 5 ||
      !(await notifications.eligible(
        db,
        { kind: "human", id: result.subscription.userId },
        result,
        "push",
      ))
    ) {
      await db
        .update(deliveries)
        .set({ status: "discarded", leaseId: null })
        .where(fence);
      return;
    }
    let outcome: Awaited<ReturnType<PushTransport>>;
    try {
      outcome = await transport(result.subscription, job.id);
    } catch {
      outcome = { status: 503 };
    }
    const status = outcome.status;
    if (status >= 200 && status < 300) {
      await db
        .update(deliveries)
        .set({
          status: "sent",
          leaseId: null,
          expiresAt: iso(result.createdAt.getTime() + retention),
        })
        .where(fence);
      await db
        .update(subscriptions)
        .set({ lastUsedAt: new Date() })
        .where(eq(subscriptions.id, result.subscription.id));
    } else if (status === 404 || status === 410) {
      await db
        .delete(subscriptions)
        .where(eq(subscriptions.id, result.subscription.id));
    } else if (status === 401 || status === 403) {
      configurationError = true;
      console.error(
        "Push dispatch paused after provider authentication rejection.",
      );
      await db
        .update(deliveries)
        .set({ status: "pending", leaseId: null })
        .where(fence);
    } else if ((status === 429 || status >= 500) && job.attempts < 5) {
      const delay = Math.max(
        Math.min(120, 2 ** job.attempts * 2) + Math.random(),
        outcome.retryAfter ?? 0,
      );
      await db
        .update(deliveries)
        .set({
          status: "pending",
          leaseId: null,
          availableAt: iso(Date.now() + delay * 1000),
        })
        .where(fence);
    } else {
      await db
        .update(deliveries)
        .set({ status: "discarded", leaseId: null })
        .where(fence);
    }
  }

  function wake(delay = 0) {
    if (closed || configurationError) return;
    clearTimeout(queued);
    queued = setTimeout(() => {
      queued = undefined;
      if (running) {
        wake(100);
        return;
      }
      running = drain()
        .catch(() => {
          console.error(
            "Push dispatch could not complete; queued work stays in PostgreSQL.",
          );
          wake(20000);
        })
        .finally(() => {
          running = undefined;
        });
    }, delay);
    queued.unref();
  }

  async function drain() {
    await db.delete(deliveries).where(sql`${deliveries.id} in (
      select id from notification_deliveries where expires_at <= now() order by expires_at limit 100
    )`);
    const count = await fanout();
    const jobs = await claim();
    await Promise.all(jobs.map(attempt));
    if (count === 25 || jobs.length === 4) {
      wake();
      return;
    }
    const [next] = await db
      .select({ at: deliveries.availableAt })
      .from(deliveries)
      .where(
        and(
          sql`(${deliveries.status} in ('pending', 'sending') or (${deliveries.status} = 'foreground' and ${deliveries.presentedAt} is null))`,
          gt(deliveries.expiresAt, new Date()),
        ),
      )
      .orderBy(asc(deliveries.availableAt))
      .limit(1);
    if (next) wake(Math.max(50, next.at.getTime() - Date.now()));
  }

  return {
    publicKey: config.publicKey,
    keyId: config.keyId,
    wake,
    async close() {
      closed = true;
      clearTimeout(queued);
      await running;
    },
    list(identity: Identity) {
      return db
        .select({
          id: subscriptions.id,
          installationId: subscriptions.installationId,
          label: subscriptions.label,
          lastUsedAt: subscriptions.lastUsedAt,
        })
        .from(subscriptions)
        .where(eq(subscriptions.userId, identity.userId));
    },
    async enroll(
      identity: Identity,
      input: z.infer<typeof notificationSubscription>,
    ) {
      const url = pushEndpoint(input.endpoint);
      if (!url || input.endpoint !== url.href)
        throw new ProjectError(400, "PUSH_ENDPOINT_UNSUPPORTED");
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${identity.userId}, 31))`,
        );
        const owned = await tx
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.userId, identity.userId));
        const old = owned.find(
          (entry) => entry.installationId === input.installationId,
        );
        if (!old && owned.length >= 10)
          throw new ProjectError(409, "PUSH_DEVICE_LIMIT");
        if (
          old?.sessionId === identity.sessionId &&
          old.endpoint === input.endpoint &&
          old.p256dh === input.p256dh &&
          old.auth === input.auth &&
          old.keyId === config.keyId
        ) {
          await tx
            .update(subscriptions)
            .set({ label: input.label })
            .where(eq(subscriptions.id, old.id));
          return { id: old.id };
        }
        if (old)
          await tx.delete(subscriptions).where(eq(subscriptions.id, old.id));
        const [row] = await tx
          .insert(subscriptions)
          .values({ ...identity, ...input, keyId: config.keyId })
          .onConflictDoNothing()
          .returning({ id: subscriptions.id });
        if (!row) throw new ProjectError(409, "PUSH_SUBSCRIPTION_UNAVAILABLE");
        return row;
      });
    },
    async remove(identity: Identity, id: string) {
      await db
        .delete(subscriptions)
        .where(
          and(
            eq(subscriptions.userId, identity.userId),
            eq(subscriptions.id, id),
          ),
        );
    },
    async coordinate(
      identity: Identity,
      installationId: string,
      messageId: string,
    ) {
      // Foreground claims and worker fanout use the same uniqueness constraint.
      const [device] = await db
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.userId, identity.userId),
            eq(subscriptions.sessionId, identity.sessionId),
            eq(subscriptions.installationId, installationId),
          ),
        );
      if (!device) return true;
      const [result] = await db
        .insert(deliveries)
        .values({
          messageId,
          subscriptionId: device.id,
          status: "foreground",
          availableAt: iso(Date.now() + 5000),
          expiresAt: iso(Date.now() + transportTtl),
        })
        .onConflictDoUpdate({
          target: [deliveries.messageId, deliveries.subscriptionId],
          set: {
            status: "foreground",
            leaseId: null,
            availableAt: iso(Date.now() + 5000),
          },
          setWhere: eq(deliveries.status, "pending"),
        })
        .returning({ id: deliveries.id });
      return Boolean(result);
    },
    async acknowledge(
      identity: Identity,
      installationId: string,
      messageId: string,
    ) {
      await db
        .update(deliveries)
        .set({ presentedAt: new Date() })
        .where(
          and(
            eq(deliveries.messageId, messageId),
            eq(deliveries.status, "foreground"),
            sql`${deliveries.subscriptionId} in (
            select ${subscriptions.id} from ${subscriptions}
            where ${subscriptions.userId} = ${identity.userId}
            and ${subscriptions.sessionId} = ${identity.sessionId}
            and ${subscriptions.installationId} = ${installationId}
          )`,
          ),
        );
    },
    async display(identity: Identity, installationId: string, id: string) {
      const target = await targets(id);
      if (
        !target ||
        target.subscription.userId !== identity.userId ||
        target.subscription.sessionId !== identity.sessionId ||
        target.subscription.installationId !== installationId ||
        !["sending", "sent"].includes(target.delivery.status) ||
        target.createdAt.getTime() + transportTtl <= Date.now()
      )
        throw unavailable();
      const content = await notifications.present(
        { kind: "human", id: identity.userId },
        target,
        "push",
      );
      if (!content) throw unavailable();
      const [marked] = await db
        .update(deliveries)
        .set({ presentedAt: new Date() })
        .where(
          and(eq(deliveries.id, id), sql`${deliveries.presentedAt} is null`),
        )
        .returning({ id: deliveries.id });
      if (!marked) throw unavailable();
      return { title: content.title, preview: content.preview };
    },
    async link(identity: Identity, id: string) {
      const target = await targets(id);
      if (
        !target ||
        target.subscription.userId !== identity.userId ||
        !target.delivery.presentedAt
      )
        throw unavailable();
      const allowed = await visibleConversation(
        db,
        { kind: "human", id: identity.userId },
        target.projectId,
        target.conversationId,
      );
      const [message] = await db
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .innerJoin(
          projectMemberships,
          and(
            eq(projectMemberships.projectId, target.projectId),
            eq(projectMemberships.userId, identity.userId),
            lte(projectMemberships.joinedAt, target.createdAt),
          ),
        )
        .where(
          and(
            eq(chatMessages.id, target.messageId),
            sql`${chatMessages.deletedAt} is null`,
          ),
        );
      if (!allowed || !message) throw unavailable();
      return {
        projectId: target.projectId,
        conversationId: target.conversationId,
        messageId: target.messageId,
      };
    },
  };
}
