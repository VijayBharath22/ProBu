import { guardAgentWrite, type AgentActor } from "../agents/guard.js";
import {
  agentGraph,
  agentCanvasOps,
  canvasGraph,
  compileAgentGraph,
  createGraphOps,
} from "./agent-graph.js";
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
  user,
} from "../db/schema/index.js";
import { ProjectError } from "../projects/service.js";
import type { FileHuman } from "../files/file-scope.js";
import type { Database, Transaction } from "../tasks/provision.js";
import { syncCanvasFiles } from "../files/canvas-bindings.js";
export const unavailable = () => new ProjectError(404, "CANVAS_UNAVAILABLE");
const conflict = (currentRevision?: number) =>
  new ProjectError(409, "CANVAS_CONFLICT", currentRevision);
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
type WriteScope = { actor: FileHuman | AgentActor; projectId: string };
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
type AgentChange = {
  fingerprint: string;
  epoch?: number;
  initial?: contract.Op[];
};
type Change = (
  | { kind: "create"; input: z.infer<typeof contract.create> }
  | { kind: "update"; input: z.infer<typeof contract.update> }
  | { kind: "delete"; input: z.infer<typeof contract.remove> }
  | { kind: "ops"; input: z.infer<typeof contract.batch> }
) & { agent?: AgentChange };
const whereState = (projectId: string, id: string) =>
  and(eq(states.projectId, projectId), eq(states.canvasId, id));
function native(row: typeof states.$inferSelect): contract.Scene {
  return {
    ...row.body,
    schemaVersion: row.schemaVersion,
    revision: row.revision,
  };
}
function digestChange(value: unknown) {
  return createHash("sha256")
    .update(
      JSON.stringify(value, (_key, item: unknown) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? Object.fromEntries(
              Object.entries(item).sort(([a], [b]) => a.localeCompare(b)),
            )
          : item,
      ),
    )
    .digest("hex");
}
export function canvasService(
  db: Database,
  publish?: (event: ProjectInvalidation) => void,
) {
  async function agentScene(actor: AgentActor, id: string) {
    const [row] = await db
      .select({ canvas: c, state: states })
      .from(c)
      .innerJoin(states, whereState(actor.projectId, id))
      .where(
        and(liveCanvas(actor.projectId, id), eq(c.visibility, "ai_enabled")),
      );
    if (!row) throw unavailable();
    return { canvas: row.canvas, scene: native(row.state) };
  }

  async function replay(
    actor: AgentActor,
    operationId: string,
    fingerprint: string,
  ) {
    const [candidate] = await db
      .select({ id: mutations.canvasId })
      .from(mutations)
      .where(
        and(
          eq(mutations.projectId, actor.projectId),
          eq(mutations.actorId, actor.id),
          eq(mutations.operationId, operationId),
        ),
      );
    if (!candidate) return undefined;
    return db.transaction(async (tx) => {
      await guardAgentWrite(tx, actor);
      const [record] = await tx
        .select({
          receipt: mutations.receipt,
          fingerprint: mutations.fingerprint,
        })
        .from(mutations)
        .innerJoin(
          c,
          and(
            eq(c.id, mutations.canvasId),
            eq(c.projectId, mutations.projectId),
          ),
        )
        .where(
          and(
            eq(mutations.projectId, actor.projectId),
            eq(mutations.actorId, actor.id),
            eq(mutations.operationId, operationId),
            isNull(c.deletedAt),
            eq(c.visibility, "ai_enabled"),
          ),
        )
        .for("share", { of: c });
      if (!record) throw unavailable();
      if (record.fingerprint !== fingerprint)
        throw new ProjectError(409, "CANVAS_OPERATION_CONFLICT");
      return record.receipt;
    });
  }

  const service = {
    async agentList(
      actor: AgentActor,
      offset: number,
      limit: number,
      query?: string,
    ) {
      return db
        .select({ id: c.id, title: c.title })
        .from(c)
        .where(
          and(
            eq(c.projectId, actor.projectId),
            isNull(c.deletedAt),
            eq(c.visibility, "ai_enabled"),
            query
              ? sql`strpos(lower(${c.title}), lower(${query})) > 0`
              : undefined,
          ),
        )
        .orderBy(asc(c.title), asc(c.id))
        .offset(offset)
        .limit(limit + 1);
    },
    async agentDetail(
      actor: AgentActor,
      id: string,
      positions: boolean,
      offset: number,
      limit: number,
    ) {
      const { canvas, scene } = await agentScene(actor, id);
      return {
        id,
        title: canvas.title,
        revision: scene.revision,
        elements: canvasGraph(scene, positions, offset, limit),
      };
    },
    async createAgent(
      actor: AgentActor,
      input: {
        operationId: string;
        title: string;
        graph: z.infer<typeof agentGraph>;
      },
    ) {
      const fingerprint = digestChange(["agent-create", input]);
      const prior = await replay(actor, input.operationId, fingerprint);
      if (prior) return prior;
      const initial = await compileAgentGraph(
        contract.emptyScene(),
        input.operationId,
        createGraphOps(input.graph),
        "new",
      );
      return service.mutate({ projectId: actor.projectId, actor }, null, {
        kind: "create",
        input: {
          operationId: input.operationId,
          title: input.title,
          visibility: "ai_enabled",
        },
        agent: { fingerprint, initial },
      });
    },
    async editAgent(
      actor: AgentActor,
      id: string,
      input: {
        operationId: string;
        baseRevision: number;
        relayout: "new" | "all";
        ops: z.infer<typeof agentCanvasOps>;
      },
    ) {
      const fingerprint = digestChange(["agent-edit", id, input]);
      const prior = await replay(actor, input.operationId, fingerprint);
      if (prior) return prior;
      const { canvas, scene } = await agentScene(actor, id);
      if (scene.revision !== input.baseRevision) throw conflict(scene.revision);
      const ops = await compileAgentGraph(
        scene,
        input.operationId,
        input.ops,
        input.relayout,
      );
      if (!ops.length) throw new ProjectError(400, "INVALID_CANVAS_OP");
      return service.mutate({ projectId: actor.projectId, actor }, id, {
        kind: "ops",
        input: contract.batch.parse({
          operationId: input.operationId,
          baseRevision: input.baseRevision,
          ops,
        }),
        agent: { fingerprint, epoch: canvas.visibilityEpoch },
      });
    },
    list(scope: Scope, query: z.infer<typeof listQuery>) {
      return db.transaction(async (tx) => {
        await member(tx, scope);
        return tx
          .select({
            id: c.id,
            title: c.title,
            visibility: c.visibility,
            version: c.version,
            editorName: user.name,
            editorKind: user.principalKind,
          })
          .from(c)
          .innerJoin(user, eq(user.id, c.updatedBy))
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
          .select({
            canvas: c,
            state: states,
            editorName: user.name,
            editorKind: user.principalKind,
          })
          .from(c)
          .innerJoin(user, eq(user.id, c.updatedBy))
          .innerJoin(states, whereState(scope.projectId, id))
          .where(liveCanvas(scope.projectId, id));
        if (!row) throw unavailable();
        return {
          canvas: {
            ...row.canvas,
            editorName: row.editorName,
            editorKind: row.editorKind,
          },
          scene: native(row.state),
        };
      });
    },
    async mutate(scope: WriteScope, id: string | null, change: Change) {
      const { projectId, actor } = scope;
      const { operationId } = change.input;
      const result = await db.transaction(async (tx) => {
        if (actor.kind === "agent") {
          if (
            actor.projectId !== projectId ||
            !change.agent ||
            (change.kind !== "create" && change.kind !== "ops")
          )
            throw unavailable();
          await guardAgentWrite(tx, actor);
        } else {
          await member(tx, { actor, projectId });
        }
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
        if (
          actor.kind === "agent" &&
          canvas &&
          (canvas.visibility !== "ai_enabled" ||
            (change.agent?.epoch !== undefined &&
              canvas.visibilityEpoch !== change.agent.epoch))
        )
          throw unavailable();
        const digest = change.agent?.fingerprint ?? digestChange([id, change]);
        if (prior) {
          if (prior.fingerprint !== digest) {
            if (actor.kind === "agent")
              throw new ProjectError(409, "CANVAS_OPERATION_CONFLICT");
            throw conflict();
          }
          return prior.receipt;
        }
        const now = new Date();
        let action: string = change.kind;
        let revision: number | undefined;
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
          const initial = change.agent?.initial?.length
            ? contract.checkedBatch(
                contract.emptyScene(),
                contract.batch.parse({
                  operationId,
                  baseRevision: 0,
                  ops: change.agent.initial,
                }),
              ).scene
            : contract.emptyScene();
          if (actor.kind === "agent") revision = initial.revision;
          await tx.insert(states).values({
            projectId,
            canvasId: canvas!.id,
            body: { order: initial.order, elements: initial.elements },
            revision: initial.revision,
            schemaVersion: contract.SCENE_VERSION,
          });
        }
        if (!canvas) throw unavailable();
        const canvasId = canvas.id;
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
            throw conflict(actor.kind === "agent" ? row?.revision : undefined);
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
          if (actor.kind === "human")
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
  return service;
}
