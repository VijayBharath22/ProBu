import { documentIdSchema, documentLimits } from "@probu/contracts";
import { and, eq, sql } from "drizzle-orm";
import * as Y from "yjs";
import type { Database } from "../collab/auth.js";
import { documents, documentSearchContent } from "../db/schema/index.js";
import { sweepCanvasFiles } from "../files/canvas-bindings.js";
import { sweepDeletedDocuments } from "../files/document-bindings.js";
import { liveDocument } from "./policy.js";

export function extractDocument(state: Uint8Array) {
  const doc = new Y.Doc();
  try {
    const body = doc.getXmlFragment("body");
    Y.applyUpdate(doc, state);
    const nodes = body.toArray().reverse();
    const parts: string[] = [];
    const fileIds = new Set<string>();
    let bytes = 0;
    let truncated = false;
    while (nodes.length) {
      const node = nodes.pop();
      if (node instanceof Y.XmlElement) {
        const fileId = documentIdSchema.safeParse(node.getAttribute("fileId"));
        if (["image", "documentAttachment"].includes(node.nodeName)) {
          if (fileId.success) fileIds.add(fileId.data);
          continue;
        }
        const children = node.toArray();
        for (let i = children.length - 1; i >= 0; i--) nodes.push(children[i]!);
      } else if (node instanceof Y.XmlText && !truncated) {
        const value = node
          .toDelta()
          .map(({ insert }: { insert?: unknown }) =>
            typeof insert === "string" ? insert : "",
          )
          .join("")
          .replaceAll("\0", "");
        if (!value.trim()) continue;
        const text = Buffer.from((parts.length ? "\n" : "") + value);
        const remaining = documentLimits.projectionBytes - bytes;
        if (text.length > remaining) {
          let end = remaining;
          while (end && (text[end]! & 0xc0) === 0x80) end--;
          parts.push(text.subarray(0, end).toString());
          truncated = true;
        } else parts.push(text.toString());
        bytes += Math.min(text.length, remaining);
      }
    }
    return { text: parts.join(""), truncated, fileIds };
  } finally {
    doc.destroy();
  }
}

type StateRow = {
  document_id: string;
  project_id: string;
  revision: string;
  state: Buffer;
};

export function documentProjection(
  db: Database,
  delay = 30_000,
  cleanWithoutFileService = false,
) {
  const pending = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sweep: ReturnType<typeof setInterval> | undefined;
  let active: Promise<void> | undefined;
  let stopped = false;

  async function rebuild(ids?: string[]) {
    const idsFilter = ids?.length
      ? sql`and d.id = any(array[${sql.join(
          ids.map((id) => sql`${id}::uuid`),
          sql`,`,
        )}])`
      : sql``;
    const { rows } = await db.execute<StateRow>(sql`
      select s.document_id, s.project_id, s.revision, s.state
      from document_states s
      join documents d on d.project_id = s.project_id and d.id = s.document_id
      left join document_search_content p on p.document_id = s.document_id
      where d.deleted_at is null and s.state is not null
        and (p.source_revision is null or p.source_revision < s.revision)
        ${idsFilter}
      order by s.updated_at, s.document_id limit 4
    `);
    for (const row of rows) {
      const { text, truncated } = extractDocument(row.state);
      const values = {
        projectId: row.project_id,
        documentId: row.document_id,
        sourceRevision: BigInt(row.revision),
        bodyText: text,
        truncated,
      };
      await db.transaction(async (tx) => {
        const [doc] = await tx
          .select({ id: documents.id })
          .from(documents)
          .where(liveDocument(row.project_id, row.document_id))
          .for("share");
        if (!doc) return;
        await tx
          .insert(documentSearchContent)
          .values(values)
          .onConflictDoUpdate({
            target: documentSearchContent.documentId,
            set: { ...values, projectedAt: new Date() },
            setWhere: and(
              eq(documentSearchContent.projectId, row.project_id),
              sql`${documentSearchContent.sourceRevision} < ${values.sourceRevision.toString()}::bigint`,
            ),
          });
      });
    }
  }

  function run(ids?: string[]) {
    if (stopped || active) return active;
    active = rebuild(ids)
      .catch(() =>
        console.error("Documents search projection could not be rebuilt."),
      )
      .finally(() => {
        active = undefined;
      });
    return active;
  }

  function schedule() {
    clearTimeout(timer);
    if (stopped || !pending.size) return;
    timer = setTimeout(
      () => {
        const now = Date.now();
        const ids = [...pending]
          .filter(([, due]) => due <= now)
          .slice(0, 4)
          .map(([id]) => id);
        void Promise.resolve(active).then(async () => {
          if (stopped) return;
          for (const id of ids) pending.delete(id);
          if (ids.length) await run(ids);
          schedule();
        });
      },
      Math.max(1, Math.min(...pending.values()) - Date.now()),
    );
    timer.unref();
  }

  return {
    start() {
      const repair = () => {
        void run();
        if (cleanWithoutFileService) {
          void sweepCanvasFiles(db).catch(() =>
            console.error("Canvas retention cleanup will retry."),
          );
          void sweepDeletedDocuments(db).catch(() =>
            console.error("Documents retention cleanup will retry."),
          );
        }
      };
      repair();
      sweep = setInterval(repair, 3 * 60_000);
      sweep.unref();
    },
    queue(id: string, immediate = false) {
      if (stopped || (pending.size >= 100 && !pending.has(id))) return;
      if (immediate || !pending.has(id))
        pending.set(id, Date.now() + (immediate ? 0 : delay));
      schedule();
    },
    async close() {
      stopped = true;
      clearTimeout(timer);
      clearInterval(sweep);
      await active;
    },
  };
}

export async function searchDocumentContent(
  db: Database,
  projectId: string,
  userId: string,
  q: string,
  limit: number,
) {
  const normalized = q.replaceAll("\0", "");
  const {
    rows: [result],
  } = await db.execute<{ results: unknown }>(sql`
    with membership as (
      select project_id from project_memberships where project_id = ${projectId} and user_id = ${userId}
    ), search_query as (
      select websearch_to_tsquery('simple', ${normalized}) as query
    ), ranked as (
      select d.id, d.title, d.folder_id,
        left(coalesce(ts_headline('simple', p.body_text, q.query, 'StartSel="",StopSel="",MaxWords=22,MinWords=6,MaxFragments=1'), ''), 500) as snippet,
        (case when strpos(lower(d.title), lower(${normalized})) > 0 then 1 else 0 end) +
          coalesce(ts_rank(p.tsv, q.query), 0) as rank
      from membership m join documents d on d.project_id = m.project_id
      cross join search_query q
      left join document_search_content p on p.project_id = d.project_id and p.document_id = d.id
      where d.deleted_at is null and (
        strpos(lower(d.title), lower(${normalized})) > 0 or p.tsv @@ q.query
      )
      order by rank desc, d.id limit ${limit}
    )
    select coalesce((
      select jsonb_agg(jsonb_build_object('documentId', r.id, 'title', r.title, 'snippet', r.snippet, 'rank', r.rank, 'folderPath', path.folders)
        order by r.rank desc, r.id)
      from ranked r cross join lateral (
        with recursive ancestors as (
          select f.id, f.name, f.parent_id, 1 as depth from document_folders f where f.project_id = ${projectId} and f.id = r.folder_id
          union all
          select f.id, f.name, f.parent_id, a.depth + 1 from document_folders f
          join ancestors a on a.parent_id = f.id and a.depth < ${documentLimits.depth}
          where f.project_id = ${projectId}
        )
        select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by depth desc), '[]') as folders from ancestors
      ) path
    ), '[]') as results from membership
  `);
  return result;
}
