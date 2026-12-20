import {
  defaultTaskColumns,
  taskPriorities,
  type TaskCard,
} from "@probu/contracts";
import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import type { OverviewMember } from "../overview/overview-model";

export const statuses = defaultTaskColumns.map(({ key }) => key);
export const priorities = taskPriorities;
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
  name?: string;
  kind?: "human" | "agent";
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

export type TaskOrderVersion = { version: number; revision: number };
export type TaskAnchor = { id: string; side: "before" | "after" };
export type TaskChange =
  | { type: "create"; fields: TaskFields }
  | { type: "edit"; id: string; fields: Partial<TaskFields>; version?: number }
  | {
      type: "move";
      id: string;
      status: TaskStatus;
      anchor?: TaskAnchor;
      expected?: TaskOrderVersion;
    }
  | { type: "comment" | "subtask"; id: string; text: string }
  | { type: "toggle"; id: string; subtask: string; done: boolean }
  | { type: "remove" | "release"; id: string };

export type Task = TaskFields & {
  key?: string;
  version?: number;
  complete?: boolean;
  commentCount?: number;
  reporterName?: string;
  reporterKind?: "human" | "agent";
  updaterName?: string;
  updaterKind?: "human" | "agent";
  activeClaim?: TaskCard["activeClaim"];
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
  live?: boolean;
  revision?: number;
  labels?: readonly string[];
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
  return Boolean(
    task.due && task.due < date && !(task.complete ?? task.status === "done"),
  );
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
