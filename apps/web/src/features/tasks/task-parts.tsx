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

export function TaskLabels({ labels }: { labels: readonly string[] }) {
  return (
    <span className="task-labels">
      {labels.map((label) => {
        const tone = {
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
        return (
          <Badge
            key={label}
            tone={
              Object.hasOwn(tone, label)
                ? tone[label as keyof typeof tone]
                : "neutral"
            }
          >
            {label}
          </Badge>
        );
      })}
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

export function TaskPriority({ priority }: { priority: Task["priority"] }) {
  return (
    <span className="task-priority" data-priority={priority}>
      <span aria-hidden="true">
        {{ low: "⌄", medium: "=", high: "⌃", urgent: "⇈" }[priority]}
      </span>
      {priority}
    </span>
  );
}
