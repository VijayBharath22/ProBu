import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import type { createHumanAuth } from "../auth/service.js";
import type { createDatabase } from "../db/client.js";
import {
  documents,
  documentStates,
  projectMemberships,
  session,
} from "../db/schema/index.js";

export type Database = ReturnType<typeof createDatabase>["db"];
export type UpgradeIdentity = {
  userId: string;
  sessionId: string;
  expiresAt: Date;
};
export type DocumentIdentity = UpgradeIdentity & {
  projectId: string;
  documentId: string;
};

export async function readUpgradeIdentity(
  auth: ReturnType<typeof createHumanAuth>,
  headers: Headers,
): Promise<UpgradeIdentity | null> {
  const current = await auth.api.getSession({
    headers,
    query: { disableRefresh: true, disableCookieCache: true },
  });
  return (
    current && {
      userId: current.user.id,
      sessionId: current.session.id,
      expiresAt: new Date(current.session.expiresAt),
    }
  );
}

export async function authorizeDocument(
  db: Database,
  identity: UpgradeIdentity,
  documentId: string,
) {
  const [allowed] = await db
    .select({
      projectId: documents.projectId,
      schemaVersion: documentStates.schemaVersion,
      expiresAt: session.expiresAt,
    })
    .from(documents)
    .innerJoin(
      documentStates,
      and(
        eq(documentStates.projectId, documents.projectId),
        eq(documentStates.documentId, documents.id),
      ),
    )
    .innerJoin(
      projectMemberships,
      and(
        eq(projectMemberships.projectId, documents.projectId),
        eq(projectMemberships.userId, identity.userId),
      ),
    )
    .innerJoin(
      session,
      and(
        eq(session.id, identity.sessionId),
        eq(session.userId, identity.userId),
        gt(session.expiresAt, new Date()),
      ),
    )
    .where(and(eq(documents.id, documentId), isNull(documents.deletedAt)));
  return allowed;
}

export async function allowedDocuments(
  db: Database,
  identities: DocumentIdentity[],
) {
  if (!identities.length) return new Set<string>();
  const rows = await db
    .select({
      sessionId: session.id,
      projectId: documents.projectId,
      documentId: documents.id,
    })
    .from(documents)
    .innerJoin(
      projectMemberships,
      eq(projectMemberships.projectId, documents.projectId),
    )
    .innerJoin(
      session,
      and(
        eq(session.userId, projectMemberships.userId),
        gt(session.expiresAt, new Date()),
      ),
    )
    .where(
      and(
        isNull(documents.deletedAt),
        inArray(documents.id, [
          ...new Set(identities.map(({ documentId }) => documentId)),
        ]),
        inArray(session.id, [
          ...new Set(identities.map(({ sessionId }) => sessionId)),
        ]),
      ),
    );
  return new Set(rows.map(authorizationKey));
}

export function authorizationKey(
  identity: Pick<DocumentIdentity, "sessionId" | "projectId" | "documentId">,
) {
  return JSON.stringify([
    identity.sessionId,
    identity.projectId,
    identity.documentId,
  ]);
}
