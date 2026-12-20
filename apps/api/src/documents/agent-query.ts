import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { AgentActor } from "../agents/guard.js";
import { documents } from "../db/schema/index.js";
import type { Database } from "../tasks/provision.js";

export function agentDocumentList(
  db: Database,
  actor: AgentActor,
  input: {
    cursor: number;
    limit: number;
    folderId?: string;
    query?: string;
  },
) {
  return db
    .select({
      id: documents.id,
      title: documents.title,
      folderId: documents.folderId,
    })
    .from(documents)
    .where(
      and(
        eq(documents.projectId, actor.projectId),
        isNull(documents.deletedAt),
        eq(documents.visibility, "ai_enabled"),
        input.folderId ? eq(documents.folderId, input.folderId) : undefined,
        input.query
          ? sql`strpos(lower(${documents.title}), lower(${input.query})) > 0`
          : undefined,
      ),
    )
    .orderBy(asc(documents.title), asc(documents.id))
    .offset(input.cursor)
    .limit(input.limit + 1);
}
