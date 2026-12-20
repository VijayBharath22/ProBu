import type { WorkspaceModule } from "../workspace/workspace-model";
import type { OverviewMember } from "./overview-model";

type OverviewModule = Exclude<WorkspaceModule["slug"], "overview">;

type OverviewTask = {
  id: string;
  title: string;
  status: "done" | "in progress" | "to do";
  due?: string;
};

type OverviewFixture = {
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

const date = "2026-12-16";
const maya = { id: "maya", name: "Maya Raman", tone: "teal" } as const;

const fixtures = new Map<string, OverviewFixture>([
  [
    "hackstellar",
    {
      date,
      target: { date: "2026-12-18", label: "final submission" },
      totals: { completed: 17, planned: 25, completedThisWeek: 17, merged: 9 },
      pulse: {
        shipped: "Telemetry charts hold 60 fps. Rae merged PR #428.",
        inFlight:
          "OAuth sign-in (you) and the alert panel loading state (Nora).",
        blocker:
          "DB access policies are needed before API freeze, Dec 17 at 18:00.",
        next: "Review Nora’s alert panel, then finish JWT rotation.",
      },
      tasks: [
        { id: "HS-101", title: "Set up project repository", status: "done" },
        {
          id: "HS-106",
          title: "Implement OAuth sign-in",
          status: "in progress",
          due: "2026-12-15",
        },
        {
          id: "HS-112",
          title: "Build WebSocket stream parser",
          status: "to do",
          due: "2026-12-16",
        },
        {
          id: "HS-116",
          title: "Configure DB access policies",
          status: "to do",
          due: "2026-12-17",
        },
        {
          id: "HS-119",
          title: "Add JWT refresh rotation",
          status: "to do",
          due: "2026-12-18",
        },
      ],
      members: [
        maya,
        { id: "rae", name: "Rae Kim", tone: "lemon" },
        { id: "nora", name: "Nora Chen", tone: "tomato" },
        { id: "eli", name: "Eli Patel", tone: "grape" },
      ],
      activity: [
        {
          id: "hs-1",
          actor: "maya",
          action: "created a task",
          subject: "HS-116",
          module: "tasks",
          time: "10:32 PM",
        },
        {
          id: "hs-2",
          actor: "maya",
          action: "created",
          subject: "System Architecture",
          module: "canvas",
          time: "9:44 PM",
        },
        {
          id: "hs-3",
          actor: "rae",
          action: "merged",
          subject: "PR #428",
          detail: "Batch chart renders in one frame",
          time: "7:03 PM",
        },
        {
          id: "hs-4",
          actor: "nora",
          action: "marked done",
          subject: "HS-110",
          module: "tasks",
          time: "6:42 PM",
        },
        {
          id: "hs-5",
          actor: "eli",
          action: "recorded a decision",
          subject: "Use PostgreSQL",
          module: "documents",
          time: "7h ago",
        },
      ],
      conversations: [
        {
          channel: "frontend",
          author: "Maya",
          message: "Pushed the telemetry chart updates for review.",
          time: "10:24 PM",
          unread: 3,
        },
        {
          channel: "backend",
          author: "Eli",
          message: "API freeze moved to 18:00.",
          time: "9:45 PM",
        },
        {
          channel: "general",
          author: "Nora",
          message: "Hackathon demo flow is finalized.",
          time: "8:31 AM",
          unread: 1,
        },
      ],
      canvas: {
        title: "System Architecture",
        updated: "edited 2h ago",
        nodes: ["Client", "Gateway", "Telemetry", "Alerts", "DB"],
      },
      documents: [
        {
          title: "API Documentation.md",
          detail: "Endpoints, auth",
          updated: "2h",
        },
        {
          title: "Project Requirements.md",
          detail: "Scope, deliverables",
          updated: "5h",
        },
        {
          title: "Database Design.md",
          detail: "ERD, relationships",
          updated: "7h",
        },
      ],
      resources: [
        {
          title: "Mission control repository",
          kind: "repository",
          detail: "Source code and issue tracker",
        },
        {
          title: "Telemetry replay bundle",
          kind: "archive",
          detail: "Synthetic downlink for demo rehearsals",
        },
      ],
    },
  ],
  [
    "fieldnotes",
    {
      date,
      target: { date: "2026-12-21", label: "the campus pilot" },
      totals: { completed: 11, planned: 20, completedThisWeek: 7, merged: 5 },
      pulse: {
        shipped:
          "Offline drafts restore with their original observation times.",
        inFlight: "Trail map downloads and the species picker are in review.",
        blocker: "The campus pilot needs a checked route and rain plan.",
        next: "Walk the pond route and verify sync with airplane mode enabled.",
      },
      tasks: [
        {
          id: "FN-012",
          title: "Import campus species checklist",
          status: "done",
        },
        {
          id: "FN-018",
          title: "Cache trail map tiles",
          status: "in progress",
          due: "2026-12-16",
        },
        {
          id: "FN-022",
          title: "Verify draft recovery offline",
          status: "to do",
          due: "2026-12-17",
        },
        {
          id: "FN-024",
          title: "Print campus pilot field guide",
          status: "to do",
          due: "2026-12-19",
        },
      ],
      members: [
        maya,
        { id: "isha", name: "Isha Das", tone: "lemon" },
        { id: "sam", name: "Sam Ortiz", tone: "tomato" },
      ],
      activity: [
        {
          id: "fn-1",
          actor: "isha",
          action: "updated",
          subject: "Campus Pilot Checklist",
          module: "documents",
          time: "8:12 PM",
        },
        {
          id: "fn-2",
          actor: "sam",
          action: "marked done",
          subject: "FN-012",
          module: "tasks",
          time: "6:42 PM",
        },
        {
          id: "fn-3",
          actor: "maya",
          action: "revised a canvas",
          subject: "Observation Sync",
          module: "canvas",
          time: "4h ago",
        },
      ],
      conversations: [
        {
          channel: "fieldwork",
          author: "Isha",
          message: "Let’s start the pilot walk at the east gate.",
          time: "8:06 PM",
          unread: 2,
        },
        {
          channel: "engineering",
          author: "Sam",
          message: "The new seed list includes winter visitors.",
          time: "6:35 PM",
        },
        {
          channel: "general",
          author: "Maya",
          message: "Pilot check-in moved to Monday morning.",
          time: "11:02 AM",
        },
      ],
      canvas: {
        title: "Observation Sync",
        updated: "edited 4h ago",
        nodes: ["Phone", "Queue", "Records", "Photos", "Store"],
      },
      documents: [
        {
          title: "Campus Pilot Checklist.md",
          detail: "Route, roles, equipment",
          updated: "2h",
        },
        {
          title: "Sync Behavior.md",
          detail: "Retries, offline drafts",
          updated: "4h",
        },
        {
          title: "Field Data Guide.md",
          detail: "Species, observation fields",
          updated: "1d",
        },
      ],
      resources: [
        {
          title: "Campus survey map",
          kind: "map",
          detail: "Marked route and observation stops",
        },
        {
          title: "Winter species checklist",
          kind: "reference",
          detail: "Reference list for the campus pilot",
        },
      ],
    },
  ],
]);

export const loadFixtureOverview: (
  project: string,
  request: Request,
) => OverviewFixture | null = (slug) => fixtures.get(slug) ?? null;
