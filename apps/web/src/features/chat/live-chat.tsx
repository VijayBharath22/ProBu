import { ConversationNotificationControls } from "../notifications/settings";
import { UnreadBadge, useUnread } from "../notifications/account-realtime";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createChatChannel,
  projectIdSchema,
  type ChatConversation,
} from "@probu/contracts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { projectApi, projectError, projectKey } from "../projects/api";
import { projectPath } from "../workspace/workspace-model";
import { chatKey, liveChatApi } from "./api";
import { chatPath, labels } from "./chat-model";
import { Face } from "./conversation";
import { ConversationInfo } from "./conversation-info";
import { useImmersiveNavigation } from "../workspace/immersive-nav";
import { ChatLoading } from "./project-chat";
import { useKeyboardFit, useListCollapsed } from "./list-collapse";
import { useChatRealtime } from "./use-chat-realtime";
import "./chat.css";

import {
  channel,
  denied,
  face,
  type ChatProps,
  type Scratch,
} from "./live-model";
import { LiveRoom } from "./live-room";
import { abortRoomUploads } from "./use-attachments";

type Panel = "nav" | "new" | "direct" | "search" | "info";

export function LiveChat(props: ChatProps) {
  const { project, viewer } = props;
  const fit = useKeyboardFit<HTMLDivElement>();
  const fitThread = useKeyboardFit<HTMLDivElement>();
  const [collapsed, toggleList] = useListCollapsed(
    viewer.id + ":" + project.slug,
  );
  const projectId = project.slug;
  const unread = useUnread(projectId);
  const { conversationId, segment, messageId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const query = useQueryClient();
  const [panel, setPanel] = useState<Panel>();
  const [scratch] = useState<Scratch>(() => ({
    drafts: new Map(),
    mentionDrafts: new Map(),
    quotes: new Map(),
    sends: new Map(),
    positions: new Map(),
    uploads: new Map(),
  }));
  const focus = useRef<HTMLElement | null>(null);
  const threadFocus = useRef<HTMLElement | null>(null);
  const shell = useImmersiveNavigation();
  const key = chatKey(projectId, viewer.id);
  const list = useQuery({
    queryKey: [...key, "list"],
    queryFn: ({ signal }) => liveChatApi.list(projectId, signal),
    retry: false,
    refetchInterval: 15_000,
  });
  const row = list.data?.conversations.find(
    (item) => item.id === (conversationId ?? list.data?.defaultId),
  );
  const realtime = useChatRealtime(projectId, viewer.id, row?.id);
  const restricted = realtime.lost || denied(list.error);
  const validTarget =
    segment === "messages" && projectIdSchema.safeParse(messageId).success;
  const targetMessage = useQuery({
    queryKey: [...key, "conversation", row?.id, "message", messageId],
    queryFn: ({ signal }) =>
      liveChatApi.message(projectId, row!.id, messageId!, signal),
    enabled: Boolean(row && !restricted && validTarget),
    retry: false,
    refetchInterval: realtime.connected ? false : 8000,
  });
  const params = new URLSearchParams(location.search);
  const selectedThread = projectIdSchema.safeParse(params.get("thread"));
  const linkedThread = targetMessage.isSuccess
    ? targetMessage.data.threadRootId
    : undefined;
  const threadRoot = selectedThread.success
    ? selectedThread.data
    : linkedThread;
  useEffect(() => {
    if (!restricted && (!conversationId || row || !list.isSuccess)) return;
    const id = conversationId ?? row?.id;
    if (!id) return;
    const matchesRoom = (key: string) => key === id || key.startsWith(id + "/");
    for (const store of [
      scratch.drafts,
      scratch.mentionDrafts,
      scratch.quotes,
      scratch.sends,
      scratch.positions,
    ])
      for (const key of store.keys()) if (matchesRoom(key)) store.delete(key);
    for (const key of scratch.uploads.keys())
      if (matchesRoom(key))
        abortRoomUploads(scratch, key, restricted ? undefined : projectId);
    query.removeQueries({
      queryKey: [...chatKey(projectId, viewer.id), "conversation", id],
    });
  }, [
    restricted,
    conversationId,
    row,
    list.isSuccess,
    scratch,
    query,
    projectId,
    viewer.id,
  ]);
  useEffect(() => {
    return () => {
      for (const roomId of [...scratch.uploads.keys()]) {
        abortRoomUploads(scratch, roomId, projectId);
      }
    };
  }, [projectId, scratch]);
  const select = (id: string) => {
    setPanel(undefined);
    navigate(chatPath(project, id));
  };
  const show = (next: Panel) => {
    if (!panel) focus.current = document.activeElement as HTMLElement;
    setPanel(next);
  };
  if (list.isPending) return <ChatLoading />;
  if (list.isError && (!list.data || denied(list.error)))
    return (
      <Paper className="workspace-page" role="alert">
        Chat unavailable.{" "}
        <Button onClick={() => void list.refetch()}>Retry</Button>
      </Paper>
    );

  const rows = list.data?.conversations ?? [];
  const path = row && chatPath(project, row.id);
  const openThread = (root: string) => {
    threadFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    params.set("thread", root);
    void navigate(
      { pathname: location.pathname, search: params.toString() },
      { preventScrollReset: true },
    );
  };
  const closeThread = () => {
    params.delete("thread");
    void navigate(
      {
        pathname: linkedThread ? path : location.pathname,
        search: params.toString(),
      },
      { replace: true, preventScrollReset: true },
    );
  };
  const nav = (
    <div className="chat-nav">
      <div className="chat-line">
        <h1>Chat</h1>
        <Button
          size="xs"
          aria-label="Create channel"
          onClick={() => show("new")}
        >
          <Icon name="plus" />
        </Button>
      </div>
      <button className="chat-find" onClick={() => show("search")}>
        <Icon name="search" size={15} /> Find a chat
      </button>
      <div className="chat-channels">
        {(["shared", "human", "dm"] as const).map((kind) => (
          <section key={kind}>
            <h3>
              {kind === "dm" ? "Direct messages" : labels[kind] + " channels"}
            </h3>
            {rows
              .filter((item) => item.kind === kind)
              .map((item) => (
                <Link
                  key={item.id}
                  aria-current={
                    item.id === row?.id && !restricted ? "page" : undefined
                  }
                  to={chatPath(project, item.id)}
                  onClick={() => setPanel(undefined)}
                >
                  {item.peer ? (
                    <Face person={face(item.peer)} />
                  ) : kind === "human" ? (
                    <Icon name="lock" size={15} />
                  ) : (
                    <b>#</b>
                  )}
                  <span>{item.name}</span>
                  {item.unread > 0 && (
                    <strong aria-label={item.unread + " unread messages"}>
                      {item.unread}
                    </strong>
                  )}
                </Link>
              ))}
            {kind === "dm" && (
              <Button
                size="xs"
                variant="outline"
                className="chat-new-direct"
                aria-label="New direct message"
                onClick={() => show("direct")}
              >
                New DM
              </Button>
            )}
          </section>
        ))}
      </div>
      <footer>DMs are private to you two</footer>
    </div>
  );
  return (
    <div
      ref={fit}
      className="chat-grid"
      data-list={collapsed ? "collapsed" : "open"}
    >
      <Paper
        tilt={false}
        rules="ruled"
        tape="top"
        className="chat-side"
        aria-hidden={collapsed || undefined}
        inert={collapsed || undefined}
      >
        {nav}
      </Paper>
      <div className="chat-main">
        <Paper
          tilt={false}
          tape="top"
          tapeKind="washi-dots"
          className="chat-head"
        >
          {shell?.available && (
            <button
              type="button"
              className="chat-shell-menu"
              aria-label={`Open workspace navigation, ${unread.other} unread in other projects`}
              onClick={shell.open}
            >
              <Icon name="book-open" size={20} />
              <UnreadBadge count={unread.other} other />
            </button>
          )}
          <button
            aria-label={`Open conversations, ${unread.active} unread in this project`}
            onClick={() => show("nav")}
          >
            <Icon name="menu" />
            <UnreadBadge count={unread.active} />
          </button>
          <button
            type="button"
            className="chat-list-toggle"
            aria-label={
              collapsed ? "Show conversation list" : "Hide conversation list"
            }
            aria-expanded={!collapsed}
            title={
              collapsed ? "Show conversation list" : "Hide conversation list"
            }
            onClick={toggleList}
          >
            <Icon
              name={collapsed ? "panel-left-open" : "panel-left-close"}
              size={19}
            />
          </button>
          {row && !restricted ? (
            <button
              className="chat-info-trigger"
              type="button"
              aria-haspopup="dialog"
              aria-label={"Conversation info for " + row.name}
              onClick={() => show("info")}
            >
              {row.peer ? (
                <Face person={face(row.peer)} />
              ) : (
                <b>{row.kind === "shared" ? "#" : <Icon name="lock" />}</b>
              )}
              <span className="chat-head-label">
                <span className="chat-head-title">{row.name}</span>
                <span className="chat-head-subtitle">
                  {labels[row.kind]} · View info
                </span>
              </span>
              <Icon name="chevron-right" size={16} />
            </button>
          ) : (
            <strong>Chat</strong>
          )}
          <button aria-label="Search messages" onClick={() => show("search")}>
            <Icon name="search" size={19} />
          </button>
        </Paper>
        {row &&
        path &&
        !restricted &&
        (!segment ||
          (segment === "messages" &&
            projectIdSchema.safeParse(messageId).success)) ? (
          validTarget && targetMessage.isPending ? (
            <ChatLoading />
          ) : (
            <LiveRoom
              key={row.id}
              {...props}
              row={row}
              path={path}
              target={linkedThread ? undefined : messageId}
              replyToTarget={
                params.get("reply") === "1" &&
                !linkedThread &&
                !targetMessage.data?.deletedAt
              }
              openThread={openThread}
              scratch={scratch}
              realtime={realtime}
            />
          )
        ) : (
          <Paper tilt={false} className="workspace-page">
            Conversation unavailable.{" "}
            <Link to={projectPath(project, "chat")}>Back to Chat</Link>
          </Paper>
        )}
      </div>
      <Dialog
        open={Boolean(row && !restricted && threadRoot)}
        onOpenChange={(open) => {
          if (!open) closeThread();
        }}
      >
        <DialogContent
          ref={fitThread}
          className="chat-thread chat-thread-live"
          tilt={false}
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const openerId =
              threadFocus.current?.dataset.threadTrigger ?? threadRoot;
            const replacement =
              openerId &&
              document.querySelector<HTMLElement>(
                `[data-thread-trigger="${CSS.escape(openerId)}"]`,
              );
            const target = threadFocus.current?.isConnected
              ? threadFocus.current
              : replacement;
            (
              target ||
              document.querySelector<HTMLElement>(".chat-info-trigger")
            )?.focus({ preventScroll: true });
            threadFocus.current = null;
          }}
        >
          <DialogTitle>Thread · {row?.name}</DialogTitle>
          {row && path && threadRoot && !restricted && (
            <LiveRoom
              key={row.id + "/" + threadRoot}
              {...props}
              row={row}
              path={path}
              target={linkedThread === threadRoot ? messageId : undefined}
              replyToTarget={
                params.get("reply") === "1" &&
                linkedThread === threadRoot &&
                !targetMessage.data?.deletedAt
              }
              threadRoot={threadRoot}
              scratch={scratch}
              realtime={realtime}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(panel && (panel !== "info" || (row && !restricted)))}
        onOpenChange={(open) => {
          if (!open) setPanel(undefined);
        }}
      >
        <DialogContent
          tilt={false}
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            focus.current?.focus();
          }}
          className={
            "chat-modal " +
            (panel === "nav"
              ? "chat-drawer"
              : panel === "info"
                ? "chat-info-panel"
                : "")
          }
        >
          <DialogTitle className={panel === "nav" ? "sr-only" : ""}>
            {panel === "nav"
              ? "Conversations"
              : panel === "new"
                ? "Create channel"
                : panel === "direct"
                  ? "New direct message"
                  : panel === "info"
                    ? (row?.kind === "dm" ? "" : "#") + row?.name
                    : "Search " + project.name}
          </DialogTitle>
          {panel === "nav" && nav}
          {panel === "new" && (
            <NewChannel
              projectId={projectId}
              created={async (id) => {
                await list.refetch();
                select(id);
              }}
            />
          )}
          {panel === "direct" && (
            <NewDirect
              projectId={projectId}
              viewer={viewer.id}
              created={async (id) => {
                await list.refetch();
                select(id);
              }}
            />
          )}
          {panel === "search" && (
            <Search {...props} rows={rows} close={() => setPanel(undefined)} />
          )}
          {panel === "info" && row && path && !restricted && (
            <LiveInfo
              key={row.id}
              {...props}
              row={row}
              path={path}
              close={() => setPanel(undefined)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NewChannel({
  projectId,
  created,
}: {
  projectId: string;
  created: (id: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const values = new FormData(event.currentTarget);
        const input = createChatChannel.safeParse({
          name: values.get("name"),
          kind: values.get("kind"),
        });
        if (!input.success)
          return setError(
            "Use up to 40 letters, numbers, hyphens or underscores.",
          );
        setBusy(true);
        setError("");
        try {
          await created((await liveChatApi.channel(projectId, input.data)).id);
        } catch (failure) {
          setError(
            projectError(failure) === "CHAT_CHANNEL_EXISTS"
              ? "That channel name is taken."
              : "Could not create the channel. Try again.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <Input
        required
        name="name"
        placeholder="Channel name"
        aria-label="Channel name"
        maxLength={40}
      />
      <label>
        <input required type="radio" name="kind" value="shared" /> AI-enabled ·
        eligible for authorized agents
      </label>
      <label>
        <input required type="radio" name="kind" value="human" /> Human-only ·
        current teammates, no AI access
      </label>
      {error && <p role="alert">{error}</p>}
      <Button disabled={busy} type="submit">
        {busy ? "Creating…" : "Create"}
      </Button>
    </form>
  );
}

function NewDirect({
  projectId,
  viewer,
  created,
}: {
  projectId: string;
  viewer: string;
  created: (id: string) => Promise<void>;
}) {
  const members = useQuery({
    queryKey: [...projectKey(projectId), "related", "members"],
    queryFn: ({ signal }) => projectApi.members(projectId, signal),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const people = members.data?.filter((member) => member.id !== viewer) ?? [];
  if (members.isPending) return <p role="status">Loading teammates…</p>;
  if (members.isError)
    return (
      <p role="alert">
        Could not load teammates.{" "}
        <button onClick={() => void members.refetch()}>Retry</button>
      </p>
    );
  if (!people.length) return <p>No other project members yet.</p>;
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const id = new FormData(event.currentTarget).get("teammate");
        if (typeof id !== "string" || !id) return;
        setBusy(true);
        setError("");
        try {
          await created((await liveChatApi.direct(projectId, id)).id);
        } catch {
          setError(
            "Could not open that conversation. Check that your teammate is still a project member.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Teammate{" "}
        <select name="teammate" required defaultValue="">
          <option value="" disabled>
            Select a teammate
          </option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <Button disabled={busy} type="submit">
        {busy ? "Opening…" : "Open conversation"}
      </Button>
    </form>
  );
}

function Search({
  project,
  viewer,
  rows,
  close,
}: ChatProps & { rows: ChatConversation[]; close: () => void }) {
  const [value, setValue] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(value.trim()), 250);
    return () => clearTimeout(timer);
  }, [value]);
  const result = useInfiniteQuery({
    queryKey: [...chatKey(project.slug, viewer.id), "search", term],
    enabled: Boolean(term),
    initialPageParam: undefined as { date: string; id: string } | undefined,
    queryFn: ({ pageParam, signal }) =>
      liveChatApi.search(project.slug, { term, before: pageParam }, signal),
    getNextPageParam: (page) => page.next ?? undefined,
  });
  const channels = rows.filter(({ name }) =>
    name.toLowerCase().includes(value.trim().toLowerCase()),
  );
  const matches =
    value.trim() === term && !result.isError
      ? (result.data?.pages.flatMap((page) => page.matches) ?? [])
      : [];
  return (
    <>
      <Input
        placeholder="Find channels and messages"
        aria-label="Search project chat"
        value={value}
        maxLength={160}
        onChange={(e) => setValue(e.target.value)}
      />
      <div className="chat-results">
        {channels.map((item) => (
          <Link key={item.id} to={chatPath(project, item.id)} onClick={close}>
            {item.name} · {labels[item.kind]}
          </Link>
        ))}
        {matches.map((m) => (
          <Link
            key={m.id}
            to={chatPath(project, m.conversationId, m.id)}
            onClick={close}
          >
            <strong>
              {m.name} · {labels[m.kind]}
            </strong>{" "}
            {m.excerpt}
          </Link>
        ))}
        {term && result.isPending && <p role="status">Searching…</p>}
        {result.isError && (
          <p role="alert">
            Search unavailable.{" "}
            <button onClick={() => void result.refetch()}>Retry</button>
          </p>
        )}
        {term && result.isSuccess && !channels.length && !matches.length && (
          <p>No results</p>
        )}
        {result.hasNextPage && !result.isError && (
          <Button
            variant="outline"
            disabled={result.isFetchingNextPage}
            onClick={() => void result.fetchNextPage()}
          >
            More results
          </Button>
        )}
      </div>
    </>
  );
}

function LiveInfo({
  project,
  viewer,
  row,
  path,
  close,
}: ChatProps & { row: ChatConversation; path: string; close: () => void }) {
  const key = [...chatKey(project.slug, viewer.id), "conversation", row.id];
  const details = useQuery({
    queryKey: [...key, "details"],
    queryFn: ({ signal }) => liveChatApi.detail(project.slug, row.id, signal),
    retry: false,
  });
  const links = useInfiniteQuery({
    queryKey: [...key, "links"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      liveChatApi.links(project.slug, row.id, pageParam, signal),
    getNextPageParam: (page) => page.next ?? undefined,
    retry: false,
  });
  if (details.isPending)
    return <p role="status">Opening conversation details…</p>;
  if (details.isError || denied(links.error))
    return (
      <p role="alert">
        Conversation information unavailable.{" "}
        <button
          onClick={() => {
            void details.refetch();
            void links.refetch();
          }}
        >
          Retry
        </button>
      </p>
    );
  const c = {
    ...channel(row, viewer.id, []),
    createdAt: details.data.createdAt,
  };
  const items = links.isError
    ? []
    : (links.data?.pages.flatMap((page) => page.links) ?? []);
  const people = new Map(
    [...details.data.members, ...items.map((item) => item.author)].map((p) => [
      p.id,
      face(p),
    ]),
  );
  return (
    <>
      <ConversationNotificationControls
        projectId={project.slug}
        conversationId={row.id}
      />
      <ConversationInfo
        channel={c}
        data={{
          viewer: viewer.id,
          people: [...people.values()],
          channels: [],
          start: c.id,
        }}
        path={path}
        close={close}
        live={{
          creator: details.data.creator?.name,
          members: details.data.members.map((member) => member.id),
          links: items,
          status: links.isPending
            ? "Loading links…"
            : links.isError
              ? "Could not load shared links."
              : undefined,
          more: links.isError
            ? () => void links.refetch()
            : links.hasNextPage && !links.isFetchingNextPage
              ? () => void links.fetchNextPage()
              : undefined,
        }}
      />
    </>
  );
}
