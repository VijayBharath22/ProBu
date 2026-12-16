import { loadFixtureOverview } from "../overview/overview-fixtures";
import {
  blankTask,
  type Task,
  type TaskProject,
  type TaskResource,
  type TaskSource,
  type TaskStatus,
} from "./task-model";

const hackResources: TaskResource[] = [
  {
    id: "pr-428",
    title: "PR #427",
    summary: "Merged · OAuth callback and sessions",
    kind: "pull request",
  },
  {
    id: "api-doc",
    title: "API Documentation.md",
    summary: "Document · Authentication",
    kind: "document",
    module: "documents",
  },
  {
    id: "auth-flow",
    title: "Auth flow",
    summary: "Canvas · Sign-in and session flow",
    kind: "canvas",
    module: "canvas",
  },
  {
    id: "rotation",
    title: "Rotate refresh tokens",
    summary: "Decision · Proposed",
    kind: "decision",
  },
  {
    id: "backend-context",
    title: "#backend · Dec 12",
    summary:
      "Eli: We need sign-in done before the Thursday freeze. GitHub and Google are enough for the demo.",
    kind: "message",
    module: "chat",
  },
];

const fieldResources: TaskResource[] = [
  {
    id: "survey-map",
    title: "Campus survey map",
    summary: "Route and marked observation stops",
    kind: "resource",
    module: "resources",
  },
  {
    id: "sync-notes",
    title: "Sync Behavior.md",
    summary: "Document · Retries and offline drafts",
    kind: "document",
    module: "documents",
  },
];

export const loadFixtureTasks: TaskSource = async (slug, request) => {
  const overview = await loadFixtureOverview(slug, request);
  if (!overview) return null;
  const hack = slug === "hackstellar";
  const prefix = hack ? "HS" : "FN";
  const viewer = "maya";
  const fromOverview = (id: string) =>
    overview.tasks.find((task) => task.id === id)!;
  function sample(
    id: number,
    title: string,
    status: TaskStatus,
    fields: Partial<Task> = {},
  ): Task {
    return {
      ...blankTask(status),
      title,
      id: prefix + "-" + String(id).padStart(3, "0"),
      reporter: viewer,
      created: "2026-12-12",
      subtasks: [],
      comments: [],
      activity: [],
      resources: [],
      ...fields,
    };
  }
  function existing(id: string, fields: Partial<Task>): Task {
    const task = fromOverview(id);
    return sample(Number(id.split("-")[1]), task.title, task.status, {
      due: task.due ?? "",
      ...fields,
    });
  }

  const tasks: Task[] = hack
    ? [
        sample(121, "Rate-limit the public API", "backlog", {
          labels: ["backend"],
          due: "2026-12-20",
        }),
        sample(118, "Export telemetry as CSV", "backlog", {
          labels: ["feature"],
          priority: "low",
        }),
        sample(120, "Record fallback demo video", "backlog", {
          labels: ["demo"],
          priority: "low",
          assignee: "eli",
          due: "2026-12-18",
        }),
        existing("HS-112", {
          labels: ["backend", "telemetry"],
          priority: "high",
          assignee: "eli",
          description:
            "Parse timestamped telemetry frames from the replay stream and surface malformed packets in the connection log.",
          comments: [
            {
              id: "hs112-c1",
              actor: "eli",
              text: "Replay frames are ready to test against.",
              date: "2026-12-16",
            },
            {
              id: "hs112-c2",
              actor: "maya",
              text: "Please include a test for partial frames split across packets.",
              date: "2026-12-16",
            },
          ],
        }),
        existing("HS-116", {
          labels: ["backend", "security"],
          priority: "urgent",
          assignee: "maya",
          blocked: true,
          blocker:
            "Waiting for the lab database role list before the API freeze.",
          description:
            "Document the telemetry ingestion and dashboard read roles before the API freeze.",
        }),
        existing("HS-119", {
          labels: ["auth"],
          assignee: "maya",
          resources: ["rotation"],
        }),
        existing("HS-106", {
          labels: ["auth", "backend"],
          priority: "high",
          assignee: "maya",
          reporter: "eli",
          description:
            "Add GitHub and Google sign-in with the OAuth 2.0 code flow. Issue a short-lived access token and a rotating refresh token, then redirect users back to the project they were invited to.",
          updated: "2026-12-16T18:00:00Z",
          context: "backend-context",
          resources: ["pr-428", "api-doc", "auth-flow", "rotation"],
          subtasks: [
            "Register OAuth apps",
            "Callback route",
            "Token exchange",
            "Session cookie handling",
            "Error state when consent is denied",
          ].map((title, index) => ({
            id: String(index + 1),
            title,
            done: index < 3,
            assignee: index === 3 ? "rae" : undefined,
          })),
          comments: [
            {
              id: "hs106-c1",
              actor: "rae",
              text: "PR #427 covers the callback and token exchange. Session handling is next.",
              date: "2026-12-15T10:03:00Z",
            },
            {
              id: "hs106-c2",
              actor: "maya",
              text: "I’ll check the consent-denied screen with a fresh test account.",
              date: "2026-12-16T11:20:00Z",
            },
          ],
          activity: [
            {
              id: "hs106-a1",
              actor: "rae",
              text: "merged PR #427",
              date: "2026-12-15",
            },
          ],
        }),
        sample(114, "Anomaly alert panel states", "in progress", {
          labels: ["frontend"],
          assignee: "nora",
          due: "2026-12-17",
          subtasks: [
            "Loading",
            "Empty",
            "Warning",
            "Retry",
            "Disconnected",
          ].map((title, index) => ({
            id: String(index),
            title,
            done: index < 3,
          })),
        }),
        sample(117, "Document replay payloads", "in progress", {
          labels: ["backend"],
          assignee: "eli",
          due: "2026-12-18",
          resources: ["api-doc"],
        }),
        sample(113, "Chart tooltip accessibility", "in review", {
          labels: ["frontend", "a11y"],
          assignee: "nora",
          due: "2026-12-17",
        }),
        sample(115, "Demo script v2", "in review", {
          labels: ["demo"],
          priority: "high",
          assignee: "rae",
          due: "2026-12-17",
        }),
        sample(110, "Alert panel loading state", "done", {
          labels: ["frontend"],
          assignee: "nora",
          due: "2026-12-16",
        }),
        sample(104, "CI pipeline for PRs", "done", {
          labels: ["infra"],
          assignee: "rae",
          due: "2026-12-14",
        }),
        existing("HS-101", {
          labels: ["infra"],
          assignee: "maya",
          due: "2026-12-14",
        }),
      ]
    : [
        sample(25, "Review accessible trail alternatives", "backlog", {
          labels: ["fieldwork"],
          due: "2026-12-20",
          resources: ["survey-map"],
        }),
        existing("FN-022", {
          labels: ["offline"],
          priority: "high",
          assignee: "maya",
          resources: ["sync-notes"],
        }),
        existing("FN-024", {
          labels: ["fieldwork"],
          assignee: "isha",
          blocked: true,
          blocker: "The final pilot route needs a wet-weather check.",
          resources: ["survey-map"],
        }),
        existing("FN-018", {
          labels: ["maps", "offline"],
          assignee: "sam",
          resources: ["survey-map"],
          description:
            "Keep the campus pilot area available while the device is offline. Verify the pond loop and both entrances.",
        }),
        sample(26, "Check keyboard access in species picker", "in review", {
          labels: ["a11y"],
          assignee: "isha",
          due: "2026-12-18",
        }),
        existing("FN-012", { labels: ["data"], assignee: "sam" }),
      ];
  return {
    tasks,
    members: overview.members,
    date: overview.date,
    prefix,
    viewer,
    resources: hack ? hackResources : fieldResources,
  } satisfies TaskProject;
};
