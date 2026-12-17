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
  return source ? (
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

function Composer({
  preview,
  id,
  placeholder,
  send,
  field,
  quote,
  path,
  clearQuote,
}: {
  preview: ChatPreview;
  id: string;
  placeholder: string;
  send: (text: string) => boolean;
  field: React.RefObject<HTMLTextAreaElement | null>;
  quote?: Message;
  path: string;
  clearQuote: () => void;
}) {
  const [body, set] = useState(preview.drafts.get(id) ?? "");
  const [picker, setPicker] = useState(false);
  const emojiButton = useRef<HTMLButtonElement>(null);
  const inserted = useRef(false);

  function change(value: string) {
    set(value);
    preview.drafts.set(id, value);
  }
  function insert(start: string, end = "", format = false) {
    const el = field.current;
    if (!el) return;
    const a = el.selectionStart;
    const b = el.selectionEnd;
    const selected = format ? body.slice(a, b) || "text" : "";
    const caret = a + start.length;
    change(body.slice(0, a) + start + selected + end + body.slice(b));
    if (format) el.focus();
    requestAnimationFrame(() =>
      el.setSelectionRange(caret, caret + selected.length),
    );
  }
  function submit() {
    if (!body.trim() || !send(body)) return;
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
          <Quote
            source={quote}
            people={preview.snapshot().people}
            path={path}
          />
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
      <div className="chat-line chat-format">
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
        <small>Shift + Enter for new line</small>
      </div>
      <textarea
        ref={field}
        rows={1}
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
      <div className="chat-line chat-compose-foot">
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
        <button disabled aria-label="Upload unavailable">
          <Icon name="paperclip" size={17} />
        </button>
        <span>Uploads unavailable</span>
        <Button size="sm" disabled={!body.trim()} onClick={submit}>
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
const day = (m: Message) =>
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
function Row({
  preview,
  c,
  path,
  root,
  open,
  m,
  reply,
}: { m: Message; reply: (id: string) => void } & Props) {
  const data = preview.snapshot();
  const person = data.people.find((p) => p.id === m.author)!;
  const mine = data.viewer === person.id;
  const replies = c.messages.filter((r) => r.root === m.id);
  const [edit, set] = useState<string | null>(null);
  const source = c.messages.find((item) => item.id === m.replyToMessageId);
  function react(emoji: string) {
    preview.commit(c.id, { type: "react", id: m.id, emoji });
  }
  return (
    <article data-message={m.id} className={mine ? "mine" : ""}>
      <Face person={person} />
      <div className="chat-copy">
        <div className="chat-meta">
          <strong>{person.name.split(" ")[0]}</strong>
          {person.agent && <b>AI agent</b>}
          <Link title="Link to message" to={path + "/messages/" + m.id}>
            {time(m)}
          </Link>
          {m.edited && !m.deleted && " · edited"}
        </div>
        {edit !== null ? (
          <div className="chat-edit">
            <textarea
              autoFocus
              aria-label="Edit message"
              value={edit}
              onChange={(e) => set(e.target.value)}
            />
            <button
              disabled={!edit.trim()}
              onClick={() => {
                preview.commit(c.id, { type: "edit", id: m.id, body: edit });
                set(null);
              }}
            >
              Save
            </button>{" "}
            <button onClick={() => set(null)}>Cancel</button>
          </div>
        ) : (
          <div className="chat-bubble">
            {m.deleted ? (
              <em>Message deleted</em>
            ) : (
              <>
                {m.replyToMessageId && (
                  <Quote source={source} people={data.people} path={path} />
                )}
                <MessageMarkdown body={m.body} />
              </>
            )}
          </div>
        )}
        {!m.deleted && (
          <>
            {m.artifacts?.map((artifact) => (
              <ArtifactPreview key={artifact.id} artifact={artifact} />
            ))}
            {m.files?.map((file) => (
              <FilePreview key={file.id} file={file} />
            ))}
            <ReactionChips
              message={m}
              people={data.people}
              viewer={data.viewer}
              onReact={react}
            />
          </>
        )}
        {!root && replies.length > 0 && (
          <button className="chat-replies" onClick={() => open(m.id)}>
            {replies.slice(0, 2).map((r) => (
              <Face
                key={r.id}
                person={data.people.find((p) => p.id === r.author)!}
              />
            ))}
            View thread · {replies.length}{" "}
            {replies.length === 1 ? "reply" : "replies"}
          </button>
        )}
      </div>
      {!m.deleted && edit === null && (
        <div className="chat-actions">
          <ReactToMessage
            current={m.reactions?.[data.viewer]}
            onReact={react}
          />
          <button type="button" onClick={() => reply(m.id)}>
            ↩ Reply
          </button>
          {!root && !replies.length && (
            <button type="button" onClick={() => open(m.id)}>
              Start thread
            </button>
          )}
          {mine && (
            <>
              <button onClick={() => set(m.body)}>Edit</button>
              <button
                onClick={() => {
                  if (confirm("Delete this message?"))
                    preview.commit(c.id, { type: "delete", id: m.id });
                }}
              >
                Delete
              </button>
            </>
          )}
        </div>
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
              {(!i || day(rows[i - 1]!) !== day(m)) && (
                <div className="chat-date">{day(m)}</div>
              )}
              <Row {...props} m={m} reply={reply} />
            </div>
          ))}
        </div>
      </Paper>
      <Composer
        key={id}
        preview={preview}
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
