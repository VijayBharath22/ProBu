import { guardAgentWrite, type AgentActor } from "../agents/guard.js";
import { initialDocument } from "./agent-blocks.js";
import { createHash } from "node:crypto";
import {
  documentDetailSchema,
  documentLimits,
  documentSchemaVersion,
  documentSearchResultsSchema,
  documentsTreeSchema,
  type createDocumentFolderSchema,
  type createDocumentSchema,
  type deleteDocumentSchema,
  type DocumentReceipt,
  type ProjectInvalidation,
  type setDocumentVisibilitySchema,
  type updateDocumentFolderSchema,
  type updateDocumentSchema,
} from "@probu/contracts";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { createDatabase } from "../db/client.js";
import {
  documentActivity,
  documentFolders,
  documentSearchContent,
  documentStates,
  documents,
} from "../db/schema/index.js";
import { ProjectError, type HumanActor } from "../projects/service.js";
import {
  documentUnavailable,
  folderUnavailable,
  liveDocument,
  requireDocumentMembership,
  type DocumentTransaction,
} from "./policy.js";

import { extractDocument, searchDocumentContent } from "./projection.js";

type Database = ReturnType<typeof createDatabase>["db"];
type Folder = typeof documentFolders.$inferSelect;
type Action = typeof documentActivity.$inferInsert.action;
type Scope = { actor: HumanActor; projectId: string };
type CreateScope = { actor: HumanActor | AgentActor; projectId: string };
type Versioned = z.infer<typeof deleteDocumentSchema>;
type MutationReceipt = DocumentReceipt & { visibilityEpoch?: number };
type Change = {
  receipt: MutationReceipt;
  action: Action;
  details?: Record<string, string | number | null>;
  changed?: boolean;
};

const conflict = (code: string): never => {
  throw new ProjectError(409, code);
};
function checkVersion(actual: number, expected: number, folder = false) {
  if (actual !== expected)
    conflict(folder ? "FOLDER_VERSION_CONFLICT" : "DOCUMENT_VERSION_CONFLICT");
}

async function advisoryLock(tx: DocumentTransaction, key: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
  );
}

function folderDepth(
  folders: Folder[],
  parentId: string | null,
  moving?: string,
) {
  const parents = new Map(
    folders.map((folder) => [folder.id, folder.parentId]),
  );
  let depth = 0;
  while (parentId !== null) {
    if (parentId === moving) conflict("FOLDER_CYCLE");
    const next = parents.get(parentId);
    if (next === undefined) throw folderUnavailable();
    depth++;
    parentId = next;
  }
  return depth;
}

const metadataJson = sql`jsonb_build_object(
  'id', d.id, 'folderId', d.folder_id, 'title', d.title, 'visibility', d.visibility,
  'visibilityEpoch', d.visibility_epoch, 'version', d.version,
  'editedAt', case when s.last_editor_id is not null
    then to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') end,
  'editedBy', s.last_editor_id, 'createdBy', d.created_by,
  'editorName', editor.name, 'editorKind', editor.principal_kind
)`;

export function documentService(
  db: Database,
  options: {
    filesEnabled?: boolean;
    maxDocumentBytes?: number;
    collaborationEnabled?: boolean;
    publish?: (event: ProjectInvalidation) => void;
    closeDocument?: (documentId: string) => void;
  } = {},
) {
  const folders = documentFolders;
  const limits = {
    folders: documentLimits.folders,
    documents: documentLimits.documents,
    depth: documentLimits.depth,
  };

  async function mutate(
    { actor, projectId }: CreateScope,
    kind: "folder" | "document",
    subjectId: string | null,
    intent: string,
    input: { operationId: string },
    touchesTree: boolean,
    work: (tx: DocumentTransaction) => Promise<Change>,
  ) {
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([kind, subjectId, intent, input]))
      .digest("hex");
    return db
      .transaction(async (tx) => {
        if (actor.kind === "agent") {
          if (
            actor.projectId !== projectId ||
            kind !== "document" ||
            intent !== "create"
          )
            throw documentUnavailable();
          await guardAgentWrite(tx, actor);
        } else {
          await requireDocumentMembership(
            tx,
            actor,
            projectId,
            kind === "folder" ? folderUnavailable : documentUnavailable,
          );
        }
        await advisoryLock(
          tx,
          `doc-op:${projectId}:${actor.id}:${input.operationId}`,
        );
        const [previous] = await tx
          .select()
          .from(documentActivity)
          .where(
            and(
              eq(documentActivity.projectId, projectId),
              eq(documentActivity.actorId, actor.id),
              eq(documentActivity.operationId, input.operationId),
            ),
          );
        if (previous) {
          if (previous.fingerprint !== fingerprint)
            conflict("DOCUMENT_OPERATION_CONFLICT");
          if (actor.kind === "agent") {
            const [visible] = await tx
              .select({ id: documents.id })
              .from(documents)
              .where(
                and(
                  liveDocument(projectId, previous.subjectId),
                  eq(documents.visibility, "ai_enabled"),
                ),
              )
              .for("share");
            if (!visible) throw documentUnavailable();
          }
          const receipt: MutationReceipt = {
            id: previous.subjectId,
            version: Number(previous.details.version),
          };
          if (typeof previous.details.visibilityEpoch === "number")
            receipt.visibilityEpoch = previous.details.visibilityEpoch;
          return { receipt, changed: false };
        }
        if (touchesTree) await advisoryLock(tx, `doc-tree:${projectId}`);
        const { receipt, action, details, changed = true } = await work(tx);
        await tx.insert(documentActivity).values({
          projectId,
          actorId: actor.id,
          subjectId: receipt.id,
          subjectKind: kind,
          action,
          operationId: input.operationId,
          fingerprint,
          details: {
            ...details,
            version: receipt.version,
            ...(receipt.visibilityEpoch === undefined
              ? {}
              : { visibilityEpoch: receipt.visibilityEpoch }),
            ...(changed ? {} : { changed: 0 }),
          },
        });
        return { receipt, changed };
      })
      .then(({ receipt, changed }) => {
        if (changed && intent === "delete" && kind === "document")
          options.closeDocument?.(receipt.id);
        if (changed) options.publish?.({ projectId, domain: "documents" });
        return receipt;
      });
  }

  function folderRows(tx: DocumentTransaction, projectId: string) {
    return tx.select().from(folders).where(eq(folders.projectId, projectId));
  }

  async function requireFolder(
    tx: DocumentTransaction,
    projectId: string,
    folderId: string | null,
  ) {
    if (folderId === null) return;
    const [folder] = await tx
      .select({ id: folders.id })
      .from(folders)
      .where(and(eq(folders.projectId, projectId), eq(folders.id, folderId)));
    if (!folder) throw folderUnavailable();
  }

  async function lockDocument(
    tx: DocumentTransaction,
    projectId: string,
    id: string,
    version: number,
  ) {
    const [doc] = await tx
      .select()
      .from(documents)
      .where(liveDocument(projectId, id))
      .for("update");
    if (!doc) throw documentUnavailable();
    checkVersion(doc.version, version);
    return doc;
  }

  return {
    async search(
      { actor, projectId }: Scope,
      query: { q: string; limit: number },
    ) {
      if (actor.kind !== "human") throw documentUnavailable();
      const row = await searchDocumentContent(
        db,
        projectId,
        actor.id,
        query.q,
        query.limit,
      );
      if (!row) throw documentUnavailable();
      return documentSearchResultsSchema.parse(row.results);
    },
    async tree({ actor, projectId }: Scope) {
      if (actor.kind !== "human") throw documentUnavailable();
      const {
        rows: [row],
      } = await db.execute<{ folders: unknown; documents: unknown }>(sql`
        select coalesce((
          select jsonb_agg(jsonb_build_object('id', f.id, 'parentId', f.parent_id, 'name', f.name, 'version', f.version)
            order by lower(f.name), f.id)
          from document_folders f where f.project_id = m.project_id
        ), '[]') as folders, coalesce((
          select jsonb_agg(${metadataJson} order by lower(d.title), d.id)
          from documents d
          join document_states s on s.project_id = d.project_id and s.document_id = d.id
          left join "user" editor on editor.id = s.last_editor_id
          where d.project_id = m.project_id and d.deleted_at is null
        ), '[]') as documents
        from project_memberships m where m.project_id = ${projectId} and m.user_id = ${actor.id}
      `);
      if (!row) throw documentUnavailable();
      return documentsTreeSchema.parse({ ...row, limits });
    },

    async detail({ actor, projectId }: Scope, id: string) {
      if (actor.kind !== "human") throw documentUnavailable();
      const {
        rows: [row],
      } = await db.execute<{
        metadata: Record<string, unknown>;
        path: unknown;
        schema_version: number;
      }>(sql`
        with recursive selected as (
          select d.* from documents d join project_memberships m on m.project_id = d.project_id
          where m.user_id = ${actor.id} and d.project_id = ${projectId} and d.id = ${id} and d.deleted_at is null
        ), parents as (
          select f.id, f.parent_id, f.name, 1 as depth
          from document_folders f join selected d on f.project_id = d.project_id and f.id = d.folder_id
          union all
          select f.id, f.parent_id, f.name, p.depth + 1
          from document_folders f join parents p on f.id = p.parent_id
          where f.project_id = ${projectId} and p.depth < ${limits.depth}
        )
        select ${metadataJson} as metadata, s.schema_version,
          coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by depth desc) from parents), '[]') as path
        from selected d join document_states s on s.project_id = d.project_id and s.document_id = d.id
        left join "user" editor on editor.id = s.last_editor_id
      `);
      if (!row) throw documentUnavailable();
      return documentDetailSchema.parse({
        ...row.metadata,
        folderPath: row.path,
        collab: {
          enabled: options.collaborationEnabled ?? false,
          schemaVersion: row.schema_version,
          maxBytes: options.maxDocumentBytes ?? documentLimits.snapshotBytes,
        },
        files: {
          enabled: options.filesEnabled ?? false,
          maxFiles: documentLimits.attachments,
        },
      });
    },

    create(
      scope: CreateScope,
      input: z.infer<typeof createDocumentSchema> & { markdown?: string },
    ) {
      if (scope.actor.kind === "agent" && input.visibility !== "ai_enabled")
        throw documentUnavailable();
      const initial =
        scope.actor.kind === "agent"
          ? initialDocument(input.markdown ?? "", input.title)
          : undefined;
      if (
        initial &&
        initial.byteLength >
          (options.maxDocumentBytes ?? documentLimits.snapshotBytes)
      )
        throw new ProjectError(413, "DOCUMENT_SIZE");
      const projection = initial ? extractDocument(initial) : undefined;
      return mutate(
        scope,
        "document",
        null,
        "create",
        input,
        true,
        async (tx) => {
          if (scope.actor.kind === "agent" && input.folderId) {
            const [sharedFolder] = await tx
              .select({ id: documents.id })
              .from(documents)
              .where(
                and(
                  eq(documents.projectId, scope.projectId),
                  eq(documents.folderId, input.folderId),
                  isNull(documents.deletedAt),
                  eq(documents.visibility, "ai_enabled"),
                ),
              )
              .limit(1);
            if (!sharedFolder) throw folderUnavailable();
          }
          await requireFolder(tx, scope.projectId, input.folderId);
          const count = await tx.$count(
            documents,
            and(
              eq(documents.projectId, scope.projectId),
              isNull(documents.deletedAt),
            ),
          );
          if (count >= limits.documents) conflict("DOCUMENT_LIMIT");
          const [doc] = await tx
            .insert(documents)
            .values({
              projectId: scope.projectId,
              createdBy: scope.actor.id,
              folderId: input.folderId,
              title: input.title,
              visibility: input.visibility,
            })
            .returning({ id: documents.id, version: documents.version });
          await tx.insert(documentStates).values({
            documentId: doc!.id,
            projectId: scope.projectId,
            schemaVersion: documentSchemaVersion,
            ...(initial && {
              state: Buffer.from(initial),
              revision: 1n,
              lastEditorId: scope.actor.id,
            }),
          });
          if (projection)
            await tx.insert(documentSearchContent).values({
              projectId: scope.projectId,
              documentId: doc!.id,
              sourceRevision: 1n,
              bodyText: projection.text,
              truncated: projection.truncated,
            });
          return {
            receipt: doc!,
            action: "document_created",
            details: { folderId: input.folderId, visibility: input.visibility },
          };
        },
      );
    },

    update(
      scope: Scope,
      id: string,
      input: z.infer<typeof updateDocumentSchema>,
    ) {
      return mutate(
        scope,
        "document",
        id,
        "update",
        input,
        input.folderId !== undefined,
        async (tx) => {
          const doc = await lockDocument(
            tx,
            scope.projectId,
            id,
            input.version,
          );
          const folderId =
            input.folderId === undefined ? doc.folderId : input.folderId;
          const title = input.title ?? doc.title;
          const moved = folderId !== doc.folderId;
          const changed = moved || title !== doc.title;
          if (moved) await requireFolder(tx, scope.projectId, folderId);
          if (changed)
            await tx
              .update(documents)
              .set({
                title,
                folderId,
                version: doc.version + 1,
                updatedAt: new Date(),
              })
              .where(liveDocument(scope.projectId, id));
          return {
            receipt: { id, version: doc.version + Number(changed) },
            action: moved ? "document_moved" : "document_renamed",
            changed,
            details: moved ? { folderId } : undefined,
          };
        },
      );
    },

    visibility(
      scope: Scope,
      id: string,
      input: z.infer<typeof setDocumentVisibilitySchema>,
    ) {
      return mutate(
        scope,
        "document",
        id,
        "visibility",
        input,
        false,
        async (tx) => {
          const doc = await lockDocument(
            tx,
            scope.projectId,
            id,
            input.version,
          );
          const changed = input.visibility !== doc.visibility;
          if (
            changed &&
            input.visibility === "ai_enabled" &&
            input.confirm !== true
          )
            conflict("DOCUMENT_VISIBILITY_CONFIRMATION_REQUIRED");
          const receipt = {
            id,
            version: doc.version + Number(changed),
            visibilityEpoch: doc.visibilityEpoch + Number(changed),
          };
          if (changed)
            await tx
              .update(documents)
              .set({
                visibility: input.visibility,
                visibilityEpoch: receipt.visibilityEpoch,
                version: receipt.version,
                updatedAt: new Date(),
              })
              .where(liveDocument(scope.projectId, id));
          return {
            receipt,
            action: "document_visibility_changed",
            changed,
            details: { from: doc.visibility, to: input.visibility },
          };
        },
      );
    },

    remove(scope: Scope, id: string, input: Versioned) {
      return mutate(
        scope,
        "document",
        id,
        "delete",
        input,
        true,
        async (tx) => {
          const doc = await lockDocument(
            tx,
            scope.projectId,
            id,
            input.version,
          );
          const now = new Date();
          await tx
            .update(documents)
            .set({
              version: doc.version + 1,
              updatedAt: now,
              deletedAt: now,
              deletedBy: scope.actor.id,
              purgeAfter: new Date(now.getTime() + 30 * 86400_000),
              folderId: null,
              visibilityEpoch: doc.visibilityEpoch + 1,
            })
            .where(liveDocument(scope.projectId, id));
          await tx
            .delete(documentSearchContent)
            .where(
              and(
                eq(documentSearchContent.projectId, scope.projectId),
                eq(documentSearchContent.documentId, id),
              ),
            );
          return {
            receipt: { id, version: doc.version + 1 },
            action: "document_deleted",
            details: { folderId: doc.folderId },
          };
        },
      );
    },

    createFolder(
      scope: Scope,
      input: z.infer<typeof createDocumentFolderSchema>,
    ) {
      return mutate(
        scope,
        "folder",
        null,
        "create",
        input,
        true,
        async (tx) => {
          const rows = await folderRows(tx, scope.projectId);
          if (rows.length >= limits.folders) conflict("FOLDER_LIMIT");
          if (folderDepth(rows, input.parentId) + 1 > limits.depth)
            conflict("FOLDER_DEPTH_LIMIT");
          const [receipt] = await tx
            .insert(folders)
            .values({
              projectId: scope.projectId,
              createdBy: scope.actor.id,
              name: input.name,
              parentId: input.parentId,
            })
            .returning({ id: folders.id, version: folders.version });
          return {
            receipt: receipt!,
            action: "folder_created",
            details: { parentId: input.parentId },
          };
        },
      );
    },

    updateFolder(
      scope: Scope,
      id: string,
      input: z.infer<typeof updateDocumentFolderSchema>,
    ) {
      return mutate(scope, "folder", id, "update", input, true, async (tx) => {
        const rows = await folderRows(tx, scope.projectId);
        const folder = rows.find((row) => row.id === id);
        if (!folder) throw folderUnavailable();
        checkVersion(folder.version, input.version, true);
        const parentId =
          input.parentId === undefined ? folder.parentId : input.parentId;
        const name = input.name ?? folder.name;
        const moved = parentId !== folder.parentId;
        const changed = moved || name !== folder.name;
        if (moved) {
          const updated = rows.map((row) =>
            row.id === id ? { ...row, parentId } : row,
          );
          folderDepth(rows, parentId, id);
          for (const row of updated)
            if (folderDepth(updated, row.parentId) + 1 > limits.depth)
              conflict("FOLDER_DEPTH_LIMIT");
        }
        const version = folder.version + Number(changed);
        if (changed)
          await tx
            .update(folders)
            .set({ parentId, name, version, updatedAt: new Date() })
            .where(
              and(eq(folders.projectId, scope.projectId), eq(folders.id, id)),
            );
        return {
          receipt: { id, version },
          action: moved ? "folder_moved" : "folder_renamed",
          changed,
          details: moved ? { parentId } : undefined,
        };
      });
    },

    removeFolder(scope: Scope, id: string, input: Versioned) {
      return mutate(scope, "folder", id, "delete", input, true, async (tx) => {
        const rows = await folderRows(tx, scope.projectId);
        const folder = rows.find((row) => row.id === id);
        if (!folder) throw folderUnavailable();
        checkVersion(folder.version, input.version, true);
        if (
          rows.some((row) => row.parentId === id) ||
          (await tx.$count(
            documents,
            and(
              eq(documents.projectId, scope.projectId),
              eq(documents.folderId, id),
              isNull(documents.deletedAt),
            ),
          ))
        )
          conflict("FOLDER_NOT_EMPTY");
        await tx
          .delete(folders)
          .where(
            and(eq(folders.projectId, scope.projectId), eq(folders.id, id)),
          );
        return {
          receipt: { id, version: folder.version + 1 },
          action: "folder_deleted",
        };
      });
    },
  };
}
