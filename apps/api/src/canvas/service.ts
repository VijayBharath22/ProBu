import { createHash } from "node:crypto";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import * as contract from "@probu/contracts/canvas";
import type { ProjectInvalidation } from "@probu/contracts";
import {
  canvases as c,
  canvasStates as states,
  canvasMutations as mutations,
  canvasActivity as activity,
  session,
  projectMemberships,
} from "../db/schema/index.js";
import { ProjectError } from "../projects/service.js";
import type { FileHuman } from "../files/file-scope.js";
import type { Database, Transaction } from "../tasks/provision.js";
import { syncCanvasFiles } from "../files/canvas-bindings.js";
export const unavailable = () => new ProjectError(404, "CANVAS_UNAVAILABLE");
const conflict = () => new ProjectError(409, "CANVAS_CONFLICT");
export const liveCanvas = (projectId: string, id: string) =>
  and(eq(c.projectId, projectId), eq(c.id, id), isNull(c.deletedAt));
export const listQuery = z
  .strictObject({
    q: z.string().max(160).default(""),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    afterTitle: z.string().max(160).optional(),
    afterId: z.uuid().optional(),
  })
  .refine((v) => Boolean(v.afterId) === Boolean(v.afterTitle));
type Scope = { actor: FileHuman; projectId: string };
async function member(tx: Transaction, { actor, projectId }: Scope) {
  if (actor.kind !== "human") throw unavailable();
  const rows = await tx
    .select({ id: session.id })
    .from(projectMemberships)
    .innerJoin(
      session,
      and(
        eq(session.userId, projectMemberships.userId),
        eq(session.id, actor.sessionId),
        gt(session.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .where(
      and(
        eq(projectMemberships.userId, actor.id),
        eq(projectMemberships.projectId, projectId),
      ),
    )
    .for("share");
  if (!rows.length) throw unavailable();
}
export async function aiEligibleCanvas(
  db: Database,
  projectId: string,
  id: string,
) {
  return (
    (
      await db
        .select({ id: c.id, visibilityEpoch: c.visibilityEpoch })
        .from(c)
        .where(and(liveCanvas(projectId, id), eq(c.visibility, "ai_enabled")))
    )[0] ?? null
  );
}
type Change =
  | { kind: "create"; input: z.infer<typeof contract.create> }
  | { kind: "update"; input: z.infer<typeof contract.update> }
  | { kind: "delete"; input: z.infer<typeof contract.remove> }
  | { kind: "ops"; input: z.infer<typeof contract.batch> };
const whereState = (projectId: string, id: string) =>
  and(eq(states.projectId, projectId), eq(states.canvasId, id));
function native(row: typeof states.$inferSelect): contract.Scene {
  return {
    ...row.body,
    schemaVersion: row.schemaVersion,
    revision: row.revision,
  };
}
export function canvasService(
  db: Database,
  publish?: (event: ProjectInvalidation) => void,
) {
  return {
    list(scope: Scope, query: z.infer<typeof listQuery>) {
      return db.transaction(async (tx) => {
        await member(tx, scope);
        return tx
          .select({
            id: c.id,
            title: c.title,
            visibility: c.visibility,
            version: c.version,
          })
          .from(c)
          .where(
            and(
              eq(c.projectId, scope.projectId),
              isNull(c.deletedAt),
              sql`strpos(lower(${c.title}), lower(${query.q})) > 0`,
              query.afterId
                ? sql`(${c.title},${c.id}) > (${query.afterTitle},${query.afterId}::uuid)`
                : undefined,
            ),
          )
          .orderBy(asc(c.title), asc(c.id))
          .limit(query.limit);
      });
    },
    detail(scope: Scope, id: string) {
      return db.transaction(async (tx) => {
        await member(tx, scope);
        const [row] = await tx
          .select({ canvas: c, state: states })
          .from(c)
          .innerJoin(states, whereState(scope.projectId, id))
          .where(liveCanvas(scope.projectId, id));
        if (!row) throw unavailable();
        return { canvas: row.canvas, scene: native(row.state) };
      });
    },
    async mutate(scope: Scope, id: string | null, change: Change) {
      const { projectId, actor } = scope;
      const { operationId } = change.input;
      const result = await db.transaction(async (tx) => {
        await member(tx, scope);
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${projectId + ":" + actor.id + ":" + operationId},0))`,
        );
        const [prior] = await tx
          .select()
          .from(mutations)
          .where(
            and(
              eq(mutations.projectId, projectId),
              eq(mutations.actorId, actor.id),
              eq(mutations.operationId, operationId),
            ),
          );
        const target = id ?? prior?.canvasId;
        let canvas = target
          ? (
              await tx
                .select()
                .from(c)
                .where(and(eq(c.projectId, projectId), eq(c.id, target)))
                .for("update")
            )[0]
          : undefined;
        if (
          target &&
          (!canvas ||
            (canvas.deletedAt &&
              !(
                prior &&
                prior.canvasId === target &&
                change.kind === "delete"
              )))
        )
          throw unavailable();
        const digest = createHash("sha256")
          .update(
            JSON.stringify([id, change], (_k, v: unknown) =>
              v && typeof v === "object" && !Array.isArray(v)
                ? Object.fromEntries(
                    Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
                  )
                : v,
            ),
          )
          .digest("hex");
        if (prior) {
          if (prior.fingerprint !== digest) throw conflict();
          return prior.receipt;
        }
        const now = new Date();
        let action: string = change.kind;
        if (change.kind === "create") {
          [canvas] = await tx
            .insert(c)
            .values({
              projectId,
              title: change.input.title,
              visibility: change.input.visibility,
              createdBy: actor.id,
              updatedBy: actor.id,
            })
            .returning();
          await tx.insert(states).values({
            projectId,
            canvasId: canvas!.id,
            body: { order: [], elements: {} },
            revision: 0,
            schemaVersion: contract.SCENE_VERSION,
          });
        }
        if (!canvas) throw unavailable();
        const canvasId = canvas.id;
        let revision: number | undefined;
        if (change.kind === "ops") {
          const [row] = await tx
            .select()
            .from(states)
            .where(whereState(projectId, canvasId));
          if (
            !row ||
            row.schemaVersion !== contract.SCENE_VERSION ||
            row.revision !== change.input.baseRevision
          )
            throw conflict();
          let next: contract.Scene;
          try {
            next = contract.checkedBatch(native(row), change.input).scene;
          } catch {
            throw new ProjectError(400, "INVALID_CANVAS_OP");
          }
          const body = { order: next.order, elements: next.elements };
          if (Buffer.byteLength(JSON.stringify(body)) > 8_000_000)
            throw new ProjectError(413, "CANVAS_SIZE");
          const fileIds = new Set(
            Object.values(next.elements).flatMap((el) =>
              el.kind === "image" ? [el.fileId] : [],
            ),
          );
          await syncCanvasFiles(tx, projectId, canvasId, fileIds);
          revision = next.revision;
          await tx
            .update(states)
            .set({ body, revision })
            .where(whereState(projectId, canvasId));
          await tx
            .update(c)
            .set({ updatedAt: now, updatedBy: actor.id })
            .where(eq(c.id, canvasId));
        } else if (change.kind !== "create") {
          if (canvas.version !== change.input.version) throw conflict();
          const fields =
            change.kind === "delete"
              ? {
                  deletedAt: now,
                  purgeAfter: new Date(+now + 30 * 86400000),
                  visibilityEpoch: canvas.visibilityEpoch + 1,
                }
              : {
                  title: change.input.title,
                  visibility: change.input.visibility,
                  visibilityEpoch:
                    canvas.visibilityEpoch +
                    Number(
                      !!change.input.visibility &&
                        change.input.visibility !== canvas.visibility,
                    ),
                };
          if (change.kind === "update")
            action =
              change.input.visibility &&
              change.input.visibility !== canvas.visibility
                ? "visibility"
                : "rename";
          [canvas] = await tx
            .update(c)
            .set({
              ...fields,
              version: canvas.version + 1,
              updatedAt: now,
              updatedBy: actor.id,
            })
            .where(eq(c.id, canvasId))
            .returning();
        }
        const receipt = { id: canvasId, version: canvas!.version, revision };
        await tx.insert(mutations).values({
          projectId,
          canvasId,
          actorId: actor.id,
          operationId,
          fingerprint: digest,
          receipt,
        });
        const coalesced =
          change.kind === "ops" &&
          (
            await tx
              .select({ id: activity.id })
              .from(activity)
              .where(
                and(
                  eq(activity.canvasId, canvasId),
                  eq(activity.actorId, actor.id),
                  eq(activity.action, "ops"),
                  gt(activity.occurredAt, new Date(+now - 1800000)),
                ),
              )
              .limit(1)
          ).length;
        if (!coalesced)
          await tx
            .insert(activity)
            .values({ projectId, canvasId, actorId: actor.id, action });
        return receipt;
      });
      publish?.({
        projectId,
        domain: "canvas",
        canvasId: result.id,
        revision: result.revision,
      });
      return result;
    },
  };
}
