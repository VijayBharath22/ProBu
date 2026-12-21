import { createHash, randomUUID } from "node:crypto";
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
const deliveryWindow = 24 * 60 * minute;
const retention = 7 * deliveryWindow;
const retryDelays = [5, 30, 120, 600, 1800, 3600, 7200, 14400, 21600];
const iso = (milliseconds: number) => new Date(milliseconds);
const unavailable = () => new ProjectError(404, "NOTIFICATION_UNAVAILABLE");

export function pushDelivery(
  db: Database,
  config: NonNullable<ReturnType<typeof pushConfig>>,
  transport: PushTransport,
) {
  const notifications = notificationService(db);
  let queued: ReturnType<typeof setTimeout> | undefined;
  let nextWake = Infinity;
  let running: Promise<void> | undefined;
  let closed = false;
  let lastProviderRejection = 0;
  const claimable = sql`(${deliveries.status} in ('pending', 'sending') or
    (${deliveries.status} = 'foreground' and ${deliveries.presentedAt} is null))`;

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
        const deadline = entry.createdAt.getTime() + deliveryWindow;
        if (deadline > Date.now()) {
          const candidates = await tx
            .select({
              id: subscriptions.id,
              userId: subscriptions.userId,
            })
            .from(subscriptions)
            .innerJoin(
              session,
              and(
                eq(session.id, subscriptions.sessionId),
                gt(session.expiresAt, new Date()),
              ),
            )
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
            claimable,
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
      (!result.delivery.presentedAt &&
        !(await notifications.eligible(
          db,
          { kind: "human", id: result.subscription.userId },
          result,
          "push",
        )))
    ) {
      await db
        .update(deliveries)
        .set({ status: "discarded", leaseId: null })
        .where(fence);
      return;
    }
    const deadline = Math.min(
      job.expiresAt.getTime(),
      result.createdAt.getTime() + deliveryWindow,
    );
    const ttlSeconds = Math.floor((deadline - Date.now()) / 1000);
    // An authorized display can arrive while the provider request is still in
    // flight. On restart, keep its link without sending that push again.
    let outcome: Awaited<ReturnType<PushTransport>> = { status: 400 };
    try {
      if (result.delivery.presentedAt) outcome = { status: 201 };
      else if (ttlSeconds > 0 && job.attempts <= retryDelays.length + 1)
        outcome = await transport(result.subscription, job.id, ttlSeconds);
    } catch {
      outcome = { status: 503 };
    }
    const status = outcome.status;
    if (
      (status === 401 || status === 403) &&
      Date.now() - lastProviderRejection >= 15 * minute
    ) {
      lastProviderRejection = Date.now();
      console.error(
        "A Web Push provider rejected authentication. Check the configured VAPID key and browser subscriptions.",
      );
    }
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
    } else {
      const delay = retryDelays[job.attempts - 1];
      const retryAt =
        delay === undefined
          ? Infinity
          : Date.now() +
            Math.max(delay + Math.random(), outcome.retryAfter ?? 0) * 1000;
      const retry =
        ([401, 403, 429].includes(status) || status >= 500) &&
        retryAt < deadline;
      await db
        .update(deliveries)
        .set({
          status: retry ? "pending" : "discarded",
          leaseId: null,
          ...(retry ? { availableAt: iso(retryAt) } : {}),
        })
        .where(fence);
    }
  }

  function wake(delay = 0) {
    if (closed) return;
    const due = Date.now() + delay;
    if (due >= nextWake) return;
    nextWake = due;
    schedule();
  }

  function schedule() {
    if (closed || running || !Number.isFinite(nextWake)) return;
    clearTimeout(queued);
    queued = setTimeout(
      () => {
        queued = undefined;
        nextWake = Infinity;
        running = drain()
          .catch(() => {
            console.error(
              "Push dispatch could not complete; queued work stays in PostgreSQL.",
            );
            wake(20000);
          })
          .finally(() => {
            running = undefined;
            schedule();
          });
      },
      Math.max(0, nextWake - Date.now()),
    );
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
      .where(and(claimable, gt(deliveries.expiresAt, new Date())))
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
          currentSession: sql<boolean>`${subscriptions.sessionId} = ${identity.sessionId}`,
        })
        .from(subscriptions)
        .innerJoin(session, eq(session.id, subscriptions.sessionId))
        .where(
          and(
            eq(subscriptions.userId, identity.userId),
            eq(subscriptions.keyId, config.keyId),
            gt(session.expiresAt, new Date()),
          ),
        );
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
        await tx.delete(subscriptions).where(
          and(
            eq(subscriptions.userId, identity.userId),
            sql`(${subscriptions.keyId} <> ${config.keyId} or exists (
              select 1 from ${session} where ${session.id} = ${subscriptions.sessionId}
              and ${session.expiresAt} <= now()
            ))`,
          ),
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
          expiresAt: iso(Date.now() + deliveryWindow),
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
    async display(
      identity: Identity,
      installationId: string,
      id: string,
      privatePreview = false,
    ) {
      const target = await targets(id);
      if (
        !target ||
        target.subscription.userId !== identity.userId ||
        target.subscription.sessionId !== identity.sessionId ||
        target.subscription.installationId !== installationId ||
        !["sending", "sent"].includes(target.delivery.status) ||
        target.createdAt.getTime() + deliveryWindow <= Date.now()
      )
        throw unavailable();
      const content = await notifications.present(
        { kind: "human", id: identity.userId },
        target,
        "push",
        privatePreview,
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
      return {
        title: content.title,
        preview: content.preview,
        ...(content.previewAllowed
          ? {
              group: createHash("sha256")
                .update(`${target.subscription.id}/${target.conversationId}`)
                .digest("hex"),
              sentAt: target.createdAt.getTime(),
            }
          : {}),
        ...(Date.now() - target.createdAt.getTime() >= 15 * minute
          ? { delayed: true }
          : {}),
      };
    },
    async link(identity: Identity, id: string, installationId?: string) {
      const target = await targets(id);
      if (
        !target ||
        target.subscription.userId !== identity.userId ||
        !target.delivery.presentedAt ||
        (installationId &&
          (target.subscription.installationId !== installationId ||
            target.subscription.sessionId !== identity.sessionId))
      )
        throw unavailable();
      const allowed = await visibleConversation(
        db,
        { kind: "human", id: identity.userId },
        target.projectId,
        target.conversationId,
      );
      const [message] = await db
        .select({
          id: chatMessages.id,
          threadRootId: chatMessages.threadRootId,
        })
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
        ...(message.threadRootId ? { threadRootId: message.threadRootId } : {}),
      };
    },
  };
}
