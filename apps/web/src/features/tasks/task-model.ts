import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import type { OverviewMember } from "../overview/overview-model";

export const statuses = [
  "backlog",
  "to do",
  "in progress",
  "in review",
  "done",
] as const;
export const priorities = ["low", "medium", "high", "urgent"] as const;
export type TaskStatus = (typeof statuses)[number];
export type Priority = (typeof priorities)[number];

export type TaskFields = {
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assignee: string;
  due: string;
  labels: string[];
  blocked: boolean;
  blocker: string;
};

export type TaskEntry = {
  id: string;
  actor: string;
  text: string;
  date: string;
};
export type TaskResource = {
  id: string;
  title: string;
  summary: string;
  kind:
    | "pull request"
    | "document"
    | "canvas"
    | "decision"
    | "resource"
    | "message";
  module?: "documents" | "canvas" | "resources" | "chat";
};

export type Task = TaskFields & {
  id: string;
  reporter: string;
  created: string;
  updated?: string;
  subtasks: { id: string; title: string; done: boolean; assignee?: string }[];
  comments: TaskEntry[];
  activity: TaskEntry[];
  resources: string[];
  context?: string;
};

export type TaskProject = {
  tasks: readonly Task[];
  members: readonly OverviewMember[];
  date: string;
  prefix: string;
  viewer: string;
  resources: readonly TaskResource[];
};

export type TaskSource = (
  slug: string,
  request: Request,
) => TaskProject | null | Promise<TaskProject | null>;

export function taskPath(project: WorkspaceProject, id?: string) {
  const base = projectPath(project, "tasks");
  return id ? base + "/" + encodeURIComponent(id) : base;
}

export function taskDate(
  value: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    ...options,
  }).format(new Date(value));
}

export function isOverdue(task: Task, date: string) {
  return Boolean(task.due && task.due < date && task.status !== "done");
}

export function blankTask(status: TaskStatus): TaskFields {
  return {
    title: "",
    description: "",
    status,
    priority: "medium",
    assignee: "",
    due: "",
    labels: [],
    blocked: false,
    blocker: "",
  };
}
