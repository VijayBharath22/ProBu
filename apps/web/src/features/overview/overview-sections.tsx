import { Link } from "react-router";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { StickyNote } from "@/components/ui/sticky-note";
import { Tape } from "@/components/ui/tape";
import { makeRng } from "@/lib/ink/rng";
import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import { taskPath } from "../tasks/task-model";
import type { OverviewData, OverviewViewMember } from "./overview-model";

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
  member: OverviewViewMember;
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
        <p className="overview-meta">{data.taskSheet.eyebrow}</p>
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
                  to={task.href ?? taskPath(project, task.id)}
                >
                  {task.title}
                </Link>
                {task.status === "done" ? (
                  <>
                    <span className="sr-only">Done</span>
                    <span className="overview-meta">{task.key ?? task.id}</span>
                  </>
                ) : (
                  <span className="overview-task-details">
                    {task.agent && (
                      <span className="overview-agent-claim">
                        <Icon
                          className="overview-agent-mark"
                          name="sparkles"
                          size={12}
                          aria-hidden="true"
                        />
                        <span className="sr-only">Claimed by {task.agent}</span>
                      </span>
                    )}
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
                    {task.blocked && <Badge tone="peach">blocked</Badge>}
                    {overdue && <Badge tone="peach">overdue</Badge>}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="overview-empty">{data.taskSheet.empty}</p>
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
  const marked = (iso: string) =>
    iso === data.target?.date || (data.dueDates[iso] ?? 0) > 0;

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
                    data-milestone={marked(iso)}
                  >
                    {day}
                    {iso === data.target?.date && (
                      <span className="sr-only"> · {data.target.label}</span>
                    )}
                    {(data.dueDates[iso] ?? 0) > 0 && (
                      <span className="sr-only">
                        {" "}
                        · {data.dueDates[iso]} due
                      </span>
                    )}
                  </time>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {data.mode === "live" && Object.keys(data.dueDates).length > 0 && (
        <p className="overview-calendar-key overview-meta">
          Underlined days have tasks due
        </p>
      )}
    </Paper>
  );
}

const noteFills = [
  "var(--note-mint)",
  "var(--note-yellow)",
  "var(--note-lilac)",
  "var(--note-peach)",
];

/** A tiny pen-wobbled rectangle path so the real diagram keeps the sketch look. */
function sketchRect(id: string, x: number, y: number, w: number, h: number) {
  const rng = makeRng(`overview-${id}`);
  const j = () => rng.range(-0.9, 0.9);
  const r = 3;
  return (
    `M${x + r + j()} ${y + j()} L${x + w - r + j()} ${y + j()} ` +
    `Q${x + w + j()} ${y + j()} ${x + w + j()} ${y + r + j()} ` +
    `L${x + w + j()} ${y + h - r + j()} ` +
    `Q${x + w + j()} ${y + h + j()} ${x + w - r + j()} ${y + h + j()} ` +
    `L${x + r + j()} ${y + h + j()} ` +
    `Q${x + j()} ${y + h + j()} ${x + j()} ${y + h - r + j()} ` +
    `L${x + j()} ${y + r + j()} Q${x + j()} ${y + j()} ${x + r + j()} ${y + j()} Z`
  );
}

function SceneSketch({
  scene,
}: {
  scene: Extract<OverviewData["canvas"], { kind: "scene" }>["scene"];
}) {
  const width = 300;
  const height = 128;
  const pad = 14;
  const minX = Math.min(...scene.nodes.map((node) => node.x));
  const minY = Math.min(...scene.nodes.map((node) => node.y));
  const maxX = Math.max(...scene.nodes.map((node) => node.x + node.w));
  const maxY = Math.max(...scene.nodes.map((node) => node.y + node.h));
  const scale = Math.min(
    (width - pad * 2) / Math.max(1, maxX - minX),
    (height - pad * 2) / Math.max(1, maxY - minY),
    0.5,
  );
  const offsetX = (width - (maxX - minX) * scale) / 2;
  const offsetY = (height - (maxY - minY) * scale) / 2;
  const placed = scene.nodes.map((node, index) => {
    const w = Math.max(72, node.w * scale);
    const h = Math.max(26, node.h * scale);
    return {
      ...node,
      index,
      px: offsetX + (node.x - minX) * scale,
      py: offsetY + (node.y - minY) * scale,
      w,
      h,
    };
  });
  const byId = new Map(placed.map((node) => [node.id, node]));

  return (
    <svg
      className="overview-scene"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Diagram of ${scene.nodes.map((node) => node.label).join(", ")}`}
    >
      <g className="overview-scene-links">
        {scene.edges.map(({ from, to }, index) => {
          const a = byId.get(from);
          const b = byId.get(to);
          if (!a || !b) return null;
          const ax = a.px + a.w / 2;
          const ay = a.py + a.h / 2;
          const bx = b.px + b.w / 2;
          const by = b.py + b.h / 2;
          return (
            <path
              key={`${from}-${to}-${index}`}
              d={`M${ax} ${ay} Q${(ax + bx) / 2 + 4} ${(ay + by) / 2 - 5} ${bx} ${by}`}
            />
          );
        })}
      </g>
      {placed.map((node) => (
        <g key={node.id}>
          <path
            className="overview-scene-node"
            d={sketchRect(node.id, node.px, node.py, node.w, node.h)}
            style={{ fill: noteFills[node.index % noteFills.length] }}
          />
          <text
            x={node.px + node.w / 2}
            y={node.py + node.h / 2}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {node.label.length > Math.floor(node.w / 5.2)
              ? `${node.label.slice(0, Math.max(3, Math.floor(node.w / 5.2) - 1))}…`
              : node.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function CanvasPreview({
  canvas,
  project,
}: {
  canvas: OverviewData["canvas"];
  project: WorkspaceProject;
}) {
  const canvasPath = projectPath(project, "canvas");

  if (canvas.kind === "fixture") {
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
          <Link className="overview-link" to={canvasPath}>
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
        <h2 id="overview-canvas">
          {canvas.kind === "scene" ? `Canvas · ${canvas.title}` : "Canvases"}
        </h2>
        <Link
          className="overview-link"
          to={canvas.kind === "none" ? canvasPath : canvas.href}
        >
          Open<span className="sr-only"> Canvas</span>
        </Link>
      </header>
      {canvas.kind === "scene" && (
        <figure className="overview-diagram overview-diagram-live">
          <span className="overview-diagram-caption">{canvas.updated}</span>
          <SceneSketch scene={canvas.scene} />
          {canvas.scene.truncated && (
            <figcaption className="overview-meta">
              Showing the first nodes
            </figcaption>
          )}
        </figure>
      )}
      {canvas.kind === "list" && (
        <ul className="overview-canvas-list">
          {canvas.titles.slice(0, 3).map((title) => (
            <li key={title}>
              <Icon name="frame" size={15} />
              <span>{title}</span>
            </li>
          ))}
        </ul>
      )}
      {canvas.kind === "none" && (
        <p className="overview-empty overview-canvas-empty">
          No canvases yet. Sketch the architecture, a schema or the user flow.
        </p>
      )}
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
    module: "tasks",
  },
  {
    title: "New doc",
    detail: "Notes, specs, wikis",
    icon: "file-text",
    color: "green",
    angle: 1,
    tape: "sky",
    module: "documents",
  },
  {
    title: "New canvas",
    detail: "Sketch the system",
    icon: "git-branch",
    color: "pink",
    angle: -1,
    tape: "tomato",
    module: "canvas",
  },
  {
    title: "Add secret",
    detail: "Keys and credentials",
    icon: "key-round",
    color: "orange",
    angle: 1,
    tape: undefined,
    module: "vault",
  },
  {
    title: "Upload",
    detail: "Add project files",
    icon: "upload",
    color: "blue",
    angle: -1,
    tape: "sky",
    module: "chat",
  },
] as const;

const liveActions = {
  Upload: {
    title: "Invite",
    detail: "Bring in a teammate",
    icon: "users",
    module: "members",
  },
} as const;

export function QuickActions({
  project,
  live,
}: {
  project: WorkspaceProject;
  live: boolean;
}) {
  return (
    <section className="overview-actions" aria-labelledby="overview-actions">
      <header className="overview-heading">
        <h2 id="overview-actions">Start something new</h2>
        {!live && (
          <p id="overview-actions-status" className="overview-meta">
            Unavailable in preview
          </p>
        )}
      </header>
      <ul>
        {actions.map((action) => {
          const { color, angle, tape } = action;
          const { title, detail, icon, module } =
            live && action.title in liveActions
              ? liveActions[action.title as keyof typeof liveActions]
              : action;
          const body = (
            <>
              <Icon name={icon} size={24} />
              <strong>{title}</strong>
              <span>{detail}</span>
            </>
          );
          return (
            <StickyNote
              as="li"
              className="overview-action-note"
              key={action.title}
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
              {live ? (
                <Link
                  className="overview-action-link"
                  to={projectPath(project, module)}
                >
                  {body}
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-describedby="overview-actions-status"
                >
                  {body}
                </button>
              )}
            </StickyNote>
          );
        })}
      </ul>
    </section>
  );
}

const clientLabels: Record<string, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
  cursor: "Cursor",
};

export function AgentsPanel({
  project,
  agents,
}: {
  project: WorkspaceProject;
  agents: Extract<OverviewData["side"], { kind: "agents" }>["items"];
}) {
  return (
    <Paper
      as="section"
      aria-labelledby="overview-agents"
      className="overview-panel overview-agents"
      fastener="clip"
      tilt={0.25}
    >
      <header className="overview-heading">
        <h2 id="overview-agents">AI agents</h2>
        <Link
          className="overview-link"
          to={projectPath(project, "members")}
          aria-label="Open Members and AI agents"
        >
          Manage agents <Icon name="arrow-right" />
        </Link>
      </header>
      {agents.length ? (
        <ul className="overview-agent-list">
          {agents.map((agent) => (
            <li key={agent.id} data-status={agent.status}>
              <Icon
                className="overview-agent-mark"
                name="bot"
                size={18}
                aria-hidden="true"
              />
              <div>
                <strong>{agent.name}</strong>
                <p className="overview-secondary">
                  {clientLabels[agent.client] ?? agent.client}
                  {agent.status === "disabled" ? " · paused" : ""} ·{" "}
                  {agent.href ? (
                    <Link className="overview-activity-link" to={agent.href}>
                      {agent.note}
                    </Link>
                  ) : (
                    agent.note
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="overview-empty">
          No agents are connected. Connect Claude Code, Codex or Cursor from
          Members.
        </p>
      )}
    </Paper>
  );
}
