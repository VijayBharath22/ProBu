import { ProjectError } from "../projects/service.js";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { chatScope, chatUnavailable } from "../chat/policy.js";
import {
  canvases,
  canvasFileBindings,
  chatConversations,
  chatFileBindings,
  chatMessages,
  documentFileBindings,
  documents,
  projectMemberships,
  session,
  storedFiles,
} from "../db/schema/index.js";
import { documentUnavailable, liveDocument } from "../documents/policy.js";
import type { Database, Transaction } from "../tasks/provision.js";

export type FileHuman = {
  kind: "human";
  id: string;
  sessionId: string;
  expiresAt: Date;
};
export type FileScope = { projectId: string } & (
  { room: string } | { documentId: string } | { canvasId: string }
);
type Reader = Database | Transaction;

export const scopeUnavailable = (scope: FileScope) =>
  "canvasId" in scope
    ? new ProjectError(404, "CANVAS_UNAVAILABLE")
    : "documentId" in scope
      ? documentUnavailable()
      : chatUnavailable();

export function permitted(
  reader: Reader,
  actor: FileHuman,
  scope: FileScope,
  lock = false,
) {
  if (actor.kind !== "human") throw scopeUnavailable(scope);
  if ("canvasId" in scope) {
    const query = reader
      .select({ id: canvases.id })
      .from(canvases)
      .innerJoin(
        projectMemberships,
        and(
          eq(projectMemberships.projectId, canvases.projectId),
          eq(projectMemberships.userId, actor.id),
        ),
      )
      .innerJoin(
        session,
        and(
          eq(session.id, actor.sessionId),
          eq(session.userId, actor.id),
          gt(session.expiresAt, sql`clock_timestamp()`),
        ),
      )
      .where(
        and(
          eq(canvases.projectId, scope.projectId),
          eq(canvases.id, scope.canvasId),
          isNull(canvases.deletedAt),
        ),
      );
    return lock
      ? query.for("share", { of: [canvases, session, projectMemberships] })
      : query;
  }
  if ("documentId" in scope) {
    const query = reader
      .select({ id: documents.id })
      .from(documents)
      .innerJoin(
        projectMemberships,
        and(
          eq(projectMemberships.projectId, documents.projectId),
          eq(projectMemberships.userId, actor.id),
        ),
      )
      .innerJoin(
        session,
        and(
          eq(session.id, actor.sessionId),
          eq(session.userId, actor.id),
          gt(session.expiresAt, sql`clock_timestamp()`),
        ),
      )
      .where(liveDocument(scope.projectId, scope.documentId));
    return lock
      ? query.for("share", { of: [documents, session, projectMemberships] })
      : query;
  }
  const query = reader
    .select({ id: chatConversations.id })
    .from(chatConversations)
    .innerJoin(
      session,
      and(
        eq(session.id, actor.sessionId),
        eq(session.userId, actor.id),
        gt(session.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .where(
      and(
        eq(chatConversations.id, scope.room),
        chatScope(reader, actor, scope.projectId),
      ),
    );
  return lock ? query.for("share", { of: session }) : query;
}

export function boundFiles(reader: Reader, scope: FileScope) {
  if ("canvasId" in scope)
    return reader
      .select({ id: canvasFileBindings.fileId })
      .from(canvasFileBindings)
      .where(
        and(
          eq(canvasFileBindings.projectId, scope.projectId),
          eq(canvasFileBindings.canvasId, scope.canvasId),
        ),
      );
  if ("documentId" in scope)
    return reader
      .select({ id: documentFileBindings.fileId })
      .from(documentFileBindings)
      .where(
        and(
          eq(documentFileBindings.projectId, scope.projectId),
          eq(documentFileBindings.documentId, scope.documentId),
        ),
      );
  return reader
    .select({ id: chatFileBindings.fileId })
    .from(chatFileBindings)
    .where(
      and(
        eq(chatFileBindings.projectId, scope.projectId),
        eq(chatFileBindings.conversationId, scope.room),
      ),
    );
}

export function committedBinding(
  reader: Reader,
  fileId: string | typeof storedFiles.id,
) {
  return sql<boolean>`exists (${reader
    .select({ id: chatFileBindings.fileId })
    .from(chatFileBindings)
    .where(
      and(
        eq(chatFileBindings.fileId, fileId),
        sql`${chatFileBindings.messageId} is not null`,
      ),
    )})
    or exists (${reader
      .select({ id: documentFileBindings.fileId })
      .from(documentFileBindings)
      .where(
        and(
          eq(documentFileBindings.fileId, fileId),
          sql`(${documentFileBindings.referenced} or ${documentFileBindings.unreferencedSince} is not null)`,
        ),
      )}) or exists (${reader
      .select({ id: canvasFileBindings.fileId })
      .from(canvasFileBindings)
      .where(
        and(
          eq(canvasFileBindings.fileId, fileId),
          sql`(${canvasFileBindings.referenced} or ${canvasFileBindings.unreferencedSince} is not null)`,
        ),
      )})`;
}

export async function bindFile(
  tx: Transaction,
  scope: FileScope,
  fileId: string,
) {
  if ("canvasId" in scope) {
    await tx.insert(canvasFileBindings).values({ fileId, ...scope });
    return;
  }
  if ("documentId" in scope) {
    await tx.insert(documentFileBindings).values({ fileId, ...scope });
    return;
  }
  await tx.insert(chatFileBindings).values({
    fileId,
    projectId: scope.projectId,
    conversationId: scope.room,
  });
}

export function downloadableFile(
  reader: Reader,
  actor: FileHuman,
  scope: FileScope,
  message: string | null,
  id: string,
) {
  if (!("room" in scope)) {
    return reader
      .select({ file: storedFiles })
      .from(storedFiles)
      .where(
        and(
          eq(storedFiles.id, id),
          eq(storedFiles.projectId, scope.projectId),
          sql`${storedFiles.state} in ('ready', 'attached')`,
          sql`${storedFiles.id} in (${boundFiles(reader, scope)})`,
          sql`exists (${permitted(reader, actor, scope)})`,
        ),
      );
  }
  if (!message) throw scopeUnavailable(scope);
  return reader
    .select({ file: storedFiles })
    .from(storedFiles)
    .innerJoin(chatFileBindings, eq(chatFileBindings.fileId, storedFiles.id))
    .innerJoin(chatMessages, eq(chatMessages.id, chatFileBindings.messageId))
    .where(
      and(
        eq(storedFiles.id, id),
        eq(storedFiles.projectId, scope.projectId),
        eq(chatFileBindings.conversationId, scope.room),
        eq(chatMessages.id, message),
        isNull(chatMessages.deletedAt),
        eq(storedFiles.state, "attached"),
        sql`exists (${permitted(reader, actor, scope)})`,
      ),
    );
}
