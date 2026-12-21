import type { OverviewMember } from "../overview/overview-model";
import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";

export type Person = OverviewMember & { agent?: boolean };
export type ChatFile = {
  id: string;
  kind: "image" | "pdf" | "document" | "source" | "archive" | "file";
  name: string;
  size: string;
  image?: string;
  alt?: string;
  downloadUrl?: string;
  mediaType?: string;
};
type ArtifactDetails = {
  id: string;
  title: string;
  description?: string;
  href?: string;
};
export type ChatArtifact = ArtifactDetails &
  (
    | {
        kind: "pr" | "issue" | "commit";
        repository: string;
        reference: string;
        author: string;
        status?: "Open" | "Merged" | "Closed";
        changes?: [added: number, removed: number];
      }
    | { kind: "task" | "document" | "link"; subtitle: string }
  );
export type Message = {
  id: string;
  author: string;
  body: string;
  date: string;
  mentions?: { id: string; name: string }[];
  root?: string;
  threadReplyCount?: number;
  replyToMessageId?: string;
  edited?: boolean;
  version?: number;
  sequence?: string;
  quotePreview?: { source?: Message };
  pending?: "sending" | "retry";
  submissionId?: string;
  deleted?: boolean;
  files?: ChatFile[];
  artifacts?: ChatArtifact[];
  reactions?: Record<string, string>;
};
export type Channel = {
  id: string;
  name: string;
  unread: number;
  messages: Message[];
  description?: string;
  createdAt?: string;
  createdBy?: string;
  pinned?: string[];
  muted?: boolean;
} & (
  | { kind: "shared" }
  | { kind: "human" }
  | { kind: "dm"; participants: [string, string] }
);
export const labels = {
  shared: "AI-enabled",
  human: "Human-only",
  dm: "Private DM",
};
export type ChatData = {
  viewer: string;
  people: Person[];
  channels: Channel[];
  start: string;
};
export type ChatSource = (
  slug: string,
  request: Request,
) => Promise<ChatData | null>;
export function chatPath(
  project: WorkspaceProject,
  id: string,
  message?: string,
) {
  return (
    projectPath(project, "chat") +
    "/" +
    encodeURIComponent(id) +
    (message ? "/messages/" + encodeURIComponent(message) : "")
  );
}
export function canAccessConversation(c: Channel, actor?: Person) {
  return (
    !!actor &&
    (c.kind === "shared" ||
      (!actor.agent &&
        (c.kind === "human" || c.participants.includes(actor.id))))
  );
}
export function visibleChat(data: ChatData) {
  const viewer = data.people.find((p) => p.id === data.viewer);
  const people = new Map(data.people.map((person) => [person.id, person]));
  const channels = data.channels
    .filter((c) => canAccessConversation(c, viewer))
    .map((c) => ({
      ...c,
      messages: c.messages
        .filter((m) => canAccessConversation(c, people.get(m.author)))
        .map((m) =>
          m.reactions
            ? {
                ...m,
                reactions: Object.fromEntries(
                  Object.entries(m.reactions).filter(([actor]) =>
                    canAccessConversation(c, people.get(actor)),
                  ),
                ),
              }
            : m,
        ),
    }));
  return { ...data, channels };
}
export function searchMessages(channels: Channel[], query: string) {
  const term = query.trim().toLowerCase();
  return term
    ? channels.flatMap((channel) =>
        channel.messages
          .filter((m) => !m.deleted && m.body.toLowerCase().includes(term))
          .map((message) => ({ channel, message })),
      )
    : [];
}
