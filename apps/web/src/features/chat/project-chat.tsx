import { useState, useSyncExternalStore, useRef } from "react";
import {
  Link,
  useLoaderData,
  useNavigate,
  useOutletContext,
  useParams,
  useLocation,
} from "react-router";
import { Paper } from "@/components/ui/paper";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  projectPath,
  type ProjectWorkspaceData,
} from "../workspace/workspace-model";
import { chatPath, labels, searchMessages, type Channel } from "./chat-model";
import type { ChatPreview } from "./chat-preview";
import { Conversation, Face } from "./conversation";
import { ConversationInfo } from "./conversation-info";
import { useKeyboardFit, useListCollapsed } from "./list-collapse";
import "./chat.css";

export function ChatLoading() {
  return (
    <Paper className="workspace-page" role="status">
      Opening chat…
    </Paper>
  );
}
export function ChatError() {
  return (
    <Paper className="workspace-page" role="alert">
      Chat unavailable. <Button onClick={() => location.reload()}>Retry</Button>
    </Paper>
  );
}
export function ProjectChat() {
  const preview = useLoaderData() as ChatPreview | null;
  const { project } = useOutletContext<ProjectWorkspaceData>();
  return preview ? (
    <Chat key={project.slug} preview={preview} />
  ) : (
    <ChatError />
  );
}
function Chat({ preview }: { preview: ChatPreview }) {
  const { project } = useOutletContext<ProjectWorkspaceData>();
  const data = useSyncExternalStore(preview.subscribe, preview.snapshot);
  const { conversationId, segment, messageId } = useParams();
  const c = data.channels.find(
    (item) => item.id === (conversationId ?? data.start),
  );
  const hit = c?.messages.find((m) => m.id === messageId);
  const fit = useKeyboardFit<HTMLDivElement>();
  const [collapsed, toggleList] = useListCollapsed("preview:" + project.slug);
  const [panel, setPanel] = useState<"nav" | "new" | "search" | "info" | null>(
    null,
  );
  const [query, search] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const focus = useRef<HTMLElement | null>(null);
  function show(next: typeof panel) {
    if (next && !panel) focus.current = document.activeElement as HTMLElement;
    setPanel(next);
    setError("");
    search("");
  }
  if (!data.channels.length)
    return <Paper className="workspace-page">No conversations yet.</Paper>;
  if (!c || (segment && (segment !== "messages" || !hit)))
    return (
      <Paper className="workspace-page">
        Conversation unavailable.{" "}
        <Link to={projectPath(project, "chat")}>Back to Chat</Link>
      </Paper>
    );
  const results = searchMessages(data.channels, query);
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
        <Icon name="search" size={15} />
        Find a chat
      </button>
      <div className="chat-channels">
        {(["shared", "human", "dm"] as const).map((kind) => (
          <section key={kind}>
            <h3>
              {kind === "dm" ? "Direct messages" : labels[kind] + " channels"}
            </h3>
            {data.channels
              .filter((item) => item.kind === kind)
              .map((item) => (
                <Link
                  key={item.id}
                  aria-current={item === c ? "page" : undefined}
                  to={chatPath(project, item.id)}
                  onClick={() => show(null)}
                >
                  {item.kind === "dm" ? (
                    <Face
                      person={data.people.find(
                        (p) => p.id === item.participants[1],
                      )!}
                    />
                  ) : item.kind === "human" ? (
                    <Icon name="lock" size={15} />
                  ) : (
                    <b>#</b>
                  )}
                  <span>{item.name}</span>
                  {item.unread > 0 && <strong>{item.unread}</strong>}
                </Link>
              ))}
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
          <button aria-label="Open conversations" onClick={() => show("nav")}>
            <Icon name="menu" />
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
          <button
            className="chat-info-trigger"
            type="button"
            aria-haspopup="dialog"
            aria-label={"Conversation info for " + c.name}
            onClick={() => show("info")}
          >
            {c.kind === "dm" ? (
              <Face
                person={data.people.find(
                  (person) =>
                    c.participants.includes(person.id) &&
                    person.id !== data.viewer,
                )!}
              />
            ) : (
              <b>{c.kind === "shared" ? "#" : <Icon name="lock" />}</b>
            )}
            <span className="chat-head-label">
              <span className="chat-head-title">{c.name}</span>
              <span className="chat-head-subtitle">
                {labels[c.kind]} · View info
              </span>
            </span>
            <Icon name="chevron-right" size={16} />
          </button>
          <button aria-label="Search messages" onClick={() => show("search")}>
            <Icon name="search" size={19} />
          </button>
        </Paper>
        <Room
          key={c.id}
          preview={preview}
          c={c}
          path={chatPath(project, c.id)}
          target={hit?.id}
          replyRoot={hit?.root}
        />
      </div>
      <Dialog
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) show(null);
        }}
      >
        <DialogContent
          tilt={false}
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (focus.current?.isConnected) focus.current.focus();
            else
              document
                .querySelector<HTMLElement>(".chat-head button:last-of-type")
                ?.focus();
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
            {panel === "new"
              ? "Create channel"
              : panel === "nav"
                ? "Conversations"
                : panel === "info"
                  ? c.kind === "dm"
                    ? c.name
                    : "#" + c.name
                  : "Search " + project.name}
          </DialogTitle>
          {panel === "nav" ? (
            nav
          ) : panel === "info" ? (
            <ConversationInfo
              key={c.id}
              channel={c}
              data={data}
              preview={preview}
              path={chatPath(project, c.id)}
              close={() => show(null)}
            />
          ) : panel === "new" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const id = preview.create(
                  String(form.get("name")),
                  form.get("kind") === "shared" ? "shared" : "human",
                );
                if (!id)
                  return setError(
                    "Use a unique channel name with letters, numbers, hyphens or underscores.",
                  );
                show(null);
                navigate(chatPath(project, id));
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
                <input required type="radio" name="kind" value="shared" />{" "}
                AI-enabled · humans and agents
              </label>
              <label>
                <input required type="radio" name="kind" value="human" />{" "}
                Human-only · no AI access
              </label>
              {error && <p role="alert">{error}</p>}
              <Button type="submit">Create</Button>
            </form>
          ) : (
            <>
              <Input
                placeholder="Find channels and messages"
                aria-label="Search project chat"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <div className="chat-results">
                {data.channels
                  .filter((item) =>
                    item.name
                      .toLowerCase()
                      .includes(query.trim().toLowerCase()),
                  )
                  .map((item) => (
                    <Link
                      key={item.id}
                      onClick={() => show(null)}
                      to={chatPath(project, item.id)}
                    >
                      {item.name} · {labels[item.kind]}
                    </Link>
                  ))}
                {results.map(({ channel, message }) => (
                  <Link
                    key={channel.id + message.id}
                    onClick={() => show(null)}
                    to={chatPath(project, channel.id, message.id)}
                  >
                    <strong>
                      {channel.name} · {labels[channel.kind]}
                    </strong>{" "}
                    {message.body}
                  </Link>
                ))}
                <p>No results</p>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function Room({
  preview,
  c,
  path,
  target,
  replyRoot,
}: {
  preview: ChatPreview;
  c: Channel;
  path: string;
  target?: string;
  replyRoot?: string;
}) {
  const location = useLocation();
  const [thread, setThread] = useState<{ key: string; id?: string }>();
  const root = thread?.key === location.key ? thread.id : replyRoot;
  const trigger = useRef<HTMLElement | null>(null);
  function open(id: string) {
    trigger.current = document.activeElement as HTMLElement;
    setThread({ key: location.key, id });
  }
  const props = { preview, c, path, open };
  return (
    <>
      <Conversation {...props} target={replyRoot ?? target} />
      <Dialog
        open={!!root}
        onOpenChange={(v) => {
          if (!v) setThread({ key: location.key });
        }}
      >
        <DialogContent
          className="chat-thread"
          tilt={false}
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            (
              (trigger.current?.isConnected ? trigger.current : null) ??
              document.querySelector<HTMLElement>(".chat-info-trigger")
            )?.focus({ preventScroll: true });
          }}
        >
          <DialogTitle>
            Thread · {c.name} · {labels[c.kind]}
          </DialogTitle>
          {root && (
            <Conversation
              key={root}
              {...props}
              root={root}
              target={replyRoot === root ? target : undefined}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
