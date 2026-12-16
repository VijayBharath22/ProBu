import type { WorkspaceModule } from "../workspace/workspace-model";

type OverviewModule = Exclude<WorkspaceModule["slug"], "overview">;

export type OverviewMember = {
  id: string;
  name: string;
  tone: "teal" | "lemon" | "tomato" | "grape";
};

export type OverviewTask = {
  id: string;
  title: string;
  status: "done" | "in progress" | "to do";
  due?: string;
};

export type OverviewData = {
  date: string;
  target: { date: string; label: string };
  totals: {
    completed: number;
    planned: number;
    completedThisWeek: number;
    merged: number;
  };
  pulse: { shipped: string; inFlight: string; blocker: string; next: string };
  tasks: readonly OverviewTask[];
  members: readonly OverviewMember[];
  activity: readonly {
    id: string;
    actor: OverviewMember["id"];
    action: string;
    subject: string;
    module?: OverviewModule;
    detail?: string;
    time: string;
  }[];
  conversations: readonly {
    channel: string;
    author: string;
    message: string;
    time: string;
    unread?: number;
  }[];
  canvas: {
    title: string;
    updated: string;
    nodes: readonly [string, string, string, string, string];
  };
  documents: readonly { title: string; detail: string; updated: string }[];
  resources: readonly {
    title: string;
    detail: string;
    kind: "repository" | "archive" | "map" | "reference";
  }[];
};

export type OverviewSource = (
  projectSlug: string,
  request: Request,
) => OverviewData | null | Promise<OverviewData | null>;
