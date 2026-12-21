import { agentText } from "../agents/text.js";
import { guardAgentWrite, type AgentActor } from "../agents/guard.js";
import { createHash } from "node:crypto";
import type {
  ChatSubscription,
  chatEdit,
  chatSend,
  chatPage,
  chatSearch,
  chatSurfaceRead,
  chatLinksPage,
  createChatChannel,
} from "@probu/contracts";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  ne,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { z } from "zod";
import {
  chatConversations as conversations,
  chatMessages as messages,
  chatMentionTargets,
  chatReactions as reactions,
  chatReadStates as reads,
  chatSurfaceReads as surfaceReads,
  chatSharedActivity as activity,
  projectMemberships as members,
  user,
} from "../db/schema/index.js";
import {
  lockProject,
  ProjectError,
  type HumanActor,
} from "../projects/service.js";
import type { Database, Transaction } from "../tasks/provision.js";
import {
  attachFiles,
  attachmentPage,
  removeFiles,
} from "../files/chat-bindings.js";
import type { FileService } from "../files/service.js";
import {
  chatMembership,
  chatScope,
  chatUnavailable,
  visibleConversation,
  type ChatActor,
} from "./policy.js";

type Conversation = typeof conversations.$inferSelect;
type Message = typeof messages.$inferSelect;
export type ChatChange = ChatSubscription & {
  kind: Conversation["kind"];
  change: "created" | "message" | "reaction" | "read";
  actorId: string;
  messageId?: string;
  threadRootId?: string;
  updatedOnly?: boolean;
};
type Publish = (event: ChatChange) => void;
const now = sql`clock_timestamp()`;
const author = alias(user, "chat_author");
const peer = alias(user, "chat_peer");
const creator = alias(user, "chat_creator");
const person = { id: user.id, name: user.name, kind: user.principalKind };
const messageScope = (conversation: Conversation) =>
  and(
    eq(messages.projectId, conversation.projectId),
    eq(messages.conversationId, conversation.id),
  );
const peerId = (
  actor: HumanActor,
) => sql<string>`case when ${conversations.firstUser} = ${actor.id}
  then ${conversations.secondUser} else ${conversations.firstUser} end`;
function unreadCount(actor: HumanActor) {
  return sql<number>`(select count(*) from ${messages}
    where ${messages.projectId} = ${conversations.projectId}
    and ${messages.conversationId} = ${conversations.id}
    and ${messages.createdAt} >= (select ${members.joinedAt} from ${members}
      where ${members.projectId} = ${conversations.projectId} and ${members.userId} = ${actor.id})
    and ${messages.sequence} > greatest(coalesce(${reads.sequence}, 0), coalesce((
      select ${surfaceReads.sequence} from ${surfaceReads}
      where ${surfaceReads.conversationId} = ${conversations.id}
        and ${surfaceReads.userId} = ${actor.id}
        and ${surfaceReads.surfaceId} = coalesce(${messages.threadRootId}, ${conversations.id})
    ), 0))
    and ${messages.deletedAt} is null and ${messages.authorId} <> ${actor.id})`;
}

const messageDate =
  sql<Date>`date_trunc('milliseconds', ${messages.createdAt})`.mapWith(
    messages.createdAt,
  );

function snippet(body: string) {
  return body
    .replace(
      /(?:https?:\/\/[^\s<>()]+)?\/projects\/[\w-]+\/chat\/[\w/-]+/gi,
      "",
    )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}

function links(body: string) {
  const urls = new Set<string>();
  for (const match of body.matchAll(/https?:\/\/[^\s<>`"']+/gi)) {
    const url = URL.parse(match[0].replace(/[.,;!?)\]}]+$/, ""));
    if (
      url &&
      !url.username &&
      !url.password &&
      !/\/projects\/[^/]+\/chat(?:\/|$)/i.test(url.pathname)
    )
      urls.add(url.href);
    if (urls.size === 12) break;
  }
  return [...urls];
}

export function chatService(
  db: Database,
  publish?: Publish,
  files?: Pick<FileService, "policy" | "interrupt">,
  queueNative = false,
) {
  function read<T>(
    actor: HumanActor,
    projectId: string,
    work: (tx: Transaction) => Promise<T>,
  ) {
    return db.transaction(
      async (tx) => {
        if (
          actor.kind !== "human" ||
          !(await chatMembership(tx, actor, projectId))[0]
        )
          throw chatUnavailable();
        return work(tx);
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }

  function write<T>(
    actor: ChatActor,
    projectId: string,
    work: (tx: Transaction) => Promise<T>,
  ) {
    return db.transaction(async (tx) => {
      if (actor.kind === "agent") {
        if (
          actor.projectId !== projectId ||
          !(await lockProject(tx, projectId))
        )
          throw chatUnavailable();
        await guardAgentWrite(tx, actor);
        return work(tx);
      }
      if (
        !(await chatMembership(tx, actor, projectId))[0] ||
        !(await lockProject(tx, projectId)) ||
        !(await chatMembership(tx, actor, projectId))[0]
      )
        throw chatUnavailable();
      return work(tx);
    });
  }

  async function requireConversation(
    tx: Transaction,
    actor: ChatActor,
    projectId: string,
    id: string,
  ) {
    const row = await visibleConversation(tx, actor, projectId, id);
    if (!row) throw chatUnavailable();
    return row;
  }

  async function requireMessage(
    tx: Transaction,
    conversation: Conversation,
    id: string,
    includeDeleted = false,
  ) {
    const [row] = await tx
      .select()
      .from(messages)
      .where(
        and(
          messageScope(conversation),
          eq(messages.id, id),
          includeDeleted ? undefined : isNull(messages.deletedAt),
        ),
      );
    if (!row) throw chatUnavailable();
    return row;
  }

  function notify(
    actor: ChatActor,
    row: Conversation,
    change: ChatChange["change"],
    messageId?: string,
    threadRootId?: string,
  ) {
    try {
      publish?.({
        projectId: row.projectId,
        conversationId: row.id,
        kind: row.kind,
        change,
        actorId: actor.id,
        messageId,
        threadRootId,
      });
    } catch {
      console.error("Chat realtime invalidation failed.");
    }
  }

  async function record(
    tx: Transaction,
    actor: ChatActor,
    row: Conversation,
    kind: typeof activity.$inferInsert.kind,
    messageId?: string,
  ) {
    if (row.kind === "shared")
      await tx.insert(activity).values({
        projectId: row.projectId,
        conversationId: row.id,
        actorId: actor.id,
        kind,
        messageId,
      });
  }

  async function projectMessages(
    tx: Transaction,
    actor: HumanActor,
    row: Conversation,
    selected: Message[],
  ) {
    if (selected.length === 0) return [];
    const mentionRows = await tx
      .select({
        messageId: chatMentionTargets.messageId,
        id: user.id,
        name: user.name,
      })
      .from(chatMentionTargets)
      .innerJoin(user, eq(user.id, chatMentionTargets.userId))
      .where(
        inArray(
          chatMentionTargets.messageId,
          selected
            .filter((message) => !message.deletedAt)
            .map((message) => message.id),
        ),
      );
    const quotedIds = selected.flatMap((m) => (m.quoteId ? [m.quoteId] : []));
    const quoted = quotedIds.length
      ? await tx
          .select({
            id: messages.id,
            authorId: messages.authorId,
            body: messages.body,
            attachmentCount: messages.attachmentCount,
          })
          .from(messages)
          .where(
            and(
              messageScope(row),
              inArray(messages.id, quotedIds),
              isNull(messages.deletedAt),
            ),
          )
      : [];
    const liveMessageIds = selected
      .filter((m) => !m.deletedAt)
      .map((m) => m.id);
    const attachmentsByMessage = await attachmentPage(
      tx,
      row.projectId,
      row.id,
      liveMessageIds,
    );
    const reactionRows = liveMessageIds.length
      ? await tx
          .select({
            messageId: reactions.messageId,
            actorId: reactions.actorId,
            emoji: reactions.emoji,
          })
          .from(reactions)
          .where(
            and(
              eq(reactions.projectId, row.projectId),
              eq(reactions.conversationId, row.id),
              inArray(reactions.messageId, liveMessageIds),
            ),
          )
      : [];
    const identities = [
      ...new Set([
        ...selected.map((m) => m.authorId),
        ...quoted.map((m) => m.authorId),
        ...reactionRows.map((r) => r.actorId),
      ]),
    ];
    const people = new Map(
      (
        await tx.select(person).from(user).where(inArray(user.id, identities))
      ).map((p) => [p.id, p]),
    );
    const quotes = new Map(quoted.map((m) => [m.id, m]));
    return selected.map((m) => {
      const quote = m.quoteId ? quotes.get(m.quoteId) : undefined;
      return {
        id: m.id,
        sequence: String(m.sequence),
        author: people.get(m.authorId)!,
        body: m.body,
        date: m.createdAt.toISOString(),
        version: m.version,
        edited: Boolean(m.editedAt),
        deleted: Boolean(m.deletedAt),
        deletedAt: m.deletedAt?.toISOString() ?? null,
        deletedBy: m.deletedBy,
        submissionId: m.authorId === actor.id ? m.submissionId : undefined,
        threadRootId: m.threadRootId ?? undefined,
        quote: quote
          ? {
              available: true as const,
              id: quote.id,
              author: people.get(quote.authorId)!,
              excerpt:
                snippet(quote.body!) ||
                (quote.attachmentCount > 0 ? "Attachment" : ""),
            }
          : m.quoteId
            ? { available: false as const }
            : null,
        mentions: m.deletedAt
          ? []
          : mentionRows
              .filter((target) => target.messageId === m.id)
              .map(({ id, name }) => ({ id, name })),
        reactions: reactionRows
          .filter((r) => r.messageId === m.id)
          .map((r) => ({
            actor: people.get(r.actorId)!,
            emoji: r.emoji,
          })),
        attachments: m.deletedAt ? [] : (attachmentsByMessage.get(m.id) ?? []),
      };
    });
  }

  async function messagePage(
    tx: Transaction,
    actor: HumanActor,
    row: Conversation,
    input: z.infer<typeof chatPage>,
    root?: Message,
  ) {
    const filter = root
      ? eq(messages.threadRootId, root.id)
      : input.view === "room"
        ? isNull(messages.threadRootId)
        : undefined;
    const anchor = input.around
      ? await requireMessage(tx, row, input.around)
      : undefined;
    if (
      anchor &&
      (root
        ? anchor.threadRootId !== root.id
        : input.view === "room" && anchor.threadRootId)
    )
      throw chatUnavailable();
    const take = (
      direction: "older" | "newer",
      limit: number,
      boundary?: bigint,
    ) => {
      const older = direction === "older";
      return tx
        .select()
        .from(messages)
        .where(
          and(
            messageScope(row),
            filter,
            boundary === undefined
              ? undefined
              : older
                ? lt(messages.sequence, boundary)
                : gt(messages.sequence, boundary),
          ),
        )
        .orderBy(older ? desc(messages.sequence) : asc(messages.sequence))
        .limit(limit);
    };
    const older = input.after
      ? []
      : await take(
          "older",
          anchor ? Math.ceil(input.limit / 2) : input.limit,
          anchor?.sequence ?? (input.before ? BigInt(input.before) : undefined),
        );
    const newer =
      anchor || input.after
        ? await take(
            "newer",
            anchor ? Math.floor(input.limit / 2) : input.limit,
            anchor?.sequence ?? BigInt(input.after!),
          )
        : [];
    const ordered = [...older.reverse(), ...(anchor ? [anchor] : []), ...newer];
    const first = ordered[0]?.sequence;
    const last = ordered.at(-1)?.sequence;
    const hasOlder =
      first !== undefined &&
      (filter ? (await take("older", 1, first)).length > 0 : first > 1n);
    const hasNewer =
      last !== undefined &&
      (filter
        ? last < row.lastSequence && (await take("newer", 1, last)).length > 0
        : last < row.lastSequence);
    const projected = await projectMessages(tx, actor, row, ordered);
    const counts =
      input.view === "room" && !root && ordered.length
        ? await tx
            .select({ rootId: messages.threadRootId, count: count() })
            .from(messages)
            .where(
              and(
                messageScope(row),
                inArray(
                  messages.threadRootId,
                  ordered.map(({ id }) => id),
                ),
              ),
            )
            .groupBy(messages.threadRootId)
        : [];
    const byRoot = new Map(counts.map(({ rootId, count }) => [rootId, count]));
    return {
      messages:
        input.view === "room" && !root
          ? projected.map((message) => ({
              ...message,
              threadReplyCount: byRoot.get(message.id) ?? 0,
            }))
          : projected,
      ...(input.view === "room" &&
        !root && {
          latestSequence:
            row.lastSequence > 0n ? String(row.lastSequence) : null,
        }),
      older: hasOlder ? String(first) : null,
      newer: hasNewer ? String(last) : null,
    };
  }

  return {
    async listAgentChannels(actor: AgentActor, cursor: number, limit: number) {
      return db
        .select({ id: conversations.id, name: conversations.name })
        .from(conversations)
        .where(chatScope(db, actor, actor.projectId))
        .orderBy(asc(conversations.name), asc(conversations.id))
        .offset(cursor)
        .limit(limit + 1);
    },
    agentHistory(
      actor: AgentActor,
      id: string,
      input: { before?: string; after?: string; limit: number },
    ) {
      return db.transaction(
        async (tx) => {
          const row = await requireConversation(tx, actor, actor.projectId, id);
          const quote = alias(messages, "quoted_message");
          const quotedAuthor = alias(user, "quoted_author");
          const selected = await tx
            .select({
              id: messages.id,
              sequence: messages.sequence,
              body: messages.body,
              author: person,
              createdAt: messages.createdAt,
              version: messages.version,
              omittedAttachments: messages.attachmentCount,
              quote: {
                id: quote.id,
                text: quote.body,
                authorId: quotedAuthor.id,
                authorName: quotedAuthor.name,
                authorKind: quotedAuthor.principalKind,
              },
            })
            .from(messages)
            .innerJoin(user, eq(user.id, messages.authorId))
            .leftJoin(
              quote,
              and(
                eq(quote.id, messages.quoteId),
                eq(quote.projectId, row.projectId),
                eq(quote.conversationId, row.id),
                isNull(quote.deletedAt),
              ),
            )
            .leftJoin(quotedAuthor, eq(quotedAuthor.id, quote.authorId))
            .where(
              and(
                messageScope(row),
                isNull(messages.deletedAt),
                input.after === undefined
                  ? undefined
                  : gt(messages.sequence, BigInt(input.after)),
                input.before === undefined
                  ? undefined
                  : lt(messages.sequence, BigInt(input.before)),
              ),
            )
            .orderBy(
              input.after === undefined
                ? desc(messages.sequence)
                : asc(messages.sequence),
            )
            .limit(input.limit + 1);
          return selected.map((entry) => ({
            ...entry,
            sequence: String(entry.sequence),
            body: agentText(entry.body ?? ""),
            quote: entry.quote?.id
              ? {
                  id: entry.quote.id,
                  excerpt: snippet(agentText(entry.quote.text ?? "")),
                  author: {
                    id: entry.quote.authorId,
                    name: entry.quote.authorName,
                    kind: entry.quote.authorKind,
                  },
                }
              : null,
          }));
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    unreadSummary(actor: HumanActor) {
      if (actor.kind !== "human") throw chatUnavailable();
      return db
        .select({
          projectId: conversations.projectId,
          unread: sql<number>`sum(${unreadCount(actor)})`.mapWith(Number),
        })
        .from(conversations)
        .leftJoin(
          reads,
          and(
            eq(reads.conversationId, conversations.id),
            eq(reads.userId, actor.id),
          ),
        )
        .where(chatScope(db, actor, conversations.projectId))
        .groupBy(conversations.projectId);
    },
    async advanceSurface(
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof chatSurfaceRead>,
    ) {
      const value = BigInt(input.sequence);
      const { row, changed } = await write(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        const [viewed] = await tx
          .select({ id: messages.id })
          .from(messages)
          .where(
            and(
              messageScope(row),
              eq(messages.sequence, value),
              input.threadRootId
                ? eq(messages.threadRootId, input.threadRootId)
                : isNull(messages.threadRootId),
            ),
          );
        if (!viewed) throw chatUnavailable();
        const changed = await tx
          .insert(surfaceReads)
          .values({
            projectId,
            conversationId: id,
            userId: actor.id,
            surfaceId: input.threadRootId ?? id,
            sequence: value,
          })
          .onConflictDoUpdate({
            target: [
              surfaceReads.conversationId,
              surfaceReads.userId,
              surfaceReads.surfaceId,
            ],
            set: { sequence: value },
            setWhere: lt(surfaceReads.sequence, value),
          })
          .returning({ id: surfaceReads.conversationId });
        return { row, changed: changed.length > 0 };
      });
      if (changed) notify(actor, row, "read");
      return { id };
    },
    list(actor: HumanActor, projectId: string) {
      return read(actor, projectId, async (tx) => {
        const rows = await tx
          .select({
            id: conversations.id,
            kind: conversations.kind,
            name: conversations.name,
            seedKey: conversations.seedKey,
            peer: { id: peer.id, name: peer.name },
            unread: unreadCount(actor).mapWith(Number),
          })
          .from(conversations)
          .leftJoin(peer, eq(peer.id, peerId(actor)))
          .leftJoin(
            reads,
            and(
              eq(reads.conversationId, conversations.id),
              eq(reads.userId, actor.id),
            ),
          )
          .where(chatScope(tx, actor, projectId))
          .orderBy(asc(conversations.createdAt), asc(conversations.id));
        const defaultId = rows.find((row) => row.seedKey === "general")?.id;
        if (!defaultId) throw chatUnavailable();
        return {
          defaultId,
          conversations: rows.map((row) => ({
            id: row.id,
            kind: row.kind,
            peer: row.peer,
            unread: row.unread,
            name: row.peer?.name ?? row.name!,
          })),
        };
      });
    },
    detail(actor: HumanActor, projectId: string, id: string) {
      return read(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        const participants = await tx
          .select(person)
          .from(members)
          .innerJoin(user, eq(user.id, members.userId))
          .where(
            and(
              eq(members.projectId, projectId),
              row.kind === "dm"
                ? inArray(members.userId, [row.firstUser!, row.secondUser!])
                : undefined,
            ),
          )
          .orderBy(asc(user.name), asc(user.id));
        const [createdBy] = row.createdBy
          ? await tx
              .select({ id: creator.id, name: creator.name })
              .from(creator)
              .where(eq(creator.id, row.createdBy))
          : [];
        const teammate =
          row.kind === "dm"
            ? participants.find((p) => p.id !== actor.id)!
            : null;
        return {
          id,
          kind: row.kind,
          name: teammate?.name ?? row.name!,
          peer: teammate,
          unread: 0,
          createdAt: row.createdAt.toISOString(),
          creator: createdBy ?? null,
          members: participants,
        };
      });
    },
    async create(
      actor: HumanActor,
      projectId: string,
      input: z.infer<typeof createChatChannel>,
    ) {
      const row = await write(actor, projectId, async (tx) => {
        const [created] = await tx
          .insert(conversations)
          .values({ ...input, projectId, createdBy: actor.id })
          .onConflictDoNothing({
            target: [conversations.projectId, conversations.name],
          })
          .returning();
        if (!created) throw new ProjectError(409, "CHAT_CHANNEL_EXISTS");
        await record(tx, actor, created, "channel_created");
        return created;
      });
      notify(actor, row, "created");
      return { id: row.id };
    },
    async direct(actor: HumanActor, projectId: string, teammateId: string) {
      const { row, created } = await write(actor, projectId, async (tx) => {
        if (
          teammateId === actor.id ||
          !(
            await chatMembership(
              tx,
              { kind: "human", id: teammateId },
              projectId,
            )
          )[0]
        )
          throw chatUnavailable();
        const [firstUser, secondUser] = [actor.id, teammateId].sort((a, b) =>
          Buffer.compare(Buffer.from(a), Buffer.from(b)),
        );
        const [existing] = await tx
          .select()
          .from(conversations)
          .where(
            and(
              chatScope(tx, actor, projectId),
              eq(conversations.kind, "dm"),
              eq(conversations.firstUser, firstUser!),
              eq(conversations.secondUser, secondUser!),
            ),
          );
        if (existing) return { row: existing, created: false };
        const [row] = await tx
          .insert(conversations)
          .values({
            kind: "dm",
            projectId,
            firstUser,
            secondUser,
            createdBy: actor.id,
          })
          .returning();
        return { row: row!, created: true };
      });
      if (created) notify(actor, row, "created");
      return { id: row.id };
    },
    history(
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof chatPage>,
    ) {
      return read(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        return messagePage(tx, actor, row, input);
      });
    },
    message(
      actor: HumanActor,
      projectId: string,
      id: string,
      messageId: string,
    ) {
      return read(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        const message = await requireMessage(tx, row, messageId);
        return (await projectMessages(tx, actor, row, [message]))[0]!;
      });
    },
    thread(
      actor: HumanActor,
      projectId: string,
      id: string,
      rootId: string,
      input: z.infer<typeof chatPage>,
    ) {
      return read(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        const root = await requireMessage(tx, row, rootId, true);
        if (root.threadRootId) throw chatUnavailable();
        return {
          ...(await messagePage(tx, actor, row, input, root)),
          root: (await projectMessages(tx, actor, row, [root]))[0]!,
        };
      });
    },
    async send(
      actor: ChatActor,
      projectId: string,
      id: string,
      rawInput: z.input<typeof chatSend>,
    ) {
      if (
        actor.kind === "agent" &&
        (rawInput.attachmentIds?.length ||
          rawInput.mentionIds?.length ||
          rawInput.threadRootId ||
          !rawInput.body.trim())
      )
        throw new ProjectError(400, "INVALID_CHAT_INPUT");
      const input = {
        ...rawInput,
        attachmentIds: rawInput.attachmentIds ?? [],
      };
      const fingerprint = createHash("sha256")
        .update(
          JSON.stringify({
            body: input.body,
            ...(input.mentionIds?.length && {
              mentionIds: [...input.mentionIds].sort(),
            }),
            quoteId: input.quoteId ?? null,
            attachmentIds: input.attachmentIds,
            ...(input.threadRootId && { threadRootId: input.threadRootId }),
          }),
        )
        .digest("hex");
      const result = await write(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        const [prior] = await tx
          .select({
            id: messages.id,
            conversationId: messages.conversationId,
            body: messages.body,
            quoteId: messages.quoteId,
            threadRootId: messages.threadRootId,
            attachmentFingerprint: messages.attachmentFingerprint,
          })
          .from(messages)
          .where(
            and(
              actor.kind === "agent"
                ? and(
                    eq(messages.projectId, projectId),
                    isNull(messages.deletedAt),
                  )
                : messageScope(row),
              eq(messages.authorId, actor.id),
              eq(messages.submissionId, input.submissionId),
            ),
          );
        if (prior) {
          const matches =
            prior.attachmentFingerprint !== null
              ? prior.attachmentFingerprint === fingerprint
              : prior.body === input.body &&
                prior.quoteId === (input.quoteId ?? null) &&
                prior.threadRootId === (input.threadRootId ?? null) &&
                input.attachmentIds.length === 0 &&
                !input.mentionIds?.length;
          if (!matches || prior.conversationId !== row.id)
            throw new ProjectError(409, "CHAT_SUBMISSION_CONFLICT");
          return { receipt: { id: prior.id }, row, created: false };
        }
        const mentionIds = input.mentionIds ?? [];
        if (mentionIds.length) {
          if (row.kind === "dm" || mentionIds.includes(actor.id))
            throw chatUnavailable();
          const eligible = await tx
            .select({ id: members.userId })
            .from(members)
            .where(
              and(
                eq(members.projectId, projectId),
                inArray(members.userId, mentionIds),
              ),
            );
          if (eligible.length !== mentionIds.length) throw chatUnavailable();
        }
        if (input.quoteId) await requireMessage(tx, row, input.quoteId);
        if (input.threadRootId) {
          const root = await requireMessage(tx, row, input.threadRootId);
          if (root.threadRootId) throw chatUnavailable();
        }
        const sequence = row.lastSequence + 1n;
        await tx
          .update(conversations)
          .set({ lastSequence: sequence })
          .where(eq(conversations.id, id));
        const [receipt] = await tx
          .insert(messages)
          .values({
            body: input.body,
            quoteId: input.quoteId,
            threadRootId: input.threadRootId,
            submissionId: input.submissionId,
            attachmentCount: input.attachmentIds.length,
            attachmentFingerprint: fingerprint,
            notificationPendingAt: queueNative ? now : null,
            projectId,
            conversationId: id,
            sequence,
            authorId: actor.id,
            createdAt: now,
          })
          .returning({ id: messages.id });
        if (mentionIds.length) {
          await tx
            .insert(chatMentionTargets)
            .values(
              mentionIds.map((userId) => ({ userId, messageId: receipt!.id })),
            );
        }
        if (input.attachmentIds.length)
          await attachFiles(
            tx,
            projectId,
            id,
            actor.id,
            receipt!.id,
            input.attachmentIds,
            files?.policy,
          );
        return { receipt: receipt!, row, created: true };
      });
      if (result.created)
        notify(
          actor,
          result.row,
          "message",
          result.receipt.id,
          input.threadRootId,
        );
      return result.receipt;
    },
    async changeMessage(
      actor: ChatActor,
      projectId: string,
      id: string | undefined,
      messageId: string,
      input: z.infer<typeof chatEdit> | { version: number },
    ) {
      if (actor.kind === "agent" && !("body" in input)) throw chatUnavailable();
      const { row, removedIds } = await write(actor, projectId, async (tx) => {
        const [target] =
          id === undefined && actor.kind === "agent"
            ? await tx
                .select({ channel: messages.conversationId })
                .from(messages)
                .innerJoin(
                  conversations,
                  and(
                    eq(messages.projectId, conversations.projectId),
                    eq(messages.conversationId, conversations.id),
                  ),
                )
                .where(
                  and(
                    chatScope(tx, actor, projectId),
                    eq(messages.id, messageId),
                    isNull(messages.deletedAt),
                  ),
                )
            : [];
        const channelId = id ?? target?.channel;
        if (!channelId) throw chatUnavailable();
        const row = await requireConversation(tx, actor, projectId, channelId);
        const message = await requireMessage(tx, row, messageId);
        if (message.authorId !== actor.id) throw chatUnavailable();
        if (message.version !== input.version)
          throw new ProjectError(409, "CHAT_MESSAGE_CONFLICT");
        const edit = "body" in input;
        if (edit && message.attachmentCount === 0 && !input.body.trim())
          throw new ProjectError(400, "INVALID_CHAT_INPUT");
        await tx
          .update(messages)
          .set({
            version: message.version + 1,
            ...(edit
              ? { body: input.body, editedAt: now }
              : {
                  body: null,
                  quoteId: null,
                  attachmentCount: 0,
                  deletedAt: now,
                  deletedBy: actor.id,
                }),
          })
          .where(eq(messages.id, messageId));
        let removedIds: string[] = [];
        if (!edit) {
          await tx.delete(reactions).where(eq(reactions.messageId, messageId));
          const removed = await removeFiles(
            tx,
            projectId,
            channelId,
            messageId,
            actor.id,
          );
          removedIds = removed.map((r) => r.id);
        }
        await record(
          tx,
          actor,
          row,
          edit ? "message_edited" : "message_deleted",
          messageId,
        );
        return { row, removedIds };
      });
      if (removedIds.length) files?.interrupt(removedIds);
      notify(actor, row, "message");
      return { id: messageId };
    },
    async removeAttachment(
      actor: HumanActor,
      projectId: string,
      id: string,
      messageId: string,
      fileId: string,
      version: number,
    ) {
      const row = await write(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        const message = await requireMessage(tx, row, messageId);
        if (message.authorId !== actor.id) throw chatUnavailable();
        if (message.version !== version)
          throw new ProjectError(409, "CHAT_MESSAGE_CONFLICT");
        if (message.attachmentCount <= 1 && !message.body?.trim())
          throw new ProjectError(409, "CANNOT_REMOVE_LAST_ATTACHMENT");
        const removed = await removeFiles(
          tx,
          projectId,
          id,
          messageId,
          actor.id,
          fileId,
        );
        if (removed.length === 0) throw chatUnavailable();
        await tx
          .update(messages)
          .set({
            attachmentCount: message.attachmentCount - 1,
            version: message.version + 1,
          })
          .where(eq(messages.id, messageId));
        await record(tx, actor, row, "message_edited", messageId);
        return row;
      });
      files?.interrupt([fileId]);
      notify(actor, row, "message");
      return { id: messageId };
    },
    async react(
      actor: HumanActor,
      projectId: string,
      id: string,
      messageId: string,
      emoji: string | null,
    ) {
      const { row, changed } = await write(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        await requireMessage(tx, row, messageId);
        const scope = and(
          eq(reactions.messageId, messageId),
          eq(reactions.actorId, actor.id),
        );
        const result =
          emoji === null
            ? await tx
                .delete(reactions)
                .where(scope)
                .returning({ id: reactions.messageId })
            : await tx
                .insert(reactions)
                .values({
                  projectId,
                  conversationId: id,
                  messageId,
                  actorId: actor.id,
                  emoji,
                  updatedAt: now,
                })
                .onConflictDoUpdate({
                  target: [reactions.messageId, reactions.actorId],
                  set: { emoji, updatedAt: now },
                  setWhere: ne(reactions.emoji, emoji),
                })
                .returning({ id: reactions.messageId });
        return { row, changed: result.length > 0 };
      });
      if (changed) notify(actor, row, "reaction");
      return { id: messageId };
    },
    async advance(
      actor: HumanActor,
      projectId: string,
      id: string,
      value: string,
    ) {
      const sequence = BigInt(value);
      const { row, changed } = await write(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        if (sequence > row.lastSequence) throw chatUnavailable();
        const changed = await tx
          .insert(reads)
          .values({ projectId, conversationId: id, userId: actor.id, sequence })
          .onConflictDoUpdate({
            target: [reads.conversationId, reads.userId],
            set: { sequence },
            setWhere: lt(reads.sequence, sequence),
          })
          .returning({ id: reads.conversationId });
        return { row, changed: changed.length > 0 };
      });
      if (changed) notify(actor, row, "read");
      return { id };
    },
    search(
      actor: HumanActor,
      projectId: string,
      input: z.infer<typeof chatSearch>,
    ) {
      return read(actor, projectId, async (tx) => {
        if (input.conversationId)
          await requireConversation(tx, actor, projectId, input.conversationId);
        const rows = await tx
          .select({
            id: messages.id,
            conversationId: conversations.id,
            kind: conversations.kind,
            date: messageDate,
            name: sql<string>`coalesce(${conversations.name}, ${peer.name})`,
            body: messages.body,
          })
          .from(conversations)
          .innerJoin(
            messages,
            and(
              eq(messages.projectId, conversations.projectId),
              eq(messages.conversationId, conversations.id),
            ),
          )
          .leftJoin(peer, eq(peer.id, peerId(actor)))
          .where(
            and(
              chatScope(tx, actor, projectId),
              isNull(messages.deletedAt),
              sql`position(lower(${input.term}) in lower(${messages.body})) > 0`,
              input.conversationId
                ? eq(conversations.id, input.conversationId)
                : undefined,
              input.before
                ? sql`(${messageDate}, ${messages.id}) < (${input.before.date}::timestamptz, ${input.before.id}::uuid)`
                : undefined,
            ),
          )
          .orderBy(desc(messageDate), desc(messages.id))
          .limit(input.limit + 1);
        const matches = rows
          .slice(0, input.limit)
          .map(({ body, date, ...row }) => ({
            ...row,
            date: date.toISOString(),
            excerpt: snippet(body!),
          }));
        const last = matches.at(-1);
        return {
          matches,
          next:
            last && rows.length > input.limit
              ? { date: last.date, id: last.id }
              : null,
        };
      });
    },
    overview(actor: HumanActor, projectId: string) {
      return read(actor, projectId, async (tx) => {
        const rows = await tx
          .select({
            id: messages.id,
            conversationId: conversations.id,
            name: conversations.name,
            date: messages.createdAt,
            body: messages.body,
            attachmentCount: messages.attachmentCount,
            author: {
              id: author.id,
              name: author.name,
              kind: author.principalKind,
            },
          })
          .from(messages)
          .innerJoin(
            conversations,
            and(
              eq(conversations.projectId, messages.projectId),
              eq(conversations.id, messages.conversationId),
            ),
          )
          .innerJoin(author, eq(author.id, messages.authorId))
          .where(
            and(
              eq(messages.projectId, projectId),
              eq(conversations.kind, "shared"),
              isNull(messages.deletedAt),
            ),
          )
          .orderBy(desc(messages.createdAt), desc(messages.id))
          .limit(5);
        return rows.map(({ body, attachmentCount, name, date, ...row }) => ({
          ...row,
          name: name!,
          kind: "shared" as const,
          date: date.toISOString(),
          excerpt:
            snippet(body!)
              .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
              .replace(/[`*_~#]/g, "") ||
            (attachmentCount > 0 ? "Attachment" : ""),
        }));
      });
    },
    sharedLinks(
      actor: HumanActor,
      projectId: string,
      id: string,
      input: z.infer<typeof chatLinksPage>,
    ) {
      return read(actor, projectId, async (tx) => {
        const row = await requireConversation(tx, actor, projectId, id);
        const page = await tx
          .select({
            id: messages.id,
            body: messages.body,
            sequence: messages.sequence,
            date: messages.createdAt,
            author: { id: user.id, name: user.name },
          })
          .from(messages)
          .innerJoin(user, eq(user.id, messages.authorId))
          .where(
            and(
              messageScope(row),
              isNull(messages.deletedAt),
              input.before
                ? lt(messages.sequence, BigInt(input.before))
                : undefined,
              sql`${messages.body} ~* 'https?://'`,
            ),
          )
          .orderBy(desc(messages.sequence))
          .limit(input.limit + 1);
        const selected = page.slice(0, input.limit);
        return {
          links: selected.flatMap((m) =>
            links(m.body!).map((url) => ({
              url,
              messageId: m.id,
              author: m.author,
              date: m.date.toISOString(),
            })),
          ),
          next:
            page.length > input.limit
              ? String(selected.at(-1)!.sequence)
              : null,
        };
      });
    },
  };
}
