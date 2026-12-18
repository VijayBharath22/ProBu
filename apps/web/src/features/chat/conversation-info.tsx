import { useState } from "react";
import { Link } from "react-router";
import { Icon } from "@/components/ui/icon";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  labels,
  canAccessConversation,
  type Channel,
  type ChatData,
  type ChatArtifact,
  type ChatFile,
  type Message,
} from "./chat-model";
import type { ChatPreview } from "./chat-preview";
import { Face } from "./conversation";
import { ArtifactPreview, CodeBlock, FilePreview } from "./message-content";

const categories = [
  "All",
  "Media",
  "Files",
  "Links",
  "Code",
  "Project artifacts",
] as const;
type Entry = { key: string; message: Message } & (
  | { category: "Media" | "Files"; file: ChatFile }
  | { category: "Links" | "Project artifacts"; artifact: ChatArtifact }
  | { category: "Code"; code: string; language?: string }
);

function sharedContent(channel: Channel) {
  const entries: Entry[] = [];
  for (const message of channel.messages) {
    if (message.deleted) continue;
    for (const file of message.files ?? []) {
      entries.push({
        key: message.id + "/file/" + file.id,
        message,
        file,
        category: file.kind === "image" ? "Media" : "Files",
      });
    }
    const urls = new Set<string>();
    for (const artifact of message.artifacts ?? []) {
      if (artifact.href) urls.add(artifact.href);
      entries.push({
        key: message.id + "/artifact/" + artifact.id,
        message,
        artifact,
        category: artifact.kind === "link" ? "Links" : "Project artifacts",
      });
    }
    const text = message.body
      .replace(
        /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`~]*)[^\n]*\n([\s\S]*?)(?:^ {0,3}\1[`~]*[ \t]*$|$(?![\s\S]))/gm,
        (
          block: string,
          _fence: string,
          language: string,
          code: string,
          offset: number,
        ) => {
          entries.push({
            key: message.id + "/code/" + offset,
            message,
            code: code.replace(/\n$/, ""),
            language,
            category: "Code",
          });
          return " ".repeat(block.length);
        },
      )
      .replace(/(`+)[^\n]*?\1/g, "");
    for (const match of text.matchAll(/https?:\/\/[^\s<>"`]+/gi)) {
      const href = match[0].replace(/[)\].,!?;]+$/, "");
      if (urls.has(href)) continue;
      let domain: string;
      try {
        domain = new URL(href).hostname;
      } catch {
        continue;
      }
      urls.add(href);
      const key = message.id + "/link/" + match.index;
      entries.push({
        key,
        message,
        category: "Links",
        artifact: {
          id: "message-link:" + key,
          kind: "link",
          href,
          title: href,
          subtitle: domain,
        },
      });
    }
  }
  return entries.reverse();
}

export function ConversationInfo({
  channel,
  data,
  preview,
  path,
  close,
  live,
}: {
  channel: Channel;
  data: ChatData;
  preview?: ChatPreview;
  live?: {
    creator?: string;
    members: string[];
    links: {
      url: string;
      messageId: string;
      author: { id: string; name: string };
      date: string;
    }[];
    status?: string;
    more?: () => void;
  };
  path: string;
  close: () => void;
}) {
  const [filter, setFilter] = useState<(typeof categories)[number]>("All");
  const people = data.people.filter((p) => canAccessConversation(channel, p));
  const humans = people.filter(
    (p) => !p.agent && (!live || live.members.includes(p.id)),
  );
  const agents = people.filter((p) => p.agent);
  const creator = humans.find((person) => person.id === channel.createdBy);
  const pins = (channel.pinned ?? []).flatMap((id) =>
    channel.messages.filter((m) => m.id === id && !m.deleted),
  );
  const entries: Entry[] = live
    ? live.links.map((link) => ({
        key: link.messageId + "/" + link.url,
        message: {
          id: link.messageId,
          author: link.author.id,
          date: link.date,
          body: "",
        },
        category: "Links",
        artifact: {
          id: "message-link:" + link.url,
          kind: "link",
          href: link.url,
          title: link.url,
          subtitle: new URL(link.url).hostname,
        },
      }))
    : sharedContent(channel);
  const filtered =
    filter === "All"
      ? entries
      : entries.filter((item) => item.category === filter);

  function messagePath(id: string) {
    return path + "/messages/" + encodeURIComponent(id);
  }

  return (
    <Tabs defaultValue="details" className="chat-info">
      <TabsList aria-label="Conversation information" variant="line">
        <TabsTrigger value="details">Details</TabsTrigger>
        <TabsTrigger value="content">Shared content</TabsTrigger>
      </TabsList>
      <TabsContent value="details" className="chat-info-body">
        <section className="chat-info-summary">
          <strong>{labels[channel.kind]}</strong>
          <p>
            {channel.kind === "dm"
              ? "Only the two participants can access this conversation."
              : (channel.description ?? "No channel description.")}
          </p>
          <p className="chat-info-visibility">
            <Icon name={channel.kind === "shared" ? "bot" : "lock"} size={16} />
            {channel.kind === "shared"
              ? "Authorized project agents have access"
              : "AI access is blocked"}
          </p>
          {(live || channel.kind !== "dm") && channel.createdAt && (
            <p className="chat-info-date">
              Created{" "}
              {new Date(channel.createdAt).toLocaleDateString(undefined, {
                dateStyle: "medium",
              })}
              {live
                ? live.creator
                  ? " by " + live.creator
                  : " · Project default"
                : creator && " by " + creator.name}
            </p>
          )}
        </section>
        <section className="chat-info-people">
          <h3>{channel.kind === "dm" ? "Participants" : "Project members"}</h3>
          <ul>
            {humans.map((person) => (
              <li key={person.id}>
                <Face person={person} />
                <span>
                  {person.name}
                  {person.id === data.viewer && " (you)"}
                </span>
              </li>
            ))}
          </ul>
          {channel.kind === "shared" && (
            <>
              <h3>Connected agents</h3>
              {agents.length ? (
                <ul>
                  {agents.map((person) => (
                    <li key={person.id}>
                      <Face person={person} />
                      <span>{person.name}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No connected agents.</p>
              )}
            </>
          )}
        </section>
        {preview && (
          <label className="chat-info-preference">
            <span>
              <strong>Mute notifications</strong>
              <small>Preview preference</small>
            </span>
            <input
              type="checkbox"
              checked={!!channel.muted}
              onChange={(e) =>
                preview.commit(channel.id, {
                  type: "mute",
                  muted: e.target.checked,
                })
              }
            />
          </label>
        )}
        {preview && channel.kind !== "dm" && (
          <section className="chat-info-pins">
            <h3>Pinned messages</h3>
            {pins.length ? (
              pins.map((message) => (
                <Link
                  key={message.id}
                  to={messagePath(message.id)}
                  onClick={close}
                >
                  <Icon name="bookmark" size={16} />
                  <span>
                    {message.body ||
                      message.files?.[0]?.name ||
                      "View pinned message"}
                  </span>
                </Link>
              ))
            ) : (
              <p>No pinned messages.</p>
            )}
          </section>
        )}
      </TabsContent>
      <TabsContent value="content" className="chat-info-body">
        <div
          className="chat-info-filters"
          role="group"
          aria-label="Filter shared content"
        >
          {categories
            .filter(
              (category) =>
                !live || !["Code", "Project artifacts"].includes(category),
            )
            .map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={category === filter}
                onClick={() => setFilter(category)}
              >
                {category}
              </button>
            ))}
        </div>
        <p className="sr-only" role="status">
          {filtered.length} shared items
        </p>
        <div className="chat-info-items">
          {live?.status && <p role="status">{live.status}</p>}
          {!filtered.length && !live?.status && (
            <p>
              No {filter === "All" ? "shared content" : filter.toLowerCase()}{" "}
              yet.
            </p>
          )}
          {filtered.map((item) => (
            <div key={item.key} className="chat-info-entry">
              {"file" in item ? (
                <FilePreview file={item.file} />
              ) : "artifact" in item ? (
                <ArtifactPreview artifact={item.artifact} />
              ) : (
                <CodeBlock code={item.code} language={item.language} />
              )}
              <Link to={messagePath(item.message.id)} onClick={close}>
                {people.find((p) => p.id === item.message.author)?.name} ·{" "}
                {new Date(item.message.date).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })}{" "}
                · View message
              </Link>
            </div>
          ))}
          {live?.more && (
            <button type="button" onClick={live.more}>
              Load older links
            </button>
          )}
        </div>
      </TabsContent>
    </Tabs>
  );
}
