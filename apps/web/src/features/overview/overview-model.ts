import type { ProjectOverview } from "@probu/contracts";
import type { TaskStatus } from "../tasks/task-model";

export type OverviewMember = {
  id: string;
  name: string;
  tone: "teal" | "lemon" | "tomato" | "grape";
};

export type OverviewTask = {
  id: string;
  key: string;
  title: string;
  status: TaskStatus;
  complete?: boolean;
  due?: string;
  blocked?: boolean;
  version?: number;
};

export type OverviewCard = {
  id: string;
  title: string;
  updated: string;
  href?: string;
  locked?: boolean;
  scene?: NonNullable<ProjectOverview["canvases"]["preview"]>["scene"];
};

export type OverviewData = {
  date: string;
  hour: number;
  totals: { completed: number; planned: number };
  statusCounts: ProjectOverview["tasks"]["statusCounts"];
  tasks: readonly OverviewTask[];
  chats: readonly {
    id: string;
    title: string;
    excerpt: string;
    time: string;
    href?: string;
    unread?: number;
  }[];
  agents: readonly {
    id: string;
    name: string;
    note: string;
    time?: string;
    href?: string;
  }[];
  activity: readonly {
    id: string;
    actor: string;
    agent?: boolean;
    action: string;
    subject: string;
    detail?: string;
    time: string;
    href?: string;
  }[];
  documents: readonly OverviewCard[];
  canvases: readonly OverviewCard[];
};

export type OverviewSource = (
  projectSlug: string,
  request: Request,
) => OverviewData | null | Promise<OverviewData | null>;
