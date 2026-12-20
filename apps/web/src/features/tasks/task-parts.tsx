import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Icon, type IconName } from "@/components/ui/icon";
import {
  isOverdue,
  taskDate,
  type Task,
  type TaskProject,
  type TaskStatus,
} from "./task-model";

export const statusLabels: Record<TaskStatus, string> = {
  backlog: "Backlog",
  "to do": "To do",
  "in progress": "In progress",
  "in review": "In review",
  done: "Done",
};
export const statusIcons: Record<TaskStatus, IconName> = {
  backlog: "archive",
  "to do": "circle",
  "in progress": "clock",
  "in review": "message-square",
  done: "circle-check",
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <Badge
      tone={
        status === "in progress"
          ? "yellow"
          : status === "done"
            ? "mint"
            : status === "in review"
              ? "blue"
              : "neutral"
      }
    >
      <Icon name={statusIcons[status]} />
      {statusLabels[status]}
    </Badge>
  );
}

const avatarTones = {
  teal: "mint",
  lemon: "yellow",
  tomato: "peach",
  grape: "lilac",
} as const;

export function TaskAvatar({
  data,
  id,
  named = false,
}: {
  data: TaskProject;
  id: string;
  named?: boolean;
}) {
  const member = data.members.find((person) => person.id === id);
  return (
    <span className="task-person">
      <Avatar
        size="sm"
        data-tone={member && avatarTones[member.tone]}
        ring={member ? "ink" : "none"}
        className={member ? undefined : "task-unassigned"}
        title={member?.name ?? "Unassigned"}
        aria-hidden={named || undefined}
      >
        {member ? (
          <AvatarFallback tone={member.tone} name={member.name} />
        ) : (
          <>
            <Icon name="user" size={13} />
            <span className="sr-only">Unassigned</span>
          </>
        )}
      </Avatar>
      {named && (member?.name ?? "Unassigned")}
    </span>
  );
}

const labelHues = {
  backend: "blue",
  telemetry: "lilac",
  security: "peach",
  auth: "yellow",
  frontend: "mint",
  feature: "mint",
  demo: "yellow",
  a11y: "lilac",
  infra: "blue",
  fieldwork: "mint",
  offline: "blue",
} as const;

const fallbackHues = ["mint", "blue", "peach", "yellow"] as const;

/** Known labels keep their hue; others get a stable hue from the label text. */
function labelHue(label: string) {
  const key = label.toLowerCase();
  if (Object.hasOwn(labelHues, key)) {
    return labelHues[key as keyof typeof labelHues];
  }
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return fallbackHues[hash % fallbackHues.length];
}

/** Labels are hand-lettered inline tags: a dot in the label hue plus text. */
export function TaskLabels({ labels }: { labels: readonly string[] }) {
  if (!labels.length) return null;
  return (
    <ul className="task-labels" aria-label="Labels">
      {labels.map((label) => (
        <li key={label} className="task-label" data-hue={labelHue(label)}>
          {label}
        </li>
      ))}
    </ul>
  );
}

/** Quiet purple attribution; purple is reserved for real agent activity. */
export function AgentMark({
  name,
  label = "AI agent",
}: {
  name?: string;
  label?: string;
}) {
  return (
    <span
      className="task-agent-mark"
      title={name ? `${label}: ${name}` : label}
    >
      <Icon name="sparkles" size={12} />
      {name ? <span className="task-agent-name">{name}</span> : null}
      <span className="sr-only">{name ? "" : label}</span>
    </span>
  );
}

export function TaskDue({ task, data }: { task: Task; data: TaskProject }) {
  return task.due ? (
    <time
      className="task-due"
      data-overdue={isOverdue(task, data.date)}
      dateTime={task.due}
    >
      <Icon name="calendar" size={14} />
      <span className="sr-only">Due </span>
      {taskDate(task.due)}
      {isOverdue(task, data.date) && " · overdue"}
    </time>
  ) : null;
}

const priorityBars = { low: 1, medium: 2, high: 3, urgent: 4 } as const;

/** Rising ink strokes: the number of strokes, not only colour, carries rank. */
export function TaskPriority({
  priority,
  showLabel = false,
}: {
  priority: Task["priority"];
  showLabel?: boolean;
}) {
  const count = priorityBars[priority];
  return (
    <span
      className="task-priority"
      data-priority={priority}
      title={`${priority} priority`}
    >
      <svg viewBox="0 0 16 14" width="14" height="12" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <path
            key={index}
            d={`M${2.5 + index * 3.6} 12.2 L${2.6 + index * 3.6} ${9.8 - index * 2.5}`}
            data-on={index < count}
          />
        ))}
      </svg>
      {showLabel ? (
        <span>{priority}</span>
      ) : (
        <span className="sr-only">{priority} priority</span>
      )}
    </span>
  );
}
