import replayImage from "./fixtures/telemetry-replay.png";
import { loadFixtureOverview } from "../overview/overview-fixtures";
import { type ChatSource, type Channel, type Message } from "./chat-model";

function post(
  id: string,
  author: string,
  time: string,
  body: string,
  extra: Partial<Message> = {},
): Message {
  return { id, author, date: "2026-12-16T" + time + ":00", body, ...extra };
}
const roomInfo: Record<
  string,
  [description: string, creator: string, day: string]
> = {
  general: [
    "Team updates and questions for everyone on the project.",
    "maya",
    "02",
  ],
  frontend: [
    "UI reviews, telemetry replay and dashboard performance.",
    "eli",
    "03",
  ],
  backend: ["API design, sign-in and demo freeze coordination.", "eli", "03"],
  design: ["Looseleaf components and accessibility reviews.", "nora", "04"],
  announcements: ["Demo dates and submission deadlines.", "rae", "04"],
  "demo-team": [
    "Human coordination for the live demo and rehearsal.",
    "eli",
    "06",
  ],
  "core-developers": [
    "Private team coordination for review coverage.",
    "rae",
    "08",
  ],
  fieldwork: [
    "Survey routes, field notes and offline walk logistics.",
    "sam",
    "06",
  ],
  engineering: ["Offline drafts and sync reliability.", "maya", "07"],
  "pilot-team": ["Human coordination for the campus pilot.", "isha", "08"],
};
function room(
  id: string,
  messages: Message[],
  unread = 0,
  human = false,
): Channel {
  const [description, createdBy, day] = roomInfo[id]!;
  return {
    id,
    name: id,
    messages,
    unread,
    description,
    createdBy,
    createdAt: "2026-12-" + day + "T12:00:00",
    pinned:
      id === "frontend"
        ? ["charts"]
        : id === "announcements"
          ? ["deadline"]
          : undefined,
    kind: human ? "human" : "shared",
  };
}
const hack = [
  room(
    "general",
    [
      post("demo", "nora", "08:31", "Hackathon demo flow is finalized."),
      post(
        "slot",
        "eli",
        "08:42",
        "We have **three minutes**. Can we open with the live chart?",
      ),
    ],
    1,
  ),
  room("frontend", [
    ...[
      post(
        "baseline",
        "maya",
        "08:04",
        "Can someone check the frame drops on the telemetry replay?",
      ),
      post(
        "capture",
        "rae",
        "08:12",
        "I can reproduce it when the window reaches 500 samples.",
      ),
      post(
        "profile",
        "nora",
        "08:15",
        "The axes are being redrawn for every packet.",
      ),
      post(
        "batch",
        "eli",
        "08:19",
        "What if we batch those updates once per animation frame?",
      ),
      post(
        "sample",
        "orbit",
        "08:26",
        "Try coalescing the samples before rendering.\n\n```ts\nrequestAnimationFrame(() => renderChart(samples.slice(-500)))\n```",
      ),
      post("test", "rae", "08:45", "Testing on the lab laptop now.", {
        files: [
          {
            id: "replay-logs",
            kind: "archive",
            name: "replay-logs.zip",
            size: "188 KB",
          },
          {
            id: "frame-samples",
            kind: "file",
            name: "frame-samples.csv",
            size: "9 KB",
          },
        ],
      }),
    ].map((m) => ({ ...m, date: m.date.replace("12-16", "12-15") })),
    post(
      "charts",
      "eli",
      "09:12",
      "Updated the telemetry charts with real-time data. Frame drops are fixed at 60fps.",
      {
        reactions: { maya: "👍", nora: "👍", rae: "🎉" },
        artifacts: [
          {
            id: "pr-428",
            kind: "pr",
            repository: "hackstellar/telemetry",
            title: "Batch telemetry chart updates",
            reference: "#428",
            author: "Eli",
            status: "Merged",
            changes: [84, 31],
            description:
              "Coalesces incoming samples per frame and keeps the chart at 60 fps during replay.",
          },
        ],
        files: [
          {
            id: "replay-screenshot",
            kind: "image",
            name: "telemetry-replay.png",
            size: "Local image",
            image: replayImage,
            alt: "Frame rate before and after batching telemetry updates",
          },
        ],
      },
    ),
    post(
      "panel",
      "nora",
      "09:37",
      "Pushed the anomaly alert component. Could someone review before merging?",
      {
        artifacts: [
          {
            id: "issue-152",
            kind: "issue",
            repository: "hackstellar/telemetry",
            title: "Announce alert state changes on reconnect",
            reference: "#152",
            author: "Nora",
            status: "Open",
            description:
              "Track accessibility follow-up from the alert panel review.",
          },
        ],
        files: [
          {
            id: "alert-source",
            kind: "source",
            name: "alert-panel.tsx",
            size: "4.2 KB",
          },
        ],
      },
    ),
    post(
      "merge",
      "rae",
      "10:01",
      "On it. Merging #428 first, then I’ll look at the alert panel.",
    ),
    post(
      "merged",
      "rae",
      "10:15",
      "Merged. Playback is smooth on the lab laptop.",
      { root: "merge" },
    ),
    post(
      "review",
      "nora",
      "10:20",
      "Thanks! Try the slow connection preset too.",
      { root: "merge" },
    ),
    post(
      "loading",
      "maya",
      "10:24",
      "Looks good. Let’s add a loading state for the alert panel.",
      {
        artifacts: [
          {
            id: "task-112",
            kind: "task",
            title: "Build WebSocket stream parser",
            subtitle: "HS-112 · HackStellar",
            href: "/dev/workspace/projects/hackstellar/tasks/HS-112",
          },
          {
            id: "doc-replay",
            kind: "document",
            title: "Telemetry replay checklist",
            subtitle: "HackStellar · Runbook",
            description:
              "Benchmarks for the demo laptop and the slow connection preset.",
          },
          {
            id: "frame-guide",
            kind: "link",
            title: "requestAnimationFrame reference",
            subtitle: "developer.mozilla.org",
            href: "https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame",
          },
        ],
      },
    ),
    post(
      "ready",
      "nora",
      "10:42",
      "Done! Added the loading state. Ready for another look.",
      {
        replyToMessageId: "loading",
        artifacts: [
          {
            id: "commit-loading",
            kind: "commit",
            repository: "hackstellar/telemetry",
            title: "Render alert skeleton during replay initialization",
            reference: "b71f29c",
            author: "Nora",
          },
        ],
      },
    ),
  ]),
  room(
    "backend",
    [
      post(
        "backend-context",
        "eli",
        "10:00",
        "We need sign-in done before the Thursday freeze. GitHub and Google are enough for the demo.",
        { date: "2026-12-12T10:00:00" },
      ),
      post("freeze", "eli", "21:45", "API freeze moved to 18:00."),
      post(
        "policies",
        "orbit",
        "21:46",
        "**Before freeze**\n\n- [ ] HS-116 — DB access policies\n- [ ] HS-119 — JWT rotation",
      ),
    ],
    1,
  ),
  room("design", [
    post(
      "palette",
      "nora",
      "11:12",
      "Can we keep amber for warnings and red for critical alerts?",
    ),
  ]),
  room("announcements", [
    post(
      "deadline",
      "rae",
      "12:00",
      "Final submission is **December 18**. Please push demo fixes today.",
    ),
  ]),
  room(
    "demo-team",
    [
      post(
        "rehearse",
        "eli",
        "14:10",
        "Meet in the lab for a dry run at five?",
        {
          files: [
            {
              id: "rehearsal",
              kind: "document",
              name: "rehearsal-notes.docx",
              size: "18 KB",
            },
          ],
          reactions: { maya: "👍" },
        },
      ),
    ],
    0,
    true,
  ),
  room(
    "core-developers",
    [
      post(
        "handoff",
        "rae",
        "16:05",
        "I’ll cover the late review slot tonight.",
      ),
    ],
    0,
    true,
  ),
];
const field = [
  room("general", [
    post("pilot", "maya", "11:02", "Pilot check-in moved to Monday morning."),
  ]),
  room(
    "fieldwork",
    [
      post("map", "sam", "17:10", "The map is ready for the offline walk.", {
        files: [
          {
            id: "survey-map",
            kind: "pdf",
            name: "campus-survey-map.pdf",
            size: "612 KB",
          },
          {
            id: "field-checklist",
            kind: "document",
            name: "offline-walk-checklist.docx",
            size: "26 KB",
          },
        ],
      }),
      post(
        "gate",
        "isha",
        "20:06",
        "Let’s start the pilot walk at the east gate.",
      ),
    ],
    2,
  ),
  room("engineering", [
    post("seed", "sam", "18:35", "The new seed list includes winter visitors."),
    post(
      "recover",
      "orbit",
      "18:45",
      "Draft recovery checklist:\n\n- [x] Save offline\n- [ ] Reopen after restart\n- [ ] Check for duplicate sightings",
    ),
  ]),
  room(
    "pilot-team",
    [
      post(
        "guides",
        "isha",
        "18:50",
        "I’ll bring printed field guides for the volunteers.",
      ),
    ],
    0,
    true,
  ),
];
const greetings: Record<string, string> = {
  rae: "Can you review the merged chart on your machine?",
  eli: "I’ve reserved the lab for our demo.",
  nora: "Could you check the alert panel on mobile?",
  sam: "Did your draft survive the restart?",
  isha: "Can you bring the spare binoculars?",
};
export const loadFixtureChat: ChatSource = async (slug, request) => {
  const data = await loadFixtureOverview(slug, request);
  if (!data) return null;
  const members = data.members.filter((p) => p.id !== "maya");
  const dms = members.map(({ id, name }): Channel => ({
    id: "dm-" + id,
    name,
    kind: "dm",
    participants: ["maya", id],
    messages: [
      post(
        "hello-" + id,
        id,
        "13:21",
        greetings[id]!,
        id === "rae"
          ? {
              files: [
                {
                  id: "review-notes",
                  kind: "document",
                  name: "private-review-notes.docx",
                  size: "11 KB",
                },
              ],
            }
          : undefined,
      ),
    ],
    unread: 0,
  }));
  const stellar = slug === "hackstellar";
  return {
    viewer: "maya",
    people: [
      ...data.members,
      { id: "orbit", name: "Orbit", tone: "grape", agent: true },
    ],
    start: stellar ? "frontend" : "fieldwork",
    channels: [
      ...(stellar ? hack : field),
      ...dms,
      {
        id: "other-dm",
        name: "Private planning",
        kind: "dm",
        participants: [members[0]!.id, members[1]!.id],
        unread: 1,
        messages: [
          post("private", members[0]!.id, "15:00", "Spare notebook collected."),
        ],
      },
    ],
  };
};
