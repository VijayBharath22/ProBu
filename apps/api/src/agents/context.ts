import { agentText } from "./text.js";
import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import {
  agents,
  canvases,
  chatConversations,
  documents,
  projectMemberships,
  projects,
  taskColumns,
  tasks,
  user,
} from "../db/schema/index.js";
import type { Database } from "../tasks/provision.js";
import type { AgentActor } from "./guard.js";

export function agentContext(db: Database) {
  return {
    async context(actor: AgentActor) {
      const { projectId } = actor;
      const [project] = await db
        .select({
          id: projects.id,
          name: projects.name,
          description: projects.description,
        })
        .from(projects)
        .where(eq(projects.id, projectId));
      const [counts, claims, channels, recentDocuments, recentCanvases] =
        await Promise.all([
          db
            .select({
              status: taskColumns.key,
              total: sql<number>`count(*)::int`,
            })
            .from(tasks)
            .innerJoin(taskColumns, eq(taskColumns.id, tasks.columnId))
            .where(and(eq(tasks.projectId, projectId), isNull(tasks.deletedAt)))
            .groupBy(taskColumns.key),
          db
            .select({
              id: tasks.id,
              claimToken: sql<string>`${tasks.claimEpoch}::text`,
              expiresAt: tasks.claimExpiresAt,
            })
            .from(tasks)
            .where(
              and(
                eq(tasks.projectId, projectId),
                isNull(tasks.deletedAt),
                eq(tasks.claimedBy, actor.id),
                gt(tasks.claimExpiresAt, sql`clock_timestamp()`),
              ),
            )
            .orderBy(asc(tasks.id))
            .limit(5),
          db
            .select({ id: chatConversations.id, name: chatConversations.name })
            .from(chatConversations)
            .where(
              and(
                eq(chatConversations.projectId, projectId),
                eq(chatConversations.kind, "shared"),
              ),
            )
            .orderBy(asc(chatConversations.name), asc(chatConversations.id))
            .limit(10),
          db
            .select({ id: documents.id, title: documents.title })
            .from(documents)
            .where(
              and(
                eq(documents.projectId, projectId),
                isNull(documents.deletedAt),
                eq(documents.visibility, "ai_enabled"),
              ),
            )
            .orderBy(desc(documents.createdAt), asc(documents.id))
            .limit(10),
          db
            .select({ id: canvases.id, title: canvases.title })
            .from(canvases)
            .where(
              and(
                eq(canvases.projectId, projectId),
                isNull(canvases.deletedAt),
                eq(canvases.visibility, "ai_enabled"),
              ),
            )
            .orderBy(desc(canvases.createdAt), asc(canvases.id))
            .limit(10),
        ]);
      const base = `/projects/${projectId}`;
      const link = <T extends { id: string }>(rows: T[], domain: string) =>
        rows.map((row) => ({ ...row, link: `${base}/${domain}/${row.id}` }));
      return {
        project: {
          ...project,
          name: agentText(project?.name ?? ""),
          description: agentText(project?.description ?? ""),
          link: base,
        },
        you: {
          id: actor.id,
          preset: actor.preset,
          claims: link(claims, "tasks"),
        },
        taskCounts: counts,
        channels: link(channels, "chat"),
        documents: link(recentDocuments, "documents"),
        canvases: link(recentCanvases, "canvas"),
      };
    },
    async members(actor: AgentActor, offset: number, limit: number) {
      const { rows } = await db.execute<{
        id: string;
        name: string;
        kind: "human" | "agent";
      }>(sql`
        select u.id, u.name, u.principal_kind as kind
          from ${projectMemberships} m join "user" u on u.id = m.user_id
          where m.project_id = ${actor.projectId}
        union all
        select u.id, u.name, u.principal_kind
          from ${agents} a join ${user} u on u.id = a.id where a.project_id = ${actor.projectId}
        order by name, id offset ${offset} limit ${limit + 1}
      `);
      return rows.map((row) => ({
        ...row,
        link: `/projects/${actor.projectId}/members`,
      }));
    },
  };
}
