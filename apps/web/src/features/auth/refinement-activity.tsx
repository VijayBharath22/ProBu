import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import "./refinement-activity.css";

const events = [
  {
    actor: "Maya Raman",
    tone: "teal",
    action: "created the task",
    time: "09:10",
    detail: "Check that readings come back after reconnecting.",
  },
  {
    actor: "Codex",
    tone: "grape",
    action: "claimed the task",
    time: "09:18",
    agent: true,
  },
  {
    actor: "Rae Kim",
    tone: "lemon",
    action: "added a task comment",
    time: "09:32",
    detail: "Try disconnecting during an active recording.",
  },
  {
    actor: "Codex",
    tone: "grape",
    action: "posted an update in #fieldwork",
    time: "10:04",
    detail: "The last reading is restored on reconnect.",
    agent: true,
  },
  {
    actor: "Maya Raman",
    tone: "teal",
    action: "moved the task to In review",
    time: "10:21",
  },
] as const satisfies readonly {
  actor: string;
  tone: "teal" | "grape" | "lemon";
  action: string;
  time: string;
  detail?: string;
  agent?: boolean;
}[];

const avatarTones = { teal: "mint", grape: "lilac", lemon: "peach" } as const;

export function RefinementActivity() {
  return (
    <div className="auth-example-stack">
      <Paper
        as="section"
        edge={{ bottom: "deckle" }}
        tilt={false}
        rules="none"
        fastener="clip"
        className="auth-example"
        seed="reconnect-activity"
      >
        <header>
          <p className="auth-example-caption">Fictional project activity</p>
          <h3>Test the reconnect flow</h3>
        </header>
        <ol>
          {events.map((event) => {
            const agent = "agent" in event;
            return (
              <li key={event.time}>
                <Avatar
                  size="sm"
                  data-tone={avatarTones[event.tone]}
                  aria-hidden="true"
                >
                  <AvatarFallback tone={event.tone} name={event.actor}>
                    {agent ? <Icon name="sparkles" size={16} /> : undefined}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p>
                    <strong>{event.actor}</strong>
                    {agent && (
                      <span className="auth-example-agent">Agent</span>
                    )}{" "}
                    {event.action}
                  </p>
                  {"detail" in event && <p>{event.detail}</p>}
                </div>
                <time dateTime={event.time} className="auth-example-caption">
                  {event.time}
                </time>
              </li>
            );
          })}
        </ol>
      </Paper>
    </div>
  );
}
