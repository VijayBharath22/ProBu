import { projectApi } from "../projects/api";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { ChatConversation } from "@probu/contracts";
import { Button } from "@/components/ui/button";
import { Paper } from "@/components/ui/paper";
import { projectPath } from "../workspace/workspace-model";
import { Composer, MessageRow, messageDay } from "./conversation";
import { ChatLoading } from "./project-chat";
import { chatKey, liveChatApi } from "./api";
import type { Message } from "./chat-model";
import type { useChatRealtime } from "./use-chat-realtime";
import {
  attachmentToFile,
  channel,
  denied,
  face,
  toMessage,
  type ChatProps,
  type HistoryCursor,
  type Pending,
  type Scratch,
} from "./live-model";
import { abortRoomUploads, useAttachments } from "./use-attachments";

export function LiveRoom({
  project,
  viewer,
  row,
  path,
  target,
  replyToTarget,
  threadRoot,
  openThread,
  scratch,
  realtime,
}: ChatProps & {
  row: ChatConversation;
  path: string;
  target?: string;
  replyToTarget?: boolean;
  threadRoot?: string;
  openThread?: (messageId: string) => void;
  scratch: Scratch;
  realtime: ReturnType<typeof useChatRealtime>;
}) {
  const projectId = project.slug;
  const id = row.id;
  const query = useQueryClient();
  const scopeId = threadRoot ? `${id}/${threadRoot}` : id;
  const latestPath = threadRoot
    ? `${path}?thread=${encodeURIComponent(threadRoot)}`
    : path;
  const key = [...chatKey(projectId, viewer.id), "conversation", id];
  const history = useInfiniteQuery({
    queryKey: [...key, "history", threadRoot ?? "room", target ?? "latest"],
    initialPageParam: (target ? { around: target } : {}) as HistoryCursor,
    queryFn: async ({ pageParam, signal }) =>
      threadRoot
        ? liveChatApi.thread(projectId, id, threadRoot, pageParam, signal)
        : {
            ...(await liveChatApi.history(
              projectId,
              id,
              { ...pageParam, view: "room" },
              signal,
            )),
            root: undefined,
          },
    getNextPageParam: (page): HistoryCursor | undefined =>
      page.older ? { before: page.older } : undefined,
    getPreviousPageParam: (page): HistoryCursor | undefined =>
      page.newer ? { after: page.newer } : undefined,
    retry: false,
    refetchInterval: realtime.connected ? false : 8000,
  });
  const [, redraw] = useState(0);
  const [error, setError] = useState("");
  const [quoteId, setQuoteId] = useState(scratch.quotes.get(scopeId));
  const field = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const initialized = useRef("");
  const pinned = useRef(true);
  const anchor = useRef<{ id: string; offset: number } | undefined>(undefined);
  const advanced = useRef(0n);
  const lastReadFailure = useRef(0);
  const advancing = useRef(false);
  const readTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const typingAt = useRef(0);
  const reacting = useRef(new Set<string>());
  const options = history.data?.pages ?? [];
  const latest = Boolean(options.length && !options[0]?.newer);
  const root = options[0]?.root;
  const messages = [
    ...new Map(
      options.flatMap((page) => page.messages).map((m) => [m.id, m]),
    ).values(),
  ].sort((a, b) => (BigInt(a.sequence) < BigInt(b.sequence) ? -1 : 1));
  const seen = new Set(
    messages.flatMap((m) => (m.submissionId ? [m.submissionId] : [])),
  );
  const queued = (scratch.sends.get(scopeId) ?? []).filter(
    (item) => !seen.has(item.key),
  );
  const policyQuery = useQuery({
    queryKey: [...key, "upload-policy"],
    queryFn: ({ signal }) => liveChatApi.uploadPolicy(projectId, id, signal),
    retry: false,
    staleTime: 60_000,
  });
  const displayed = root ? [root, ...messages] : messages;
  const rows = displayed.map((m) => toMessage(m, projectId, id));
  const teammates = useQuery({
    queryKey: [...key, "mention-people"],
    queryFn: ({ signal }) => projectApi.members(projectId, signal),
    enabled: row.kind !== "dm",
  });
  const people = new Map([[viewer.id, viewer]]);
  for (const m of displayed) {
    people.set(m.author.id, face(m.author));
    if (m.quote?.available) people.set(m.quote.author.id, face(m.quote.author));
    for (const reaction of m.reactions)
      people.set(reaction.actor.id, face(reaction.actor));
  }
  if (latest)
    rows.push(
      ...queued.map((item): Message => ({
        id: item.id ?? item.key,
        author: viewer.id,
        body: item.body,
        date: item.date,
        pending: item.state === "retry" ? "retry" : "sending",
        replyToMessageId: item.quoteId,
        submissionId: item.key,
        files: item.attachments?.map((att) => attachmentToFile(att)),
      })),
    );
  const c = channel(row, viewer.id, rows);
  const data = { viewer: viewer.id, people: [...people.values()] };
  const quote = rows.find((m) => m.id === quoteId && !m.deleted && !m.pending);
  const lastDisplayed = messages.at(-1)?.sequence;
  const targetSequence = messages.find(
    (message) => message.id === target,
  )?.sequence;
  const active = useRef(true);
  const needsRefresh = useRef(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const refreshRef = useRef<() => void>(() => {});
  refreshRef.current = () => {
    if (!active.current) return;
    void query.invalidateQueries({ queryKey: key });
    void query.invalidateQueries({
      queryKey: [...chatKey(projectId, viewer.id), "list"],
    });
  };
  function refresh() {
    if (!active.current) return;
    needsRefresh.current = true;
    if (!refreshTimer.current)
      refreshTimer.current = setTimeout(() => {
        refreshTimer.current = undefined;
        needsRefresh.current = false;
        refreshRef.current();
      }, 100);
  }
  function syncRead() {
    const visibleSequence = () => {
      const viewport = list.current;
      if (
        !viewport ||
        viewport.closest('[aria-hidden="true"], [inert]') ||
        document.visibilityState !== "visible" ||
        !document.hasFocus()
      )
        return;
      if (!target) return latest && pinned.current ? lastDisplayed : undefined;
      const row = viewport.querySelector<HTMLElement>(
        `article[data-message="${CSS.escape(target)}"]`,
      );
      const bounds = viewport.getBoundingClientRect();
      const message = row?.getBoundingClientRect();
      return message &&
        message.bottom > bounds.top &&
        message.top < bounds.bottom
        ? targetSequence
        : undefined;
    };
    if (readTimer.current || advancing.current) return;
    const sequence = visibleSequence();
    if (!sequence || BigInt(sequence) <= advanced.current) return;
    readTimer.current = setTimeout(
      async () => {
        readTimer.current = undefined;
        const currentSequence = visibleSequence();
        if (
          !active.current ||
          !currentSequence ||
          BigInt(currentSequence) <= advanced.current
        )
          return;
        advancing.current = true;
        try {
          await liveChatApi.read(projectId, id, currentSequence, threadRoot);
          advanced.current = BigInt(currentSequence);
          lastReadFailure.current = 0;
          void query.invalidateQueries({
            queryKey: [...chatKey(projectId, viewer.id), "list"],
          });
          void query.invalidateQueries({ queryKey: ["notification-summary"] });
        } catch (failure) {
          lastReadFailure.current = Date.now();
          if (denied(failure)) refresh();
        } finally {
          advancing.current = false;
          if (active.current) redraw((tick) => tick + 1);
        }
      },
      Math.max(350, 7500 - (Date.now() - lastReadFailure.current)),
    );
  }
  useEffect(
    () => () => {
      clearTimeout(readTimer.current);
      readTimer.current = undefined;
    },
    [target, latest, lastDisplayed, targetSequence],
  );
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      clearTimeout(readTimer.current);
      clearTimeout(refreshTimer.current);
      if (needsRefresh.current) {
        needsRefresh.current = false;
        void query.invalidateQueries({
          queryKey: [...chatKey(projectId, viewer.id), "conversation", id],
        });
      }
    };
  }, [query, projectId, viewer.id, id]);
  useEffect(() => {
    if (!seen.size) return;
    const old = scratch.sends.get(scopeId);
    if (old)
      scratch.sends.set(
        scopeId,
        old.filter((item) => !seen.has(item.key)),
      );
  });
  useEffect(() => {
    if ((!threadRoot && target) || !denied(history.error)) return;
    scratch.drafts.delete(scopeId);
    scratch.mentionDrafts.delete(scopeId);
    scratch.quotes.delete(scopeId);
    scratch.sends.delete(scopeId);
    scratch.positions.delete(scopeId);
    abortRoomUploads(scratch, scopeId);
  }, [history.error, scopeId, scratch, target, threadRoot]);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const viewportKey = target ?? scopeId;
    if (initialized.current !== viewportKey) {
      initialized.current = viewportKey;
      const hit = target
        ? [...el.querySelectorAll<HTMLElement>("article")].find(
            (node) => node.dataset.message === target,
          )
        : undefined;
      if (hit) {
        hit.scrollIntoView({ block: "center" });
        pinned.current = false;
      } else {
        el.scrollTop = scratch.positions.get(scopeId) ?? el.scrollHeight;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 20;
      }
    } else if (anchor.current) {
      const current = anchor.current;
      const node = [...el.querySelectorAll<HTMLElement>("article")].find(
        (item) => item.dataset.message === current.id,
      );
      if (node)
        el.scrollTop += node.getBoundingClientRect().top - current.offset;
      anchor.current = undefined;
    } else if (latest && !target && pinned.current) {
      el.scrollTop = el.scrollHeight;
      pinned.current = true;
    }
  }, [scopeId, target, latest, lastDisplayed, rows.length, scratch]);

  useEffect(() => {
    syncRead();
    window.addEventListener("focus", syncRead);
    document.addEventListener("visibilitychange", syncRead);
    return () => {
      window.removeEventListener("focus", syncRead);
      document.removeEventListener("visibilitychange", syncRead);
    };
  });
  useEffect(() => {
    if (!replyToTarget || !target || !targetSequence) return;
    scratch.quotes.set(scopeId, target);
    setQuoteId(target);
    field.current?.focus({ preventScroll: true });
  }, [replyToTarget, target, targetSequence, scratch, scopeId]);

  const uploads = useAttachments({
    projectId,
    roomId: id,
    scopeId,
    scratch,
    policy: policyQuery.data,
    onAccessLost: refresh,
  });
  function clearQuote() {
    scratch.quotes.delete(scopeId);
    setQuoteId(undefined);
  }
  function reply(messageId: string) {
    scratch.quotes.set(scopeId, messageId);
    setQuoteId(messageId);
    field.current?.focus({ preventScroll: true });
  }
  function updateQueue(item: Pending) {
    const previous = scratch.sends.get(scopeId) ?? [];
    const existing = previous.findIndex((entry) => entry.key === item.key);
    if (existing === -1) scratch.sends.set(scopeId, [...previous, item]);
    else
      scratch.sends.set(
        scopeId,
        previous.map((entry) => (entry.key === item.key ? item : entry)),
      );
    if (active.current) redraw((tick) => tick + 1);
  }
  async function deliver(item: Pending) {
    updateQueue({ ...item, state: "sending" });
    try {
      const receipt = await liveChatApi.send(projectId, id, {
        body: item.body,
        attachmentIds: item.attachmentIds,
        quoteId: item.quoteId,
        mentionIds: item.mentionIds,
        threadRootId: threadRoot,
        submissionId: item.key,
      });
      if (scratch.sends.get(scopeId)?.some((entry) => entry.key === item.key))
        updateQueue({ ...item, state: "sent", id: receipt.id });
      if (active.current) refresh();
      else if (scratch.sends.has(scopeId))
        void query.invalidateQueries({ queryKey: key });
    } catch (failure) {
      if (scratch.sends.get(scopeId)?.some((entry) => entry.key === item.key))
        updateQueue({ ...item, state: "retry" });
      if (active.current)
        setError(
          denied(failure)
            ? "Message could not be sent. The conversation or reply may have changed."
            : "Message could not be sent. Retry from the message row.",
        );
      if (denied(failure)) refresh();
    }
  }
  async function react(m: Message, emoji: string) {
    if (reacting.current.has(m.id)) return false;
    reacting.current.add(m.id);
    setError("");
    try {
      await liveChatApi.react(
        projectId,
        id,
        m.id,
        m.reactions?.[viewer.id] === emoji ? null : emoji,
      );
      await query.invalidateQueries({ queryKey: key });
      return true;
    } catch {
      setError("Reaction could not be saved. Try again.");
      refresh();
      return false;
    } finally {
      reacting.current.delete(m.id);
    }
  }
  function typing(on: boolean) {
    if (!on || Date.now() - typingAt.current > 2200) {
      realtime.typing(on);
      typingAt.current = on ? Date.now() : 0;
    }
  }
  function loadOlder() {
    const el = list.current;
    const visible =
      el &&
      [...el.querySelectorAll<HTMLElement>("article")].find(
        (node) =>
          node.getBoundingClientRect().bottom > el.getBoundingClientRect().top,
      );
    if (visible?.dataset.message)
      anchor.current = {
        id: visible.dataset.message,
        offset: visible.getBoundingClientRect().top,
      };
    void history.fetchNextPage({ cancelRefetch: false });
  }

  if (history.isPending) return <ChatLoading />;
  if (history.isError && (!history.data || denied(history.error)))
    return (
      <Paper className="workspace-page" role="alert">
        {denied(history.error) ? (
          <>
            {threadRoot
              ? "Thread unavailable."
              : target
                ? "Message unavailable."
                : "Conversation unavailable."}{" "}
            <Link
              to={target || threadRoot ? path : projectPath(project, "chat")}
            >
              {target || threadRoot ? "Back to conversation" : "Back to Chat"}
            </Link>
          </>
        ) : (
          <>
            Chat history unavailable.{" "}
            <Button onClick={() => void history.refetch()}>Retry</Button>
          </>
        )}
      </Paper>
    );
  const others =
    realtime.presence?.online.filter((member) => member !== viewer.id) ?? [];
  const typists =
    realtime.presence?.typing.filter((member) => member !== viewer.id) ?? [];
  const typingNames = typists
    .map(
      (member) =>
        people.get(member)?.name ??
        (row.peer?.id === member ? row.peer.name : null),
    )
    .filter(Boolean);
  return (
    <>
      <Paper tilt={false} stock="graph" className="chat-paper">
        <div
          className="chat-history"
          data-thread-root={threadRoot}
          data-reading={(latest && !target) || undefined}
          ref={list}
          tabIndex={0}
          role="region"
          aria-label={threadRoot ? "Thread history" : "Message history"}
          onScroll={(event) => {
            const el = event.currentTarget;
            const wasPinned = pinned.current;
            pinned.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 20;
            if (wasPinned !== pinned.current) redraw((n) => n + 1);
            if (pinned.current && latest) scratch.positions.delete(scopeId);
            else scratch.positions.set(scopeId, el.scrollTop);
            syncRead();
          }}
        >
          {history.hasNextPage && (
            <Button
              size="xs"
              variant="outline"
              disabled={history.isFetching}
              onClick={loadOlder}
            >
              Load earlier messages
            </Button>
          )}
          {history.isError && (
            <p role="alert">
              Some messages could not be refreshed.{" "}
              <button onClick={() => void history.refetch()}>Retry</button>
            </p>
          )}
          {!rows.length && (
            <p>
              Start the conversation in{" "}
              {row.kind === "dm" ? row.name : "#" + row.name}.
            </p>
          )}
          {rows.map((m, i) => (
            <div
              key={m.id}
              className={target === m.id ? "chat-target" : undefined}
            >
              {(!i || messageDay(rows[i - 1]!) !== messageDay(m)) && (
                <div className="chat-date">{messageDay(m)}</div>
              )}
              <MessageRow
                data={data}
                m={m}
                c={c}
                path={path}
                reply={reply}
                root={threadRoot}
                open={openThread}
                onRetry={() => {
                  const item = queued.find(
                    (entry) => entry.key === m.submissionId,
                  );
                  if (item) void deliver(item);
                }}
                onReact={(emoji) => react(m, emoji)}
                onEdit={async (body, version) => {
                  try {
                    await liveChatApi.edit(projectId, id, m.id, body, version!);
                  } finally {
                    refresh();
                  }
                }}
                onDelete={async () => {
                  try {
                    await liveChatApi.remove(projectId, id, m.id, m.version!);
                  } finally {
                    refresh();
                  }
                }}
                onRemoveFile={async (fileId) => {
                  try {
                    await liveChatApi.removeAttachment(
                      projectId,
                      id,
                      m.id,
                      fileId,
                      m.version!,
                    );
                  } finally {
                    refresh();
                  }
                }}
              />
            </div>
          ))}
          {history.hasPreviousPage && (
            <Button
              size="xs"
              variant="outline"
              disabled={history.isFetching}
              onClick={() =>
                void history.fetchPreviousPage({ cancelRefetch: false })
              }
            >
              Load newer messages
            </Button>
          )}
        </div>
        {!latest ? (
          <Link className="chat-live-jump" to={latestPath}>
            Jump to latest
          </Link>
        ) : (
          !pinned.current &&
          !target && (
            <button
              className="chat-live-jump"
              onClick={() => {
                const node = list.current;
                if (node) node.scrollTop = node.scrollHeight;
              }}
            >
              Jump to latest
            </button>
          )
        )}
        <div className="chat-live-status" role="status">
          {error ||
            (!realtime.connected
              ? "Live connection unavailable · checking for updates"
              : typists.length
                ? (typingNames.length === typists.length
                    ? typingNames.join(", ")
                    : typists.length === 1
                      ? "A teammate"
                      : "Teammates") +
                  (typists.length === 1 ? " is typing…" : " are typing…")
                : others.length > 0
                  ? others.length + " here now"
                  : "")}
        </div>
      </Paper>
      {root?.deleted ? (
        <p className="chat-thread-closed">
          The original message was deleted. This thread is closed.
        </p>
      ) : (
        <Composer
          drafts={scratch.drafts}
          mentionDrafts={scratch.mentionDrafts}
          people={data.people}
          mentionPeople={
            row.kind !== "dm"
              ? teammates.data
                  ?.filter((member) => member.id !== viewer.id)
                  .map((member) => ({ ...member, tone: "teal" }))
              : undefined
          }
          id={scopeId}
          field={field}
          path={path}
          quote={quote}
          clearQuote={clearQuote}
          live
          onTyping={typing}
          attachments={
            policyQuery.data
              ? {
                  enabled: policyQuery.data.enabled,
                  accept: policyQuery.data.types.join(","),
                  maxAttachments: policyQuery.data.maxAttachments,
                  maxMessageBytes: policyQuery.data.maxMessageBytes,
                  items: uploads.items,
                  onSelect: uploads.addFiles,
                  onRemove: uploads.removeItem,
                  onRetry: (localId) => void uploads.retryItem(localId),
                }
              : undefined
          }
          placeholder={
            threadRoot
              ? "Reply in thread…"
              : "Message " + (row.kind === "dm" ? "" : "#") + row.name + "…"
          }
          send={(text, mentionIds) => {
            if ((threadRoot && !root) || text.length > 16000) return false;
            const ready = uploads.consumeReady();
            if (!text.trim() && ready.length === 0) return false;
            setError("");
            void deliver({
              key: crypto.randomUUID(),
              mentionIds,
              body: text,
              attachmentIds: ready.map((u) => u.fileId!),
              attachments: ready.flatMap((u) =>
                u.attachment ? [u.attachment] : [],
              ),
              quoteId: quote?.id,
              date: new Date().toISOString(),
              state: "sending",
            });
            return true;
          }}
        />
      )}
    </>
  );
}
