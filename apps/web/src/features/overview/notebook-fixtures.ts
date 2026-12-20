import type { OverviewData, OverviewSource } from "./overview-model";

const field: OverviewData = {
  date: "2026-12-20",
  hour: 19,
  totals: { completed: 3, planned: 13 },
  statusCounts: {
    backlog: 4,
    "to do": 3,
    "in progress": 2,
    "in review": 1,
    done: 3,
  },
  tasks: [
    {
      id: "FN-018",
      key: "T-104",
      title: "Keep observations offline",
      due: "2026-12-21",
      status: "in review",
    },
    {
      id: "FN-024",
      key: "T-118",
      title: "Release 0.1 field build",
      due: "2026-12-23",
      status: "in progress",
      blocked: true,
    },
    {
      id: "FN-012",
      key: "T-122",
      title: "Write first survey guide",
      due: "2026-12-24",
      status: "to do",
    },
  ],
  chats: [
    {
      id: "general",
      title: "general",
      excerpt: "Rae: Mobile capture is ready for review",
      time: "12m",
      unread: 2,
    },
    {
      id: "development",
      title: "development",
      excerpt: "Codex: Field sync checks passed",
      time: "35m",
    },
    {
      id: "research",
      title: "research",
      excerpt: "Rae: Can you check the schema?",
      time: "1h",
    },
  ],
  agents: [
    {
      id: "codex",
      name: "Codex",
      note: "Claimed · Field sync",
      time: "5m ago",
    },
    {
      id: "claude",
      name: "Claude Code",
      note: "Updated survey guide",
      time: "12m ago",
    },
  ],
  activity: [
    {
      id: "a1",
      actor: "Maya",
      action: "moved",
      subject: "TASK-6",
      detail: "Keep observations offline",
      time: "5m",
    },
    {
      id: "a2",
      actor: "Rae",
      action: "edited",
      subject: "Mobile map",
      time: "28m",
    },
    {
      id: "a3",
      actor: "Claude Code",
      agent: true,
      action: "updated",
      subject: "Survey guide",
      time: "1h",
    },
  ],
  documents: [
    { id: "survey", title: "Survey guide", updated: "28m ago" },
    { id: "contract", title: "API contract", updated: "1h ago" },
  ],
  canvases: [
    {
      id: "observation",
      title: "Observation schema",
      updated: "1h ago",
      scene: {
        nodes: [
          { id: "capture", label: "Capture", x: 5, y: 54, w: 150, h: 58 },
          { id: "sync", label: "Sync", x: 188, y: 9, w: 133, h: 55 },
          { id: "review", label: "Review", x: 188, y: 106, w: 133, h: 55 },
        ],
        edges: [
          { from: "capture", to: "sync" },
          { from: "capture", to: "review" },
        ],
        truncated: false,
      },
    },
    {
      id: "mobile",
      title: "Mobile capture flow",
      updated: "2h ago",
      scene: {
        nodes: [
          { id: "input", label: "Input", x: 4, y: 28, w: 80, h: 49 },
          { id: "screen", label: "Capture", x: 112, y: 9, w: 106, h: 112 },
          { id: "record", label: "Record", x: 245, y: 28, w: 83, h: 49 },
        ],
        edges: [
          { from: "input", to: "screen" },
          { from: "screen", to: "record" },
        ],
        truncated: false,
      },
    },
  ],
};

const hackstellar: OverviewData = {
  ...field,
  totals: { completed: 3, planned: 14 },
  statusCounts: {
    backlog: 3,
    "to do": 3,
    "in progress": 3,
    "in review": 2,
    done: 3,
  },
  tasks: [
    {
      id: "HS-106",
      key: "HS-106",
      title: "Implement OAuth sign-in",
      status: "in progress",
    },
    {
      id: "HS-116",
      key: "HS-116",
      title: "Configure DB access policies",
      status: "to do",
      blocked: true,
    },
    {
      id: "HS-121",
      key: "HS-121",
      title: "Rate-limit the public API",
      status: "backlog",
    },
  ],
  chats: [],
  agents: [],
  activity: [],
  documents: [],
  canvases: [],
};

export const loadFixtureOverview: OverviewSource = (project) =>
  project === "fieldnotes"
    ? field
    : project === "hackstellar"
      ? hackstellar
      : null;
