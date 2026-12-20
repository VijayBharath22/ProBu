import type {
  OverviewTask as ApiTask,
  ProjectOverview,
} from "@probu/contracts";
import { chatPath } from "../chat/chat-model";
import { taskPath } from "../tasks/task-model";
import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import type {
  OverviewData,
  OverviewFixture,
  OverviewViewMember,
  OverviewViewTask,
} from "./overview-model";

const tones = ["teal", "lemon", "tomato"] as const;
const firstName = (name: string) => name.split(" ")[0] ?? name;

/** Compact relative time for activity rows: "just now", "5m", "3h", "2d", "Dec 3". */
export function relativeTime(value: string, now = Date.now()) {
  const seconds = Math.max(0, (now - Date.parse(value)) / 1000);
  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)}h ago`;
  if (seconds < 7 * 86_400) return `${Math.round(seconds / 86_400)}d ago`;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

/** Today's calendar date in the viewer's own time zone as YYYY-MM-DD. */
export function localDate(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function previewView(fixture: OverviewFixture): OverviewData {
  const open = fixture.tasks.filter((task) => task.status !== "done").length;
  const days = Math.round(
    (Date.parse(fixture.target.date) - Date.parse(fixture.date)) / 86_400_000,
  );
  const weekday = new Intl.DateTimeFormat("en", {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(fixture.date));
  return {
    mode: "preview",
    date: fixture.date,
    hour: 19,
    target: fixture.target,
    totals: {
      completed: fixture.totals.completed,
      planned: fixture.totals.planned,
    },
    status:
      days > 0
        ? `${days === 1 ? "1 day" : `${days} days`} until ${fixture.target.label}`
        : undefined,
    stats: [
      {
        value: fixture.totals.completedThisWeek,
        label: "tasks done this week",
      },
      { value: open, label: "open on my plate" },
      { value: fixture.totals.merged, label: "PRs merged" },
    ],
    taskSheet: {
      eyebrow: `My tasks · ${weekday}`,
      empty: "No tasks on your list.",
    },
    tasks: fixture.tasks.map((task) => ({ ...task })),
    pulse: {
      title: "Project Pulse",
      note: "Sample brief",
      sparkle: true,
      items: [
        { icon: "trending-up", term: "Shipped", text: fixture.pulse.shipped },
        { icon: "git-branch", term: "In flight", text: fixture.pulse.inFlight },
        {
          icon: "triangle-alert",
          term: "Blocker",
          text: fixture.pulse.blocker,
        },
      ],
      callout: { term: "Next priority", text: fixture.pulse.next },
    },
    members: fixture.members,
    activity: fixture.activity,
    conversations: fixture.conversations.map((item) => ({
      ...item,
      id: item.channel,
    })),
    dueDates: {},
    canvas: { kind: "fixture", ...fixture.canvas },
    documents: fixture.documents.map((item) => ({ ...item, id: item.title })),
    side: { kind: "resources", items: fixture.resources },
  };
}

export function liveView(input: {
  overview: ProjectOverview;
  conversations: readonly {
    id: string;
    conversationId: string;
    name: string;
    date: string;
    excerpt: string;
    author: { id: string; name: string; kind?: "human" | "agent" };
  }[];
  members: readonly { id: string; name: string }[];
  project: WorkspaceProject;
  now?: Date;
}): OverviewData {
  const { overview, project } = input;
  const now = input.now ?? new Date();
  const { tasks } = overview;
  const people = new Map<string, OverviewViewMember>();
  let human = 0;
  const remember = (id: string, name: string, kind: "human" | "agent") => {
    if (people.has(id)) return;
    people.set(
      id,
      kind === "agent"
        ? { id, name, tone: "grape", agent: true }
        : { id, name, tone: tones[human++ % tones.length]! },
    );
  };
  input.members.forEach(({ id, name }) => remember(id, name, "human"));
  overview.activity.forEach(({ actor }) =>
    remember(actor.id, actor.name, actor.kind),
  );
  input.conversations.forEach(({ author }) =>
    remember(author.id, author.name, author.kind ?? "human"),
  );

  const task = (item: ApiTask): OverviewViewTask => ({
    id: item.id,
    key: item.key,
    title: item.title,
    status: item.status,
    due: item.due ?? undefined,
    blocked: item.blocked,
    agent: item.claimedBy ?? undefined,
    href: taskPath(project, item.id),
  });
  const mineMode = tasks.mineOpen > 0;
  const sheet = (mineMode ? tasks.mine : tasks.recent).map(task);
  const names = (items: readonly ApiTask[]) =>
    items
      .slice(0, 2)
      .map((item) => item.title)
      .join(" · ") + (items.length > 2 ? ` · +${items.length - 2} more` : "");

  const pulseItems: OverviewData["pulse"]["items"][number][] = [
    {
      icon: "trending-up",
      term: "Done",
      text: tasks.recentlyDone.length
        ? names(tasks.recentlyDone)
        : "Nothing finished yet.",
      href:
        tasks.recentlyDone[0] && taskPath(project, tasks.recentlyDone[0].id),
    },
    {
      icon: "git-branch",
      term: "In flight",
      text: tasks.inFlight.length
        ? names(tasks.inFlight)
        : "Nothing is in progress.",
      href: tasks.inFlight[0] && taskPath(project, tasks.inFlight[0].id),
    },
  ];
  if (tasks.blocked.length)
    pulseItems.push({
      icon: "triangle-alert",
      term: "Blocked",
      text: tasks.blocked
        .slice(0, 2)
        .map((item) =>
          item.blocker ? `${item.title} — ${item.blocker}` : item.title,
        )
        .join(" · "),
      href: taskPath(project, tasks.blocked[0]!.id),
    });

  const seen = new Set<string>();
  const conversations = input.conversations
    .filter((message) => {
      if (seen.has(message.conversationId)) return false;
      seen.add(message.conversationId);
      return true;
    })
    .slice(0, 3)
    .map((message) => ({
      id: message.conversationId,
      channel: message.name,
      author: firstName(message.author.name),
      agent: message.author.kind === "agent",
      message: message.excerpt,
      time: relativeTime(message.date, now.getTime()),
      href: chatPath(project, message.conversationId, message.id),
    }));

  const activity = overview.activity.map((event) => {
    const { subject } = event;
    const isTask = subject.kind === "task";
    const phrase = {
      task_created: "created a task",
      task_completed: "completed",
      task_moved: "moved",
      task_claimed: "claimed",
      task_commented: "commented on",
      document_created: "created the document",
      document_edited: "edited",
      document_renamed: "renamed a document to",
      canvas_created: "created the canvas",
      canvas_edited: "edited the canvas",
      canvas_renamed: "renamed a canvas to",
      channel_created: "opened the channel",
    }[event.action];
    const path =
      subject.kind === "task"
        ? taskPath(project, subject.id)
        : subject.kind === "document"
          ? `${projectPath(project, "documents")}/${subject.id}`
          : subject.kind === "canvas"
            ? `${projectPath(project, "canvas")}/${subject.id}`
            : `${projectPath(project, "chat")}/${subject.id}`;
    return {
      id: event.id,
      actor: event.actor.id,
      action: phrase,
      subject: isTask ? (subject.key ?? subject.label) : subject.label,
      href: path,
      detail: isTask ? subject.label : undefined,
      time: relativeTime(event.at, now.getTime()),
    };
  });

  const statusParts = [
    tasks.open ? `${tasks.open} open` : undefined,
    tasks.overdue ? `${tasks.overdue} overdue` : undefined,
  ].filter(Boolean);
  const hasAgents = overview.agents.length > 0;
  const weekday = new Intl.DateTimeFormat("en", { weekday: "long" }).format(
    now,
  );
  const dueDates: Record<string, number> = {};
  for (const { date, count } of tasks.dueDates) dueDates[date] = count;

  const { preview, recent } = overview.canvases;
  const previewRecent = preview
    ? recent.find((item) => item.id === preview.id)
    : undefined;

  return {
    mode: "live",
    date: localDate(now),
    hour: now.getHours(),
    totals: { completed: tasks.done, planned: tasks.total },
    status: tasks.total
      ? statusParts.length
        ? statusParts.join(" · ")
        : "everything is done"
      : undefined,
    stats: [
      { value: tasks.doneThisWeek, label: "tasks done this week" },
      { value: tasks.mineOpen, label: "open on my plate" },
      hasAgents
        ? { value: tasks.claimedByAgents, label: "held by AI agents" }
        : { value: tasks.open, label: "open in total" },
    ],
    taskSheet: {
      eyebrow: `${mineMode ? "My tasks" : "Open tasks"} · ${weekday}`,
      empty: tasks.total
        ? "Nothing is open. Every task is done."
        : "No tasks yet. Add the first one to start the list.",
    },
    tasks: sheet,
    pulse: {
      title: "Project pulse",
      note: "From the board",
      sparkle: false,
      items: pulseItems,
      callout: tasks.upNext
        ? {
            term: "Up next",
            text: `${tasks.upNext.title} · ${tasks.upNext.priority} priority${
              tasks.upNext.due ? `, due ${tasks.upNext.due}` : ""
            }`,
            href: taskPath(project, tasks.upNext.id),
          }
        : undefined,
    },
    members: [...people.values()],
    activity,
    conversations,
    dueDates,
    canvas: preview
      ? {
          kind: "scene",
          title: preview.title,
          updated: `edited ${relativeTime(preview.updatedAt, now.getTime())}`,
          href: `${projectPath(project, "canvas")}/${preview.id}`,
          locked: previewRecent?.visibility === "human_only",
          scene: preview.scene,
        }
      : recent.length
        ? {
            kind: "list",
            titles: recent.map((item) => item.title),
            href: `${projectPath(project, "canvas")}/${recent[0]!.id}`,
          }
        : { kind: "none" },
    documents: overview.documents.map((item) => ({
      id: item.id,
      title: item.title,
      detail:
        item.visibility === "human_only"
          ? "Human-only"
          : (item.folder ?? `Created by ${firstName(item.createdBy.name)}`),
      updated: relativeTime(item.updatedAt, now.getTime()),
      href: `${projectPath(project, "documents")}/${item.id}`,
      locked: item.visibility === "human_only",
    })),
    side: {
      kind: "agents",
      items: overview.agents
        .filter((agent) => agent.status !== "revoked")
        .map((agent) => ({
          id: agent.id,
          name: agent.name,
          client: agent.client,
          status: agent.status === "disabled" ? "disabled" : "active",
          note: agent.claims.length
            ? `Working on ${agent.claims[0]!.key} · ${agent.claims[0]!.title}${
                agent.claims.length > 1 ? ` · +${agent.claims.length - 1}` : ""
              }`
            : agent.lastSeenAt
              ? `Last active ${relativeTime(agent.lastSeenAt, now.getTime())}`
              : "No activity yet",
          href: agent.claims[0] && taskPath(project, agent.claims[0].id),
        })),
    },
  };
}
