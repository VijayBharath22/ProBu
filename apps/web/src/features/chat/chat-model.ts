import type { OverviewMember } from "../overview/overview-model";
import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";

export type Person = OverviewMember & { agent?: boolean };
export type Message = {
  id: string;
  author: string;
  body: string;
  date: string;
  root?: string;
  edited?: boolean;
  deleted?: boolean;
  attachment?: string;
};
export type Channel = {
  id: string;
  name: string;
  unread: number;
  messages: Message[];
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
export function visibleChat(data: ChatData) {
  const viewer = data.people.find((p) => p.id === data.viewer);
  const channels = data.channels
    .filter(
      (c) =>
        viewer &&
        (c.kind === "shared" ||
          (!viewer.agent &&
            (c.kind === "human" || c.participants.includes(viewer.id)))),
    )
    .map((c) => ({
      ...c,
      messages: c.messages.filter((m) =>
        data.people.some(
          (p) =>
            p.id === m.author &&
            (c.kind === "shared" ||
              (!p.agent &&
                (c.kind === "human" || c.participants.includes(p.id)))),
        ),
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
