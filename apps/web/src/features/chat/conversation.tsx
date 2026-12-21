import { useMessageGestures } from "./message-gestures";
import { AgentBadge } from "../agents/agent-badge";
import { useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { Channel, Person, Message } from "./chat-model";
import type { ChatPreview } from "./chat-preview";
import { EmojiPickerDialog, ReactToMessage, ReactionChips } from "./chat-emoji";
import {
  ArtifactPreview,
  FilePreview,
  MessageMarkdown,
} from "./message-content";
import { formatBytes, type QueuedUpload } from "./live-model";

export function Face({ person }: { person: Person }) {
  return (
    <Avatar
      className="chat-avatar"
      aria-hidden="true"
      data-chat-tone={person.agent ? "agent" : person.tone}
      ring="none"
    >
      <AvatarFallback name={person.name} tone={person.tone} />
    </Avatar>
  );
}
const formats = [
  ["B", "**", "**", "Bold"],
  ["I", "*", "*", "Italic"],
  ["</>", "`", "`", "Inline code"],
  ["Link", "[", "](https://)", "Link"],
  ["List", "- ", "", "List"],
] as const;

function Quote({
  source,
  people,
  path,
}: {
  source?: Message;
  people: Person[];
  path: string;
}) {
  if (!source) return <div className="chat-quote">Message unavailable</div>;
  const author = people.find((person) => person.id === source?.author);
  const excerpt = source?.deleted
    ? "Message deleted"
    : source?.body.trim() ||
      source?.files?.[0]?.name ||
      source?.artifacts?.[0]?.title ||
      "Message unavailable";
  const summary = (
    <>
      <strong>
        {author?.name ?? "Original message"}
        {source?.edited && !source.deleted ? " · edited" : ""}
      </strong>
      <span>{excerpt}</span>
    </>
  );
  return !source.deleted ? (
    <Link
      className="chat-quote"
      to={path + "/messages/" + encodeURIComponent(source.id)}
      title="Jump to original message"
    >
      {summary}
    </Link>
  ) : (
    <div className="chat-quote">{summary}</div>
  );
}

export type ComposerAttachments = {
  enabled: boolean;
  accept: string;
  maxAttachments: number;
  maxMessageBytes: number;
  items: QueuedUpload[];
  onSelect: (files: FileList) => void;
  onRemove: (localId: string) => void;
  onRetry: (localId: string) => void;
};

export function Composer({
  drafts,
  people,
  live,
  onTyping,
  id,
  placeholder,
  send,
  field,
  quote,
  path,
  clearQuote,
  attachments,
  mentionPeople,
  mentionDrafts,
}: {
  drafts: Map<string, string>;
  mentionDrafts?: Map<string, string[]>;
  people: Person[];
  live?: boolean;
  onTyping?: (typing: boolean) => void;
  id: string;
  placeholder: string;
  send: (text: string, mentionIds?: string[]) => boolean;
  mentionPeople?: Person[];
  field: React.RefObject<HTMLTextAreaElement | null>;
  quote?: Message;
  path: string;
  clearQuote: () => void;
  attachments?: ComposerAttachments;
}) {
  const [body, set] = useState(drafts.get(id) ?? "");
  const [mentions, setMentions] = useState<string[]>(
    mentionDrafts?.get(id) ?? [],
  );
  const [picker, setPicker] = useState(false);
  const emojiButton = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const inserted = useRef(false);

  const uploadItems = attachments?.items ?? [];
  const readyUploads = uploadItems.filter((item) => item.state === "ready");
  const activeUploads = uploadItems.some((item) =>
    ["queued", "reserving", "uploading", "validating"].includes(item.state),
  );
  const readyBytes = readyUploads.reduce(
    (sum, item) => sum + item.file.size,
    0,
  );
  const overAttachmentCount =
    Boolean(attachments) && readyUploads.length > attachments!.maxAttachments;
  const overMessageBytes =
    Boolean(attachments) && readyBytes > attachments!.maxMessageBytes;
  const canSend =
    (Boolean(body.trim()) || readyUploads.length > 0) &&
    !activeUploads &&
    !overAttachmentCount &&
    !overMessageBytes;

  function change(value: string) {
    set(value);
    drafts.set(id, value);
    onTyping?.(Boolean(value.trim()));
  }
  function insert(start: string, end = "", format = false) {
    const el = field.current;
    if (!el) return;
    const a = el.selectionStart;
    const b = el.selectionEnd;
    const selected = format ? body.slice(a, b) || "text" : "";
    const caret = a + start.length;
    const next = body.slice(0, a) + start + selected + end + body.slice(b);
    if (live && next.length > 16000) return;
    change(next);
    if (format) el.focus();
    requestAnimationFrame(() =>
      el.setSelectionRange(caret, caret + selected.length),
    );
  }
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 168) + "px";
  }, [body]);
  function submit() {
    const current = field.current?.value ?? body;
    if (!canSend || !send(current, mentions)) return;
    setMentions([]);
    mentionDrafts?.delete(id);
    change("");
    clearQuote();
    field.current?.focus({ preventScroll: true });
  }
  return (
    <Paper
      tilt={false}
      tape="top"
      tapeKind="washi-stripes"
      className="chat-compose"
    >
      {quote && (
        <div className="chat-compose-quote">
          <Quote source={quote} people={people} path={path} />
          <button
            type="button"
            aria-label="Cancel reply"
            className="chat-icon-action"
            onClick={() => {
              clearQuote();
              field.current?.focus({ preventScroll: true });
            }}
          >
            <Icon name="x" size={16} />
          </button>
        </div>
      )}
      {mentionPeople && (
        <details className="chat-mention-picker">
          <summary>@ Mention</summary>
          <fieldset>
            <legend>Notify people</legend>
            {mentionPeople.map((person) => (
              <label key={person.id}>
                <input
                  type="checkbox"
                  checked={mentions.includes(person.id)}
                  onChange={(event) =>
                    setMentions((previous) => {
                      const next = event.target.checked
                        ? [...previous, person.id].slice(0, 10)
                        : previous.filter((id) => id !== person.id);
                      mentionDrafts?.set(id, next);
                      return next;
                    })
                  }
                />
                {person.name}
              </label>
            ))}
          </fieldset>
        </details>
      )}
      <textarea
        ref={field}
        rows={1}
        maxLength={live ? 16000 : undefined}
        onBlur={() => onTyping?.(false)}
        aria-label={placeholder}
        placeholder={placeholder}
        value={body}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape" && quote) {
            e.stopPropagation();
            clearQuote();
          }
        }}
      />
      {uploadItems.length > 0 && attachments && (
        <div className="chat-compose-files" aria-label="Pending attachments">
          {uploadItems.map((item) => (
            <div
              key={item.localId}
              className="chat-upload-row"
              data-state={item.state}
            >
              <div className="chat-upload-info">
                <strong>{item.file.name}</strong>
                <small>
                  {formatBytes(item.file.size)} ·{" "}
                  {item.state === "queued"
                    ? "Queued"
                    : item.state === "reserving"
                      ? "Preparing…"
                      : item.state === "uploading"
                        ? `Uploading ${item.progress}%`
                        : item.state === "validating"
                          ? "Validating…"
                          : item.state === "ready"
                            ? "Ready"
                            : item.error || "Upload failed"}
                </small>
                {["uploading", "validating"].includes(item.state) && (
                  <div
                    className="chat-upload-progress"
                    role="progressbar"
                    aria-label={`Upload progress for ${item.file.name}`}
                    aria-valuenow={item.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span style={{ width: `${item.progress}%` }} />
                  </div>
                )}
              </div>
              <div className="chat-upload-actions">
                {item.state === "error" && (
                  <button
                    type="button"
                    onClick={() => attachments.onRetry(item.localId)}
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  aria-label={"Remove " + item.file.name}
                  onClick={() => attachments.onRemove(item.localId)}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            </div>
          ))}
          {(overAttachmentCount || overMessageBytes) && (
            <p className="chat-upload-limit" role="alert">
              {overAttachmentCount
                ? `At most ${attachments.maxAttachments} attachments per message.`
                : `Combined attachments exceed ${formatBytes(attachments.maxMessageBytes)}.`}
            </p>
          )}
        </div>
      )}
      <div className="chat-line chat-compose-foot">
        <div className="chat-format" role="group" aria-label="Formatting">
          {formats.map(([name, start, end, label]) => (
            <button
              key={name}
              type="button"
              aria-label={label}
              title={label}
              onClick={() => insert(start, end, true)}
            >
              {name}
            </button>
          ))}
        </div>
        <span className="chat-tool-sep" aria-hidden />
        <EmojiPickerDialog
          open={picker}
          setOpen={setPicker}
          trigger={
            <button
              ref={emojiButton}
              type="button"
              className="chat-icon-action"
              aria-label="Insert emoji"
              title="Insert emoji"
            >
              <Icon name="smile" size={20} />
            </button>
          }
          onPick={(emoji) => {
            inserted.current = true;
            insert(emoji);
          }}
          restore={() => {
            (inserted.current ? field.current : emojiButton.current)?.focus({
              preventScroll: true,
            });
            inserted.current = false;
          }}
        />
        {attachments?.enabled ? (
          <>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={attachments.accept}
              className="sr-only"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(e) => {
                if (e.target.files?.length)
                  attachments.onSelect(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="chat-icon-action"
              aria-label="Attach files"
              title="Attach files"
              onClick={() => fileInput.current?.click()}
            >
              <Icon name="paperclip" size={17} />
            </button>
          </>
        ) : (
          <>
            <button disabled aria-label="Upload unavailable">
              <Icon name="paperclip" size={17} />
            </button>
            <span>Uploads unavailable</span>
          </>
        )}
        <small className="chat-hint">Shift + Enter for new line</small>
        <Button size="sm" disabled={!canSend} onClick={submit}>
          Send <span aria-hidden>➤</span>
        </Button>
      </div>
    </Paper>
  );
}

const time = (m: Message) =>
  new Date(m.date).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
export const messageDay = (m: Message) =>
  new Date(m.date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
type Props = {
  preview: ChatPreview;
  c: Channel;
  path: string;
  root?: string;
  target?: string;
  open: (id: string) => void;
};
export function MessageRow({
  data,
  c,
  path,
  root,
  open,
  m,
  reply,
  onReact,
  onEdit,
  onDelete,
  onRemoveFile,
  onRetry,
}: {
  data: { viewer: string; people: Person[] };
  c: Channel;
  path: string;
  root?: string;
  open?: (id: string) => void;
  m: Message;
  reply: (id: string) => void;
  onReact: (emoji: string) => void | boolean | Promise<boolean>;
  onEdit: (body: string, version?: number) => Promise<void>;
  onDelete: () => Promise<void>;
  onRemoveFile?: (fileId: string) => Promise<void>;
  onRetry?: () => void;
}) {
  const person = data.people.find((p) => p.id === m.author)!;
  const mine = data.viewer === person.id;
  const replies = open ? c.messages.filter((r) => r.root === m.id) : [];
  const replyCount = m.threadReplyCount ?? replies.length;
  const [edit, set] = useState<string | null>(null);
  const [editVersion, setEditVersion] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const [menu, setMenu] = useState<"actions" | "gesture" | null>(null);
  const [fullPicker, setFullPicker] = useState(false);
  const eligible = !m.deleted && !m.pending && edit === null && !busy;
  const highlighted = eligible && (menu === "gesture" || fullPicker);
  const gestures = useMessageGestures({
    enabled: eligible && menu === null && !fullPicker,
    scope: c.id + "/" + (root ?? "") + "/" + m.id,
    onReact: () => setMenu("gesture"),
    onReply: () => reply(m.id),
  });
  const source =
    m.quotePreview?.source ??
    c.messages.find((item) => item.id === m.replyToMessageId);
  async function update(action: () => Promise<void>, failure: string) {
    setBusy(true);
    setFailed("");
    try {
      await action();
      set(null);
    } catch {
      setFailed(failure);
    } finally {
      setBusy(false);
    }
  }
  function editMessage() {
    set(m.body);
    setEditVersion(m.version);
    setFailed("");
  }
  function deleteMessage() {
    if (confirm("Delete this message?"))
      void update(
        onDelete,
        "Could not delete this message. Refresh and try again.",
      );
  }
  const threadAction =
    open && !root && !m.root && !replyCount ? () => open(m.id) : undefined;
  const actions = [{ label: "Reply", run: () => reply(m.id) }];
  if (threadAction) actions.push({ label: "Start thread", run: threadAction });
  if (mine)
    actions.push(
      { label: "Edit", run: editMessage },
      { label: "Delete", run: deleteMessage },
    );
  return (
    <article
      data-message={m.id}
      data-gestures={eligible || undefined}
      data-reaction-target={highlighted || undefined}
      className={mine ? "mine" : ""}
      {...gestures}
    >
      {eligible && (
        <span className="chat-swipe-reply" aria-hidden="true">
          ↩
        </span>
      )}
      <Face person={person} />
      <div className="chat-copy">
        <div className="chat-meta">
          <strong>{person.name.split(" ")[0]}</strong>
          {person.agent && <AgentBadge />}
          {m.deleted || m.pending ? (
            <time dateTime={m.date}>{time(m)}</time>
          ) : (
            <Link title="Link to message" to={path + "/messages/" + m.id}>
              {time(m)}
            </Link>
          )}
          {m.pending === "sending" && <span>Sending…</span>}
          {m.pending === "retry" && (
            <button onClick={onRetry}>Retry send</button>
          )}
          {m.edited && !m.deleted && " · edited"}
        </div>
        {edit !== null && !m.deleted ? (
          <div className="chat-edit">
            <textarea
              maxLength={m.version ? 16000 : undefined}
              autoFocus
              aria-label="Edit message"
              value={edit}
              onChange={(e) => set(e.target.value)}
            />
            <button
              disabled={busy || (!edit.trim() && !(m.files?.length ?? 0))}
              onClick={() =>
                void update(
                  () => onEdit(edit, editVersion),
                  "Could not save. Copy your edit or cancel and reopen the current version.",
                )
              }
            >
              Save
            </button>{" "}
            <button onClick={() => set(null)}>Cancel</button>
          </div>
        ) : (
          (m.deleted ||
            Boolean(m.replyToMessageId || m.quotePreview) ||
            Boolean(m.body.trim())) && (
            <div className="chat-bubble">
              {m.deleted ? (
                <em>Message deleted</em>
              ) : (
                <>
                  {(m.replyToMessageId || m.quotePreview) && (
                    <Quote source={source} people={data.people} path={path} />
                  )}
                  {m.body.trim() ? <MessageMarkdown body={m.body} /> : null}
                </>
              )}
            </div>
          )
        )}
        {!m.deleted && Boolean(m.mentions?.length) && (
          <div className="chat-mentions" aria-label="Mentioned people">
            {m.mentions?.map((person) => (
              <span key={person.id}>@{person.name}</span>
            ))}
          </div>
        )}
        {failed && <p role="alert">{failed}</p>}
        {!m.deleted && (
          <>
            {!m.pending &&
              m.artifacts?.map((artifact) => (
                <ArtifactPreview key={artifact.id} artifact={artifact} />
              ))}
            {m.files?.map((file) => (
              <FilePreview
                key={file.id}
                file={file}
                onRemove={
                  !m.pending &&
                  mine &&
                  onRemoveFile &&
                  (Boolean(m.body.trim()) || (m.files?.length ?? 0) > 1)
                    ? () =>
                        update(
                          () => onRemoveFile(file.id),
                          "Could not remove attachment. Refresh and try again.",
                        )
                    : undefined
                }
              />
            ))}
            {!m.pending && (
              <ReactionChips
                message={m}
                people={data.people}
                viewer={data.viewer}
                onReact={onReact}
              />
            )}
          </>
        )}
        {open && !root && replyCount > 0 && (
          <button
            className="chat-replies"
            data-thread-trigger={m.id}
            onClick={() => open(m.id)}
          >
            {replies.slice(0, 2).map((r) => (
              <Face
                key={r.id}
                person={data.people.find((p) => p.id === r.author)!}
              />
            ))}
            View thread · {replyCount} {replyCount === 1 ? "reply" : "replies"}
          </button>
        )}
      </div>
      {eligible && (
        <>
          <div className="chat-actions">
            <ReactToMessage
              current={m.reactions?.[data.viewer]}
              onReact={onReact}
            />
            <button type="button" onClick={() => reply(m.id)}>
              ↩ Reply
            </button>
            {threadAction && (
              <button
                type="button"
                data-thread-trigger={m.id}
                onClick={threadAction}
              >
                Start thread
              </button>
            )}
            {mine && (
              <>
                <button type="button" onClick={editMessage}>
                  Edit
                </button>
                <button type="button" onClick={deleteMessage}>
                  Delete
                </button>
              </>
            )}
          </div>
          <div className="chat-touch-menu">
            <ReactToMessage
              current={m.reactions?.[data.viewer]}
              onReact={onReact}
              touch={{
                viewer: data.viewer,
                mode: menu,
                setMode: setMenu,
                actions,
                onFullChange: setFullPicker,
              }}
            />
          </div>
        </>
      )}
    </article>
  );
}
export function Conversation(props: Props) {
  const { preview, c, root, target } = props;
  const id = c.id + "/" + (root ?? "");
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [quoteId, setQuoteId] = useState(preview.quotes.get(id));
  const quote = c.messages.find((m) => m.id === quoteId);
  const location = useLocation();
  function reply(messageId: string) {
    preview.quotes.set(id, messageId);
    setQuoteId(messageId);
    field.current?.focus({ preventScroll: true });
  }
  function clearQuote() {
    preview.quotes.delete(id);
    setQuoteId(undefined);
  }
  const pinned = useRef(true);
  const rows = c.messages.filter((m) =>
    root ? m.id === root || m.root === root : !m.root,
  );
  useLayoutEffect(() => {
    const el = list.current!;
    const node = Array.from(el.querySelectorAll<HTMLElement>("article")).find(
      (n) => n.dataset.message === target,
    );
    if (node) {
      node.scrollIntoView({ block: "center" });
      node.classList.add("found");
    } else el.scrollTop = preview.positions.get(id) ?? el.scrollHeight;
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 16;
    if (!root && pinned.current) preview.commit(c.id, { type: "read" });
    const observer = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    document.fonts.ready.then(() => {
      if (el.isConnected && pinned.current) el.scrollTop = el.scrollHeight;
    });
    return () => {
      observer.disconnect();
      node?.classList.remove("found");
    };
  }, [id, preview, target, c.id, root, location.key]);
  useLayoutEffect(() => {
    if (pinned.current) list.current!.scrollTop = list.current!.scrollHeight;
  }, [rows.length]);
  return (
    <>
      <Paper tilt={false} stock="graph" className="chat-paper">
        <div
          className="chat-history"
          ref={list}
          tabIndex={0}
          role="region"
          aria-label="Message history"
          onScroll={(e) => {
            const el = e.currentTarget;
            pinned.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 16;
            if (pinned.current) {
              preview.positions.delete(id);
              if (!root) preview.commit(c.id, { type: "read" });
            } else preview.positions.set(id, el.scrollTop);
          }}
        >
          {!rows.length && <p>Start the conversation in #{c.name}.</p>}
          {rows.map((m, i) => (
            <div key={m.id}>
              {(!i || messageDay(rows[i - 1]!) !== messageDay(m)) && (
                <div className="chat-date">{messageDay(m)}</div>
              )}
              <MessageRow
                {...props}
                data={preview.snapshot()}
                m={m}
                reply={reply}
                onReact={(emoji) => {
                  preview.commit(c.id, { type: "react", id: m.id, emoji });
                  return true;
                }}
                onEdit={async (body) => {
                  preview.commit(c.id, { type: "edit", id: m.id, body });
                }}
                onDelete={async () => {
                  preview.commit(c.id, { type: "delete", id: m.id });
                }}
              />
            </div>
          ))}
        </div>
      </Paper>
      <Composer
        key={id}
        drafts={preview.drafts}
        people={preview.snapshot().people}
        id={id}
        field={field}
        path={props.path}
        quote={quote}
        clearQuote={clearQuote}
        placeholder={
          root
            ? "Reply in thread…"
            : "Message " + (c.kind === "dm" ? "" : "#") + c.name + "…"
        }
        send={(body) =>
          preview.commit(c.id, {
            type: "send",
            body,
            root,
            replyToMessageId: quote?.id,
          })
        }
      />
    </>
  );
}
