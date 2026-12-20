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

export type OverviewFixture = {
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
) => OverviewFixture | null | Promise<OverviewFixture | null>;

/** Icons the Overview draws from the hand-drawn set. */
export type OverviewIcon =
  | "trending-up"
  | "git-branch"
  | "triangle-alert"
  | "lightbulb"
  | "bot"
  | "circle-check"
  | "clock";

export type OverviewViewTask = {
  id: string;
  key?: string;
  title: string;
  status: "done" | "in progress" | "to do" | "in review" | "backlog";
  due?: string;
  blocked?: boolean;
  agent?: string;
  href?: string;
};

export type OverviewViewMember = OverviewMember & { agent?: boolean };

/**
 * What the Overview renders. The development preview and the live project page
 * both produce this shape, so the composition is the same for each source.
 */
export type OverviewData = {
  mode: "preview" | "live";
  date: string;
  /** Viewer's local hour (0-23) for the greeting. Previews fix the evening. */
  hour: number;
  target?: { date: string; label: string };
  totals: { completed: number; planned: number };
  /** Open and overdue counts for the status line when there is no target date. */
  status?: string;
  stats: readonly { value: number; label: string }[];
  taskSheet: { eyebrow: string; empty: string };
  tasks: readonly OverviewViewTask[];
  pulse: {
    title: string;
    note: string;
    sparkle: boolean;
    items: readonly {
      icon: OverviewIcon;
      term: string;
      text: string;
      href?: string;
    }[];
    callout?: { term: string; text: string; href?: string };
  };
  members: readonly OverviewViewMember[];
  activity: readonly {
    id: string;
    actor: OverviewViewMember["id"];
    action: string;
    subject: string;
    module?: OverviewModule;
    href?: string;
    detail?: string;
    time: string;
  }[];
  conversations: readonly {
    id: string;
    channel: string;
    author: string;
    agent?: boolean;
    message: string;
    time: string;
    unread?: number;
    href?: string;
  }[];
  /** Due dates (YYYY-MM-DD) with the number of open tasks due that day. */
  dueDates: Readonly<Record<string, number>>;
  canvas:
    | {
        kind: "fixture";
        title: string;
        updated: string;
        nodes: readonly [string, string, string, string, string];
      }
    | {
        kind: "scene";
        title: string;
        updated: string;
        href: string;
        locked?: boolean;
        scene: {
          nodes: readonly {
            id: string;
            label: string;
            x: number;
            y: number;
            w: number;
            h: number;
          }[];
          edges: readonly { from: string; to: string }[];
          truncated: boolean;
        };
      }
    | { kind: "list"; titles: readonly string[]; href: string }
    | { kind: "none" };
  documents: readonly {
    id: string;
    title: string;
    detail: string;
    updated: string;
    href?: string;
    locked?: boolean;
  }[];
  side:
    | { kind: "resources"; items: OverviewFixture["resources"] }
    | {
        kind: "agents";
        items: readonly {
          id: string;
          name: string;
          client: string;
          status: "active" | "disabled";
          note: string;
          href?: string;
        }[];
      };
};
