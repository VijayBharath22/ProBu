import { and, eq, isNull } from "drizzle-orm";
import { documents, projectMemberships } from "../db/schema/index.js";
import { ProjectError, type HumanActor } from "../projects/service.js";
import type { createDatabase } from "../db/client.js";

type Database = ReturnType<typeof createDatabase>["db"];
export type DocumentTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];

export const documentUnavailable = () =>
  new ProjectError(404, "DOCUMENT_UNAVAILABLE");
export const folderUnavailable = () =>
  new ProjectError(404, "FOLDER_UNAVAILABLE");

export const liveDocument = (projectId: string, documentId: string) =>
  and(
    eq(documents.projectId, projectId),
    eq(documents.id, documentId),
    isNull(documents.deletedAt),
  );

export async function requireDocumentMembership(
  tx: DocumentTransaction,
  actor: HumanActor,
  projectId: string,
  unavailable = documentUnavailable,
) {
  if (actor.kind !== "human") throw unavailable();
  const [membership] = await tx
    .select({ user: projectMemberships.userId })
    .from(projectMemberships)
    .where(
      and(
        eq(projectMemberships.projectId, projectId),
        eq(projectMemberships.userId, actor.id),
      ),
    )
    .for("share");
  if (!membership) throw unavailable();
}

/** Content eligibility only. Future callers must also authorize their own actor and epoch. */
export async function aiEligibleDocument(
  db: Database,
  projectId: string,
  documentId: string,
) {
  const [eligible] = await db
    .select({ id: documents.id, visibilityEpoch: documents.visibilityEpoch })
    .from(documents)
    .where(
      and(
        liveDocument(projectId, documentId),
        eq(documents.visibility, "ai_enabled"),
      ),
    );
  return eligible ?? null;
}
