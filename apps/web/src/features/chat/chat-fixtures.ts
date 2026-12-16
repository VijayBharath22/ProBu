import { loadFixtureOverview } from "../overview/overview-fixtures";
import {
  visibleChat,
  type ChatSource,
  type Channel,
  type Message,
} from "./chat-model";

function post(
  id: string,
  author: string,
  time: string,
  body: string,
  extra: Partial<Message> = {},
): Message {
  return { id, author, date: "2026-12-16T" + time + ":00", body, ...extra };
}
function room(
  id: string,
  messages: Message[],
  unread = 0,
  human = false,
): Channel {
  return { id, name: id, messages, unread, kind: human ? "human" : "shared" };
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
      post("test", "rae", "08:45", "Testing on the lab laptop now."),
    ].map((m) => ({ ...m, date: m.date.replace("12-16", "12-15") })),
    post(
      "charts",
      "eli",
      "09:12",
      "Updated the telemetry charts with real-time data. Frame drops are fixed at 60fps.",
      { attachment: "PR #428  ·  Telemetry chart optimization" },
    ),
    post(
      "panel",
      "nora",
      "09:37",
      "Pushed the anomaly alert component. Could someone review before merging?",
      { attachment: "alert-panel.tsx  ·  4.2 KB" },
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
    ),
    post(
      "ready",
      "nora",
      "10:42",
      "Done! Added the loading state. Ready for another look.",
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
        attachment: "Campus survey map · PDF",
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
    messages: [post("hello-" + id, id, "13:21", greetings[id]!)],
    unread: 0,
  }));
  const stellar = slug === "hackstellar";
  return visibleChat({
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
  });
};
