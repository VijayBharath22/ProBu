import { Link } from "react-router";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { StickyNote } from "@/components/ui/sticky-note";
import { Tape } from "@/components/ui/tape";
import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import { taskPath } from "../tasks/task-model";
import type { OverviewData, OverviewMember } from "./overview-model";

export function formatDate(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en", { ...options, timeZone: "UTC" }).format(
    new Date(date),
  );
}

const memberSwatches = {
  teal: "mint",
  lemon: "yellow",
  tomato: "peach",
  grape: "lilac",
} as const;

export function MemberAvatar({
  member,
  size = "sm",
}: {
  member: OverviewMember;
  size?: "sm" | "default";
}) {
  return (
    <Avatar
      size={size}
      data-tone={memberSwatches[member.tone]}
      aria-hidden="true"
    >
      <AvatarFallback tone={member.tone} name={member.name} />
    </Avatar>
  );
}

export function TaskSheet({
  data,
  project,
}: {
  data: OverviewData;
  project: WorkspaceProject;
}) {
  const tasksPath = projectPath(project, "tasks");

  return (
    <Paper
      as="section"
      aria-labelledby="overview-tasks"
      className="overview-panel overview-task-sheet"
      tape="top"
      tilt={false}
    >
      <header>
        <p className="overview-meta">
          My tasks · {formatDate(data.date, { weekday: "long" })}
        </p>
        <h2 id="overview-tasks">
          <span className="overview-underlined">What’s on the list</span>
        </h2>
      </header>
      {data.tasks.length ? (
        <ul>
          {data.tasks.map((task) => {
            const overdue =
              task.due && task.due < data.date && task.status !== "done";
            return (
              <li key={task.id} data-done={task.status === "done"}>
                <Icon
                  name={task.status === "done" ? "square-check" : "square"}
                  size={17}
                />
                <Link
                  className="overview-task-title overview-activity-link"
                  to={taskPath(project, task.id)}
                >
                  {task.title}
                </Link>
                {task.status === "done" ? (
                  <>
                    <span className="sr-only">Done</span>
                    <span className="overview-meta">{task.id}</span>
                  </>
                ) : (
                  <span className="overview-task-details">
                    <Badge
                      tone={
                        task.status === "in progress" ? "yellow" : "neutral"
                      }
                    >
                      {task.status}
                    </Badge>
                    {task.due && (
                      <time className="overview-meta" dateTime={task.due}>
                        <span className="sr-only">Due </span>
                        {formatDate(task.due, {
                          month: "short",
                          day: "numeric",
                        })}
                      </time>
                    )}
                    {overdue && <Badge tone="peach">overdue</Badge>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="overview-empty">No tasks on your list.</p>
      )}
      <footer>
        <Link className="overview-link" to={tasksPath}>
          View all tasks <Icon name="arrow-right" size={12} />
        </Link>
      </footer>
    </Paper>
  );
}

export function ProjectCalendar({ data }: { data: OverviewData }) {
  const first = new Date(`${data.date.slice(0, 7)}-01`);
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const weeks = Array.from(
    { length: Math.ceil((offset + last) / 7) },
    (_, week) =>
      Array.from({ length: 7 }, (_, day) => {
        const date = new Date(
          Date.UTC(
            first.getUTCFullYear(),
            first.getUTCMonth(),
            week * 7 + day - offset + 1,
          ),
        );
        return { day: date.getUTCDate(), iso: date.toISOString().slice(0, 10) };
      }),
  );
  const month = formatDate(data.date, { month: "long" });

  return (
    <Paper
      as="section"
      aria-labelledby="overview-calendar"
      className="overview-panel overview-calendar"
      tilt={0.3}
    >
      <Tape
        className="overview-tape"
        data-color="tomato"
        length={64}
        height={19}
        angle={-2}
      />
      <header className="overview-heading">
        <h2 id="overview-calendar">{month}</h2>
        <span className="overview-meta">{first.getUTCFullYear()}</span>
      </header>
      <table aria-label={`${month} ${first.getUTCFullYear()} project calendar`}>
        <thead>
          <tr>
            {[
              "Monday",
              "Tuesday",
              "Wednesday",
              "Thursday",
              "Friday",
              "Saturday",
              "Sunday",
            ].map((day) => (
              <th key={day} scope="col" aria-label={day}>
                {day.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={index}>
              {week.map(({ day, iso }) => (
                <td
                  key={iso}
                  data-outside={iso.slice(0, 7) !== data.date.slice(0, 7)}
                >
                  <time
                    dateTime={iso}
                    aria-current={iso === data.date ? "date" : undefined}
                    data-milestone={iso === data.target.date}
                  >
                    {day}
                    {iso === data.target.date && (
                      <span className="sr-only"> · {data.target.label}</span>
                    )}
                  </time>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Paper>
  );
}

export function CanvasPreview({
  canvas,
  project,
}: {
  canvas: OverviewData["canvas"];
  project: WorkspaceProject;
}) {
  const [source, gateway, upper, lower, store] = canvas.nodes;

  return (
    <Paper
      as="section"
      aria-labelledby="overview-canvas"
      stock="graph"
      className="overview-panel overview-canvas"
      tilt={0.3}
    >
      <Tape
        className="overview-tape"
        data-color="sky"
        length={64}
        height={19}
      />
      <header className="overview-heading">
        <h2 id="overview-canvas">Canvas · {canvas.title}</h2>
        <Link className="overview-link" to={projectPath(project, "canvas")}>
          Open<span className="sr-only"> Canvas</span>
        </Link>
      </header>
      <figure className="overview-diagram">
        <figcaption className="sr-only">
          {source} connects to {gateway}, which routes to {upper} and {lower}.
          Both connect to {store}.
        </figcaption>
        <span className="overview-diagram-caption">{canvas.updated}</span>
        <div className="overview-diagram-plot" aria-hidden="true">
          <span className="overview-diagram-line overview-diagram-entry" />
          <span className="overview-diagram-line overview-diagram-branch" />
          <span className="overview-diagram-line overview-diagram-loop" />
          <span className="overview-diagram-source">{source}</span>
          <span className="overview-diagram-gateway">{gateway}</span>
          <span className="overview-diagram-upper">{upper}</span>
          <span className="overview-diagram-lower">{lower}</span>
          <span className="overview-diagram-store">{store}</span>
        </div>
      </figure>
    </Paper>
  );
}

const actions = [
  {
    title: "New task",
    detail: "Plan, assign and track",
    icon: "circle-check",
    color: "yellow",
    angle: -1,
    tape: undefined,
  },
  {
    title: "New doc",
    detail: "Notes, specs, wikis",
    icon: "file-text",
    color: "green",
    angle: 1,
    tape: "sky",
  },
  {
    title: "New canvas",
    detail: "Sketch the system",
    icon: "git-branch",
    color: "pink",
    angle: -1,
    tape: "tomato",
  },
  {
    title: "Add secret",
    detail: "Keys and credentials",
    icon: "key-round",
    color: "orange",
    angle: 1,
    tape: undefined,
  },
  {
    title: "Upload",
    detail: "Add project files",
    icon: "upload",
    color: "blue",
    angle: -1,
    tape: "sky",
  },
] as const;

export function QuickActions() {
  return (
    <section className="overview-actions" aria-labelledby="overview-actions">
      <header className="overview-heading">
        <h2 id="overview-actions">Start something new</h2>
        <p id="overview-actions-status" className="overview-meta">
          Unavailable in preview
        </p>
      </header>
      <ul>
        {actions.map(({ title, detail, icon, color, angle, tape }) => (
          <StickyNote
            as="li"
            className="overview-action-note"
            key={title}
            color={color}
            edge="cut"
            tilt={angle}
          >
            <Tape
              className="overview-tape"
              data-color={tape}
              length={58}
              height={17}
            />
            <button
              type="button"
              disabled
              aria-describedby="overview-actions-status"
            >
              <Icon name={icon} size={24} />
              <strong>{title}</strong>
              <span>{detail}</span>
            </button>
          </StickyNote>
        ))}
      </ul>
    </section>
  );
}
