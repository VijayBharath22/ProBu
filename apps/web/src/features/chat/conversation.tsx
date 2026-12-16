import { useLayoutEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { Channel, Person, Message } from "./chat-model";
import type { ChatPreview } from "./chat-preview";

export function Face({ person }: { person: Person }) {
  return (
    <Avatar
      data-tone={
        { teal: "mint", lemon: "yellow", tomato: "peach", grape: "lilac" }[
          person.tone
        ]
      }
      size="sm"
    >
      <AvatarFallback name={person.name} tone={person.tone} />
    </Avatar>
  );
}
const formats = [
  ["B", "**", "**", "Bold"],
  ["I", "*", "*", "Italic"],
  ["</>", "`", "`", "Inline code"],
  ["Link", "[", "](https://)"],
  ["List", "- ", ""],
] as const;
function Composer({
  preview,
  id,
  placeholder,
  send,
}: {
  preview: ChatPreview;
  id: string;
  placeholder: string;
  send: (text: string) => void;
}) {
  const [body, set] = useState(preview.drafts.get(id) ?? "");
  const field = useRef<HTMLTextAreaElement>(null);
  function change(value: string) {
    set(value);
    preview.drafts.set(id, value);
  }
  function submit() {
    if (body.trim()) {
      send(body);
      change("");
      field.current?.focus();
    }
  }
  return (
    <Paper
      tilt={false}
      tape="top"
      tapeKind="washi-stripes"
      className="chat-compose"
    >
      <div className="chat-line">
        {formats.map(([name, start, end, label]) => (
          <button
            key={name}
            aria-label={label ?? name}
            onClick={() => {
              const el = field.current!;
              const a = el.selectionStart,
                b = el.selectionEnd;
              const selected = body.slice(a, b) || "text";
              change(body.slice(0, a) + start + selected + end + body.slice(b));
              el.focus();
              requestAnimationFrame(() =>
                el.setSelectionRange(
                  a + start.length,
                  a + start.length + selected.length,
                ),
              );
            }}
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
          }
        }}
      />
      <div className="chat-line">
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
function Row({ preview, c, path, root, open, m }: { m: Message } & Props) {
  const data = preview.snapshot();
  const person = data.people.find((p) => p.id === m.author)!;
  const mine = data.viewer === person.id;
  const replies = c.messages.filter((r) => r.root === m.id);
  const [edit, set] = useState<string | null>(null);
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
              <Markdown
                skipHtml
                disallowedElements={["img"]}
                remarkPlugins={[gfm]}
                components={{
                  a: ({ href, children }) =>
                    /^https?:\/\//i.test(href ?? "") ? (
                      <a href={href} target="_blank" rel="noreferrer">
                        {children}
                      </a>
                    ) : (
                      <>{children}</>
                    ),
                }}
              >
                {m.body}
              </Markdown>
            )}
          </div>
        )}
        {m.attachment && (
          <div className="chat-file">
            <Icon name="paperclip" size={14} />
            {m.attachment}
          </div>
        )}
        {!root && replies.length > 0 && (
          <button className="chat-replies" onClick={() => open(m.id)}>
            {replies.slice(0, 2).map((r) => (
              <Face
                key={r.id}
                person={data.people.find((p) => p.id === r.author)!}
              />
            ))}
            {replies.length} {replies.length === 1 ? "reply" : "replies"} · last{" "}
            {time(replies.at(-1)!)}
          </button>
        )}
      </div>
      {!m.deleted && edit === null && (
        <div className="chat-actions">
          {!root && <button onClick={() => open(m.id)}>↩ Reply</button>}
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
  }, [id, preview, target, c.id, root]);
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
              <Row {...props} m={m} />
            </div>
          ))}
        </div>
      </Paper>
      <Composer
        preview={preview}
        id={id}
        placeholder={
          root
            ? "Reply in thread…"
            : "Message " + (c.kind === "dm" ? "" : "#") + c.name + "…"
        }
        send={(body) => preview.commit(c.id, { type: "send", body, root })}
      />
    </>
  );
}
