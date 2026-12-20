import type { ProjectOverview } from "@probu/contracts";
import { chatPath } from "../chat/chat-model";
import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import type { OverviewData } from "./overview-model";

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export function relativeTime(value: string, now = Date.now()) {
  const seconds = Math.max(0, (now - Date.parse(value)) / 1000);
  if (seconds < 45) return "Just now";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)}d ago`;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

export function localDate(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

const activityPhrases = {
  task_created: "created",
  task_completed: "completed",
  task_moved: "moved",
  task_claimed: "claimed",
  task_commented: "commented on",
  document_created: "created",
  document_edited: "edited",
  document_renamed: "renamed",
  canvas_created: "created",
  canvas_edited: "edited",
  canvas_renamed: "renamed",
  channel_created: "opened",
} satisfies Record<ProjectOverview["activity"][number]["action"], string>;

const subjectModules = {
  task: "tasks",
  document: "documents",
  canvas: "canvas",
  channel: "chat",
} as const;

export function liveView(input: {
  overview: ProjectOverview;
  conversations: readonly {
    id: string;
    conversationId: string;
    name: string;
    date: string;
    excerpt: string;
    author: { name: string; kind?: "human" | "agent" };
  }[];
  project: WorkspaceProject;
  now?: Date;
}): OverviewData {
  const { overview, project } = input;
  const now = input.now ?? new Date();
  const time = (value: string) => relativeTime(value, now.getTime());
  const href = (
    module: "tasks" | "chat" | "documents" | "canvas",
    id: string,
  ) => `${projectPath(project, module)}/${id}`;
  const seen = new Set<string>();

  return {
    date: localDate(now),
    hour: now.getHours(),
    totals: { completed: overview.tasks.done, planned: overview.tasks.total },
    statusCounts: overview.tasks.statusCounts,
    tasks: overview.tasks.mine.slice(0, 3).map((task) => ({
      ...task,
      due: task.due ?? undefined,
    })),
    chats: input.conversations
      .filter(({ conversationId }) => {
        if (seen.has(conversationId)) return false;
        seen.add(conversationId);
        return true;
      })
      .slice(0, 3)
      .map((message) => ({
        id: message.conversationId,
        title: message.name,
        excerpt: `${message.author.kind === "agent" ? message.author.name : firstName(message.author.name)}: ${message.excerpt}`,
        time: time(message.date),
        href: chatPath(project, message.conversationId, message.id),
      })),
    agents: overview.agents
      .filter(({ status }) => status === "active")
      .sort(
        (a, b) =>
          Number(Boolean(b.claims.length)) - Number(Boolean(a.claims.length)),
      )
      .slice(0, 2)
      .map((agent) => {
        const claim = agent.claims[0];
        const event = overview.activity.find(
          ({ actor }) => actor.kind === "agent" && actor.id === agent.id,
        );
        return {
          id: agent.id,
          name: agent.name,
          note: claim
            ? `Claimed · ${claim.title}`
            : event
              ? `${activityPhrases[event.action]} ${event.subject.label}`
              : agent.lastSeenAt
                ? "Last used a project tool"
                : "No recorded activity",
          time: event
            ? time(event.at)
            : agent.lastSeenAt
              ? time(agent.lastSeenAt)
              : undefined,
          href: claim
            ? href("tasks", claim.id)
            : event
              ? href(subjectModules[event.subject.kind], event.subject.id)
              : undefined,
        };
      }),
    activity: overview.activity.slice(0, 3).map((event) => ({
      id: event.id,
      actor:
        event.actor.kind === "agent"
          ? event.actor.name
          : firstName(event.actor.name),
      agent: event.actor.kind === "agent",
      action: activityPhrases[event.action],
      subject: event.subject.key ?? event.subject.label,
      detail: event.subject.key ? event.subject.label : undefined,
      time: time(event.at),
      href: href(subjectModules[event.subject.kind], event.subject.id),
    })),
    documents: overview.documents.slice(0, 2).map((item) => ({
      id: item.id,
      title: item.title,
      updated: time(item.updatedAt),
      href: href("documents", item.id),
      locked: item.visibility === "human_only",
    })),
    canvases: overview.canvases.recent.slice(0, 2).map((item) => ({
      id: item.id,
      title: item.title,
      updated: time(item.updatedAt),
      href: href("canvas", item.id),
      locked: item.visibility === "human_only",
      scene:
        item.visibility !== "human_only" &&
        item.id === overview.canvases.preview?.id
          ? overview.canvases.preview.scene
          : undefined,
    })),
  };
}
