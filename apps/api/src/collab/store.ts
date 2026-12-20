import { guardAgentWrite, type AgentActor } from "../agents/guard.js";
import { ProjectError } from "../http/project-error.js";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import * as Y from "yjs";
import {
  documentActivity,
  documents,
  documentStates,
} from "../db/schema/index.js";
import { syncDocumentFileReferences } from "../files/document-bindings.js";
import { documentUnavailable, liveDocument } from "../documents/policy.js";
import type { DocumentTransaction } from "../documents/policy.js";
import type { Database, DocumentIdentity } from "./auth.js";

export const snapshotDigest = (doc: Y.Doc) =>
  createHash("sha256")
    .update(Y.encodeSnapshot(Y.snapshot(doc)))
    .digest("hex");

export async function loadDocumentSnapshot(
  db: Database,
  { projectId, documentId }: Pick<DocumentIdentity, "projectId" | "documentId">,
) {
  const [row] = await db
    .select({
      state: documentStates.state,
      revision: documentStates.revision,
      schemaVersion: documentStates.schemaVersion,
    })
    .from(documentStates)
    .innerJoin(
      documents,
      and(
        liveDocument(projectId, documentId),
        eq(documents.id, documentStates.documentId),
        eq(documents.projectId, documentStates.projectId),
      ),
    );
  return row;
}

export async function storeDocumentSnapshot(
  db: Database,
  { projectId, documentId, userId }: DocumentIdentity,
  expected: bigint,
  schemaVersion: number,
  state: Uint8Array,
  changedReferences?: ReadonlySet<string>,
) {
  async function snapshotWrite(executor: Database | DocumentTransaction) {
    const {
      rows: [row],
    } = await executor.execute<{ live: boolean; revision: string | null }>(sql`
      with live as materialized (
        select id from documents
        where id = ${documentId} and project_id = ${projectId} and deleted_at is null
        for no key update
      ), saved as (
        update document_states s
        set state = ${Buffer.from(state)}, revision = s.revision + 1,
          last_editor_id = ${userId}, updated_at = clock_timestamp()
        from live d
        where s.document_id = d.id and s.project_id = ${projectId}
          and s.revision = ${expected.toString()}::bigint and s.schema_version = ${schemaVersion}
        returning s.revision
      ), activity as (
        insert into document_activity (project_id, subject_kind, subject_id, action, actor_id)
        select ${projectId}::uuid, 'document', ${documentId}::uuid, 'document_edited', ${userId}
        from saved
        where coalesce((
          select actor_id <> ${userId} or occurred_at <= clock_timestamp() - interval '30 minutes'
          from document_activity
          where project_id = ${projectId} and subject_id = ${documentId} and action = 'document_edited'
          order by occurred_at desc limit 1
        ), true)
      )
      select exists (select 1 from live) as live, (select revision from saved) as revision
    `);
    return row!;
  }
  const result = changedReferences
    ? await db.transaction(async (tx) => {
        const written = await snapshotWrite(tx);
        if (written.revision !== null)
          await syncDocumentFileReferences(
            tx,
            projectId,
            documentId,
            changedReferences,
          );
        return written;
      })
    : await snapshotWrite(db);
  if (result.revision !== null)
    return { outcome: "saved", revision: BigInt(result.revision) } as const;
  if (!result.live) return { outcome: "deleted" } as const;
  const current = await loadDocumentSnapshot(db, { projectId, documentId });
  if (!current) return { outcome: "deleted" } as const;
  if (current.schemaVersion !== schemaVersion)
    throw new Error("Document snapshot schema changed");
  return { outcome: "conflict", ...current } as const;
}

function validDocumentShape(body: Y.XmlFragment) {
  let count = 0;
  const levels = [{ children: body.toArray(), depth: 1 }];
  while (levels.length) {
    const { children, depth } = levels.pop()!;
    count += children.length;
    if (count > 60_000 || depth > 80) return false;
    for (const child of children) {
      if (child instanceof Y.XmlText) continue;
      if (!(child instanceof Y.XmlElement) || child.nodeName.length > 64)
        return false;
      if (
        ["image", "documentAttachment"].includes(child.nodeName) &&
        Object.keys(child.getAttributes()).some((name) => name !== "fileId")
      )
        return false;
      if (child.length)
        levels.push({ children: child.toArray(), depth: depth + 1 });
    }
  }
  return true;
}

export function mergeCheckedSnapshot(
  snapshot: Uint8Array,
  update: Uint8Array,
  maxBytes: number,
) {
  const scratch = new Y.Doc();
  try {
    const body = scratch.getXmlFragment("body");
    Y.applyUpdate(scratch, snapshot);
    Y.applyUpdate(scratch, update);
    if (
      scratch.store.pendingStructs ||
      scratch.store.pendingDs ||
      [...scratch.share.keys()].some((key) => key !== "body") ||
      !validDocumentShape(body)
    )
      return null;
    const merged = Y.encodeStateAsUpdate(scratch);
    return merged.byteLength <= maxBytes ? merged : null;
  } finally {
    scratch.destroy();
  }
}

export async function loadAgentDocument(
  db: Database,
  projectId: string,
  documentId: string,
) {
  const [row] = await db
    .select({
      state: documentStates.state,
      revision: documentStates.revision,
      schemaVersion: documentStates.schemaVersion,
      epoch: documents.visibilityEpoch,
    })
    .from(documents)
    .innerJoin(
      documentStates,
      and(
        eq(documentStates.projectId, documents.projectId),
        eq(documentStates.documentId, documents.id),
      ),
    )
    .where(
      and(
        liveDocument(projectId, documentId),
        eq(documents.visibility, "ai_enabled"),
      ),
    );
  return row;
}

export async function saveAgentDocument(
  db: Database | DocumentTransaction,
  actor: AgentActor,
  documentId: string,
  input: {
    operationId: string;
    fingerprint: string;
    epoch: number;
    revision: bigint;
    schemaVersion: number;
    state?: Uint8Array;
  },
) {
  const { projectId, id: actorId } = actor;
  return db.transaction(async (tx) => {
    await guardAgentWrite(tx, actor);
    const key = `doc-op:${projectId}:${actorId}:${input.operationId}`;
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
    );
    const [visible] = await tx
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(
          liveDocument(projectId, documentId),
          eq(documents.visibility, "ai_enabled"),
          eq(documents.visibilityEpoch, input.epoch),
        ),
      )
      .for("no key update");
    if (!visible) throw documentUnavailable();
    const [prior] = await tx
      .select({
        fingerprint: documentActivity.fingerprint,
        revision: sql<string | null>`${documentActivity.details}->>'revision'`,
      })
      .from(documentActivity)
      .where(
        and(
          eq(documentActivity.projectId, projectId),
          eq(documentActivity.actorId, actorId),
          eq(documentActivity.operationId, input.operationId),
        ),
      );
    if (prior) {
      if (prior.fingerprint !== input.fingerprint || prior.revision === null)
        throw new ProjectError(409, "DOCUMENT_OPERATION_CONFLICT");
      return { outcome: "replayed", revision: BigInt(prior.revision) } as const;
    }
    if (!input.state) return { outcome: "new" } as const;
    const [written] = await tx
      .update(documentStates)
      .set({
        state: Buffer.from(input.state),
        revision: sql`${documentStates.revision} + 1`,
        lastEditorId: actorId,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(documentStates.documentId, documentId),
          eq(documentStates.projectId, projectId),
          eq(documentStates.revision, input.revision),
          eq(documentStates.schemaVersion, input.schemaVersion),
        ),
      )
      .returning({ revision: documentStates.revision });
    if (!written) return { outcome: "conflict" } as const;
    await tx.insert(documentActivity).values({
      projectId,
      actorId,
      subjectKind: "document",
      subjectId: documentId,
      action: "document_edited",
      operationId: input.operationId,
      fingerprint: input.fingerprint,
      details: { revision: written.revision.toString() },
    });
    return { outcome: "saved", revision: written.revision } as const;
  });
}
