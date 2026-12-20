import {
  defaultTaskColumns,
  projectOverviewSchema,
  type ProjectOverview,
  type TaskCard,
} from "@probu/contracts";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { agentService } from "../agents/service.js";
import {
  canvasActivity,
  canvasStates,
  canvases,
  chatConversations,
  chatSharedActivity,
  documentActivity,
  documentFolders,
  documents,
  user,
} from "../db/schema/index.js";
import {
  hasMembership,
  ProjectError,
  type HumanActor,
} from "../projects/service.js";
import type { Database } from "../tasks/provision.js";
import type { taskService } from "../tasks/service.js";

const priorityRank: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};
const day = 86_400_000;
const previewBytes = 512_000;

const byUrgency = (a: TaskCard, b: TaskCard) =>
  (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31") ||
  (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9) ||
  b.updated.localeCompare(a.updated);
const byPriority = (a: TaskCard, b: TaskCard) =>
  (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9) ||
  (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31") ||
  b.updated.localeCompare(a.updated);
const byRecent = (a: TaskCard, b: TaskCard) =>
  b.updated.localeCompare(a.updated);

function brief(task: TaskCard) {
  return {
    id: task.id,
    key: task.key,
    title: task.title,
    status: task.status,
    complete: task.complete,
    version: task.version,
    priority: task.priority,
    due: task.due,
    blocked: task.blocked,
    blocker: task.blocker,
    assigned: task.assignee !== null,
    claimedBy: task.activeClaim?.name ?? null,
    updated: task.updated,
  };
}

/**
 * Read-only project overview for human members. Composes the existing task and
 * agent services and adds bounded queries for recent documents, canvases and
 * attributed activity. Human-only documents and canvases appear in the viewer's
 * own recent lists (marked by visibility) but never in the activity feed or the
 * canvas preview. Direct messages, human-only channels, Vault records, message
 * bodies and credentials are never read.
 */
export function overviewService(
  db: Database,
  services: {
    tasks: ReturnType<typeof taskService>;
    agents: ReturnType<typeof agentService>;
  },
) {
  return {
    async read(actor: HumanActor, projectId: string): Promise<ProjectOverview> {
      const member = await db.transaction(
        (tx) => hasMembership(tx, actor, projectId),
        { accessMode: "read only" },
      );
      if (!member) throw new ProjectError(404, "PROJECT_NOT_FOUND");
      const board = await services.tasks.board(actor, projectId);
      const agentRows = await services.agents.list(actor, projectId);
      const now = Date.now();
      const open = board.tasks.filter((task) => !task.complete);
      const done = board.tasks.filter((task) => task.complete);
      const statusCounts = Object.fromEntries(
        defaultTaskColumns.map(({ key }) => [key, 0]),
      ) as ProjectOverview["tasks"]["statusCounts"];
      for (const { status } of board.tasks) statusCounts[status]++;
      const today = new Date(now).toISOString().slice(0, 10);
      const horizonStart = new Date(now - 30 * day).toISOString().slice(0, 10);
      const horizonEnd = new Date(now + 60 * day).toISOString().slice(0, 10);
      const dueCounts = new Map<string, number>();
      for (const task of open)
        if (task.due && task.due >= horizonStart && task.due <= horizonEnd)
          dueCounts.set(task.due, (dueCounts.get(task.due) ?? 0) + 1);
      const mine = open
        .filter((task) => task.assignee === actor.id)
        .sort(byUrgency);
      const upNext =
        [...open]
          .filter((task) => !task.blocked && task.status === "to do")
          .sort(byPriority)[0] ??
        [...open]
          .filter((task) => !task.blocked && task.status === "backlog")
          .sort(byPriority)[0] ??
        null;
      const claims = new Map<string, TaskCard[]>();
      for (const task of open)
        if (task.activeClaim)
          claims.set(task.activeClaim.agentId, [
            ...(claims.get(task.activeClaim.agentId) ?? []),
            task,
          ]);

      const rest = await db.transaction(
        async (tx) => {
          if (!(await hasMembership(tx, actor, projectId)))
            throw new ProjectError(404, "PROJECT_NOT_FOUND");
          const docRows = await tx
            .select({
              id: documents.id,
              title: documents.title,
              updatedAt: documents.updatedAt,
              visibility: documents.visibility,
              folder: documentFolders.name,
              by: { id: user.id, name: user.name, kind: user.principalKind },
            })
            .from(documents)
            .innerJoin(user, eq(user.id, documents.createdBy))
            .leftJoin(
              documentFolders,
              and(
                eq(documentFolders.projectId, documents.projectId),
                eq(documentFolders.id, documents.folderId),
              ),
            )
            .where(
              and(
                eq(documents.projectId, projectId),
                isNull(documents.deletedAt),
              ),
            )
            .orderBy(desc(documents.updatedAt), desc(documents.id))
            .limit(3);
          const canvasRows = await tx
            .select({
              id: canvases.id,
              title: canvases.title,
              updatedAt: canvases.updatedAt,
              visibility: canvases.visibility,
            })
            .from(canvases)
            .where(
              and(
                eq(canvases.projectId, projectId),
                isNull(canvases.deletedAt),
              ),
            )
            .orderBy(desc(canvases.updatedAt), desc(canvases.id))
            .limit(4);

          // Preview: newest AI-enabled canvas whose stored scene is small.
          const candidates = await tx
            .select({
              id: canvases.id,
              title: canvases.title,
              updatedAt: canvases.updatedAt,
              elements: sql<Record<string, Record<string, unknown>> | null>`
                case when octet_length(${canvasStates.body}::text) <= ${previewBytes}
                  then ${canvasStates.body}->'elements' end`,
            })
            .from(canvases)
            .innerJoin(
              canvasStates,
              and(
                eq(canvasStates.projectId, canvases.projectId),
                eq(canvasStates.canvasId, canvases.id),
              ),
            )
            .where(
              and(
                eq(canvases.projectId, projectId),
                isNull(canvases.deletedAt),
                eq(canvases.visibility, "ai_enabled"),
                sql`${canvasStates.body}->'elements' <> '{}'::jsonb`,
              ),
            )
            .orderBy(desc(canvases.updatedAt), desc(canvases.id))
            .limit(4);

          const limit = 8;
          const taskEvents = await tx.execute<{
            id: string;
            at: Date;
            action: string;
            completed: boolean;
            task_id: string;
            actor_id: string;
            actor_name: string;
            actor_kind: "human" | "agent";
          }>(sql`
            select a.id, a.at, a.action, a.task_id, u.id as actor_id, u.name as actor_name,
                   (a.action = 'moved' and
                    (a.details->>'fromColumn') is distinct from (a.details->>'toColumn') and
                    exists (
                      select 1 from task_columns c
                      where c.project_id = t.project_id and c.board_id = t.board_id
                        and c.id::text = a.details->>'toColumn' and c.complete
                    )) as completed,
                   u.principal_kind as actor_kind
            from task_activity a join "user" u on u.id = a.actor_id
            join tasks t on t.project_id = a.project_id and t.id = a.task_id
            where a.project_id = ${projectId} and t.deleted_at is null
              and a.action in ('created','moved','claimed','commented')
            order by a.at desc, a.id desc limit ${limit}`);
          const documentEvents = await tx
            .select({
              id: documentActivity.id,
              at: documentActivity.occurredAt,
              action: documentActivity.action,
              subject: documents.id,
              title: documents.title,
              by: { id: user.id, name: user.name, kind: user.principalKind },
            })
            .from(documentActivity)
            .innerJoin(user, eq(user.id, documentActivity.actorId))
            .innerJoin(
              documents,
              and(
                eq(documents.projectId, documentActivity.projectId),
                eq(documents.id, documentActivity.subjectId),
              ),
            )
            .where(
              and(
                eq(documentActivity.projectId, projectId),
                eq(documentActivity.subjectKind, "document"),
                inArray(documentActivity.action, [
                  "document_created",
                  "document_edited",
                  "document_renamed",
                ]),
                eq(documents.visibility, "ai_enabled"),
                isNull(documents.deletedAt),
              ),
            )
            .orderBy(
              desc(documentActivity.occurredAt),
              desc(documentActivity.id),
            )
            .limit(limit);
          const canvasEvents = await tx
            .select({
              id: canvasActivity.id,
              at: canvasActivity.occurredAt,
              action: canvasActivity.action,
              subject: canvases.id,
              title: canvases.title,
              by: { id: user.id, name: user.name, kind: user.principalKind },
            })
            .from(canvasActivity)
            .innerJoin(user, eq(user.id, canvasActivity.actorId))
            .innerJoin(
              canvases,
              and(
                eq(canvases.projectId, canvasActivity.projectId),
                eq(canvases.id, canvasActivity.canvasId),
              ),
            )
            .where(
              and(
                eq(canvasActivity.projectId, projectId),
                inArray(canvasActivity.action, ["create", "ops", "rename"]),
                eq(canvases.visibility, "ai_enabled"),
                isNull(canvases.deletedAt),
              ),
            )
            .orderBy(desc(canvasActivity.occurredAt), desc(canvasActivity.id))
            .limit(limit);
          const channelEvents = await tx
            .select({
              id: chatSharedActivity.id,
              at: chatSharedActivity.at,
              subject: chatConversations.id,
              name: chatConversations.name,
              by: { id: user.id, name: user.name, kind: user.principalKind },
            })
            .from(chatSharedActivity)
            .innerJoin(user, eq(user.id, chatSharedActivity.actorId))
            .innerJoin(
              chatConversations,
              and(
                eq(chatConversations.projectId, chatSharedActivity.projectId),
                eq(chatConversations.id, chatSharedActivity.conversationId),
              ),
            )
            .where(
              and(
                eq(chatSharedActivity.projectId, projectId),
                eq(chatSharedActivity.kind, "channel_created"),
                eq(chatConversations.kind, "shared"),
                ne(chatConversations.name, "general"),
              ),
            )
            .orderBy(desc(chatSharedActivity.at), desc(chatSharedActivity.id))
            .limit(3);
          return {
            docRows,
            canvasRows,
            candidates,
            taskEvents: taskEvents.rows,
            documentEvents,
            canvasEvents,
            channelEvents,
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );

      const byTask = new Map(board.tasks.map((task) => [task.id, task]));
      const events: ProjectOverview["activity"] = [];
      for (const row of rest.taskEvents) {
        const task = byTask.get(row.task_id);
        if (!task) continue;
        const action =
          row.action === "created"
            ? "task_created"
            : row.action === "claimed"
              ? "task_claimed"
              : row.action === "commented"
                ? "task_commented"
                : row.completed
                  ? "task_completed"
                  : "task_moved";
        events.push({
          id: row.id,
          at: new Date(row.at).toISOString(),
          actor: {
            id: row.actor_id,
            name: row.actor_name,
            kind: row.actor_kind,
          },
          action,
          subject: {
            kind: "task",
            id: task.id,
            label: task.title,
            key: task.key,
          },
        });
      }
      for (const row of rest.documentEvents)
        events.push({
          id: row.id,
          at: row.at.toISOString(),
          actor: row.by,
          action:
            row.action === "document_created"
              ? "document_created"
              : row.action === "document_renamed"
                ? "document_renamed"
                : "document_edited",
          subject: {
            kind: "document",
            id: row.subject,
            label: row.title ?? "Untitled",
          },
        });
      for (const row of rest.canvasEvents)
        events.push({
          id: row.id,
          at: row.at.toISOString(),
          actor: row.by,
          action:
            row.action === "create"
              ? "canvas_created"
              : row.action === "rename"
                ? "canvas_renamed"
                : "canvas_edited",
          subject: {
            kind: "canvas",
            id: row.subject,
            label: row.title ?? "Untitled",
          },
        });
      for (const row of rest.channelEvents)
        events.push({
          id: row.id,
          at: row.at.toISOString(),
          actor: row.by,
          action: "channel_created",
          subject: {
            kind: "channel",
            id: row.subject,
            label: row.name ?? "channel",
          },
        });
      // Collapse repeated edits of the same thing by the same actor, newest first.
      const seen = new Set<string>();
      const activity = events
        .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
        .filter((event) => {
          const signature = `${event.actor.id}|${event.action}|${event.subject.id}`;
          if (seen.has(signature)) return false;
          seen.add(signature);
          return true;
        })
        .slice(0, 8);

      let candidate: (typeof rest.candidates)[number] | undefined;
      let preview: ReturnType<typeof previewScene> = null;
      for (const row of rest.candidates) {
        preview = row.elements ? previewScene(row.elements) : null;
        if (preview) {
          candidate = row;
          break;
        }
      }

      const overview = {
        generatedAt: new Date(now).toISOString(),
        tasks: {
          revision: board.revision,
          statusCounts,
          total: board.tasks.length,
          done: done.length,
          open: open.length,
          overdue: open.filter((task) => task.due && task.due < today).length,
          unassigned: open.filter((task) => !task.assignee).length,
          inProgress: open.filter((task) => task.status === "in progress")
            .length,
          claimedByAgents: open.filter((task) => task.activeClaim).length,
          doneThisWeek: done.filter(
            (task) => Date.parse(task.updated) >= now - 7 * day,
          ).length,
          mine: mine.slice(0, 5).map(brief),
          mineOpen: mine.length,
          recent: [...open].sort(byRecent).slice(0, 5).map(brief),
          inFlight: open
            .filter((task) => task.status === "in progress")
            .sort(byRecent)
            .slice(0, 3)
            .map(brief),
          blocked: open
            .filter((task) => task.blocked)
            .sort(byRecent)
            .slice(0, 3)
            .map(brief),
          recentlyDone: [...done].sort(byRecent).slice(0, 3).map(brief),
          upNext: upNext ? brief(upNext) : null,
          dueDates: [...dueCounts]
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(0, 120)
            .map(([date, count]) => ({ date, count })),
        },
        activity,
        documents: rest.docRows.map((row) => ({
          id: row.id,
          title: row.title ?? "Untitled",
          updatedAt: row.updatedAt.toISOString(),
          createdBy: row.by,
          visibility: row.visibility,
          folder: row.folder,
        })),
        canvases: {
          recent: rest.canvasRows.map((row) => ({
            id: row.id,
            title: row.title ?? "Untitled",
            updatedAt: row.updatedAt.toISOString(),
            visibility: row.visibility,
          })),
          preview:
            candidate && preview
              ? {
                  id: candidate.id,
                  title: candidate.title ?? "Untitled",
                  updatedAt: candidate.updatedAt.toISOString(),
                  scene: preview,
                }
              : null,
        },
        agents: agentRows
          .filter((agent) => agent.status !== "revoked")
          .slice(0, 6)
          .map((agent) => ({
            id: agent.id,
            name: agent.name,
            client: agent.client,
            preset: agent.preset,
            status: agent.status,
            lastSeenAt:
              agent.credentials
                .map((credential) => credential.lastUsedAt)
                .filter((value): value is string => Boolean(value))
                .sort()
                .at(-1) ?? null,
            claims: (claims.get(agent.id) ?? [])
              .slice(0, 3)
              .map(({ id, key, title }) => ({ id, key, title })),
          })),
      };
      return projectOverviewSchema.parse(overview);
    },
  };
}

const text = (value: unknown, limit: number) =>
  typeof value === "string" ? value.trim().slice(0, limit) : "";
const finite = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

/** A small, bounded projection of top-level labelled nodes and their links. */
function previewScene(elements: Record<string, Record<string, unknown>>) {
  const labelled = Object.values(elements)
    .filter((el) => !el.parentId && el.kind !== "edge" && el.kind !== "stroke")
    .map((el) => ({
      id: String(el.id),
      label: text(el.label ?? el.name ?? el.title ?? el.text, 48),
      x: finite(el.x),
      y: finite(el.y),
      w: Math.max(40, finite(el.w) || 160),
      h: Math.max(28, finite(el.h) || 64),
    }))
    .filter((node) => node.label);
  if (!labelled.length) return null;
  const chosen = labelled.slice(0, 8);
  const ids = new Set(chosen.map((node) => node.id));
  const edges = Object.values(elements)
    .filter((el) => el.kind === "edge")
    .map((el) => ({
      from: String((el.from as { id?: unknown } | undefined)?.id ?? ""),
      to: String((el.to as { id?: unknown } | undefined)?.id ?? ""),
    }))
    .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
    .slice(0, 12);
  return { nodes: chosen, edges, truncated: labelled.length > chosen.length };
}
