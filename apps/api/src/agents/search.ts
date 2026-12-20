import { sql } from "drizzle-orm";
import type { Database } from "../tasks/provision.js";
import { extractDocument } from "../documents/projection.js";
import type { AgentActor } from "./guard.js";
import { agentText } from "./text.js";

export const agentSearchTypes = [
  "tasks",
  "messages",
  "documents",
  "canvases",
] as const;
type Resource = (typeof agentSearchTypes)[number];
type SearchRow = {
  kind: Resource;
  id: string;
  channel: string | null;
  title: string | null;
  body: string | null;
  state: Buffer | null;
  authorId: string | null;
  authorName: string | null;
  authorKind: "human" | "agent" | null;
};

function excerpt(text: string, query: string) {
  const position = text.toLowerCase().indexOf(query.toLowerCase());
  const start = Math.max(0, position - 80);
  return text.slice(start, start + 240).trim();
}

export async function searchAgentProject(
  db: Database,
  actor: AgentActor,
  query: string,
  types: Resource[],
  limit: number,
) {
  const projectId = actor.projectId;
  const chunks = [];
  if (types.includes("tasks"))
    chunks.push(sql`
    select 'tasks'::text as kind, t.id, null::uuid as channel, t.title, t.description as body, null::bytea as state,
      u.id as "authorId", u.name as "authorName", u.principal_kind as "authorKind", t.updated_at as updated
    from tasks t join "user" u on u.id=t.created_by
    where t.project_id=${projectId} and t.deleted_at is null
      and strpos(lower(t.title || ' ' || t.description), lower(${query})) > 0
  `);
  if (types.includes("messages"))
    chunks.push(sql`
    select 'messages'::text as kind, m.id, m.conversation_id, c.name, m.body, null::bytea,
      u.id, u.name, u.principal_kind, m.created_at
    from chat_messages m join chat_conversations c on (c.project_id,c.id)=(m.project_id,m.conversation_id)
    join "user" u on u.id=m.author_id
    where m.project_id=${projectId} and c.kind='shared' and m.deleted_at is null
      and strpos(lower(m.body), lower(${query})) > 0
  `);
  if (types.includes("documents"))
    chunks.push(sql`
    select 'documents'::text as kind, d.id, null::uuid, d.title, null::text,
      case when strpos(lower(d.title), lower(${query})) = 0 then s.state end,
      u.id, u.name, u.principal_kind, s.updated_at
    from documents d join document_states s on (s.project_id,s.document_id)=(d.project_id,d.id)
    join "user" u on u.id=coalesce(s.last_editor_id,d.created_by)
    left join document_search_content p on (p.project_id,p.document_id,p.source_revision)=(s.project_id,s.document_id,s.revision)
    where d.project_id=${projectId} and d.deleted_at is null and d.visibility='ai_enabled'
      and (strpos(lower(d.title), lower(${query})) > 0 or p.tsv @@ plainto_tsquery('simple', ${query}))
  `);
  if (types.includes("canvases"))
    chunks.push(sql`
    select 'canvases'::text as kind, c.id, null::uuid, c.title, null::text, null::bytea,
      u.id, u.name, u.principal_kind, c.updated_at
    from canvases c join "user" u on u.id=c.updated_by
    where c.project_id=${projectId} and c.deleted_at is null and c.visibility='ai_enabled'
      and strpos(lower(c.title), lower(${query})) > 0
  `);
  if (!chunks.length) return [];
  // Order the eligible candidates before reading snippets. Fetch at most one
  // page of metadata and only load document state for content hits.
  const { rows } = await db.execute<SearchRow>(sql`
    with candidates as materialized (
      select * from (${sql.join(chunks, sql` union all `)})
        ranked(kind,id,channel,title,body,state,"authorId","authorName","authorKind",updated)
      order by updated desc, id limit ${limit}
    ), bounded as (
      select *, sum(coalesce(octet_length(state), 0)) over (order by updated desc, id) as state_bytes
      from candidates
    )
    select kind,id,channel,title,body,state,"authorId","authorName","authorKind"
    from bounded where state is null or state_bytes <= 8388608
    order by updated desc,id
  `);
  return rows.flatMap((row) => {
    const title = agentText(row.title ?? "");
    const content = agentText(
      row.state ? extractDocument(row.state).text : (row.body ?? ""),
    );
    const searchable =
      row.kind === "messages" ? content : title + " " + content;
    const lower = query.toLowerCase();
    // A stale/invalid candidate, inaccessible link or scrubbed credential
    // must not make a hit visible through its presence in results.
    if (
      !searchable.toLowerCase().includes(lower) &&
      !(
        row.state &&
        (lower.match(/[\p{L}\p{N}]+/gu) ?? []).every((term) =>
          searchable.toLowerCase().includes(term),
        )
      )
    )
      return [];
    const path =
      row.kind === "messages"
        ? `chat/${row.channel}/messages/${row.id}`
        : row.kind === "canvases"
          ? `canvas/${row.id}`
          : `${row.kind}/${row.id}`;
    return [
      {
        type: row.kind,
        id: row.id,
        title,
        excerpt: excerpt(content, query),
        link: `/projects/${projectId}/${path}`,
        author: {
          id: row.authorId,
          name: row.authorName,
          kind: row.authorKind,
        },
      },
    ];
  });
}
