import { useRef, type ReactNode } from "react";
import { Link, useLoaderData, useOutletContext } from "react-router";
import { defaultTaskColumns } from "@probu/contracts";
import { Icon } from "@/components/ui/icon";
import { taskPath } from "../tasks/task-model";
import {
  projectPath,
  type ProjectWorkspaceData,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import type {
  OverviewCard,
  OverviewData,
  OverviewTask,
} from "./overview-model";
import { SceneSketch } from "./overview-sections";
import "./overview.css";

const dateLabel = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en", { ...options, timeZone: "UTC" }).format(
    new Date(date),
  );

function Notebook({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <div className="notebook-scroll" aria-busy={busy}>
      <article className="notebook" aria-labelledby="overview-title">
        {children}
      </article>
    </div>
  );
}

function NotebookPage({
  second,
  children,
}: {
  second?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="notebook-page" data-second={second || undefined}>
      <span className="notebook-grain" aria-hidden="true" />
      <span className="notebook-holes" aria-hidden="true" />
      {second && <span className="notebook-ribbon" aria-hidden="true" />}
      {children}
    </div>
  );
}

function NotebookProgress({ data }: { data: OverviewData }) {
  const { completed, planned } = data.totals;
  const percent = planned ? Math.round((completed / planned) * 100) : 0;
  return (
    <section className="notebook-progress" aria-label="Project progress">
      <div className="notebook-ring" aria-hidden="true">
        <svg viewBox="0 0 144 144" fill="none">
          <circle cx="72" cy="72" r="65" />
          <circle cx="72" cy="72" r="51" />
          {percent > 0 && (
            <circle
              cx="72"
              cy="72"
              r="65"
              pathLength="100"
              strokeDasharray={`${percent} 100`}
              transform="rotate(-90 72 72)"
            />
          )}
        </svg>
        <strong>{percent}%</strong>
      </div>
      <div>
        <p className="notebook-progress-label">
          {completed} of {planned} tasks done
        </p>
        <div className="notebook-segments" aria-hidden="true">
          {defaultTaskColumns
            .filter(({ key }) => data.statusCounts[key] > 0)
            .map(({ key }) => (
              <span
                key={key}
                data-status={key}
                style={{ flexGrow: data.statusCounts[key] }}
              />
            ))}
        </div>
        <ul className="notebook-legend">
          {defaultTaskColumns.map(({ key, label }) => (
            <li key={key} data-status={key}>
              {label} <small>{data.statusCounts[key]}</small>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function StatusMark({ task }: { task: OverviewTask }) {
  return (
    <span
      className="notebook-task-status"
      data-status={task.blocked ? "blocked" : task.status}
    >
      {task.blocked
        ? "Blocked"
        : defaultTaskColumns.find(({ key }) => key === task.status)?.label}
    </span>
  );
}

function RecentCards({
  cards,
  kind,
  path,
}: {
  cards: readonly OverviewCard[];
  kind: "documents" | "canvases";
  path: string;
}) {
  return (
    <section
      className="notebook-recent-section"
      aria-labelledby={`overview-${kind}`}
    >
      <header className="notebook-heading">
        <h2 id={`overview-${kind}`}>Recent {kind}</h2>
        <Link to={path} aria-label={`View all ${kind}`}>
          View all →
        </Link>
      </header>
      {cards.length ? (
        <ul className="notebook-card-stack" data-kind={kind}>
          {cards.map((card) => (
            <li key={card.id}>
              <Link
                className="notebook-card"
                to={card.href ?? path}
                aria-label={`${card.title}${card.locked ? ", human only" : ""}`}
              >
                <span className="notebook-card-title">
                  {card.locked && <Icon name="lock" size={13} />}
                  {card.title}
                </span>
                {kind === "documents" ? (
                  <span className="notebook-card-lines" aria-hidden="true" />
                ) : (
                  <span className="notebook-card-diagram">
                    {card.scene?.nodes.length ? (
                      <SceneSketch scene={card.scene} />
                    ) : (
                      <Icon
                        name={card.locked ? "lock" : "git-branch"}
                        size={26}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                )}
                <span className="notebook-card-time">{card.updated}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="notebook-empty">No {kind} yet.</p>
      )}
    </section>
  );
}

export function ProjectOverview() {
  const { project, profile } = useOutletContext<ProjectWorkspaceData>();
  const data = useLoaderData() as OverviewData | null;
  return data ? (
    <OverviewView
      key={project.slug}
      data={data}
      project={project}
      viewerName={profile.name}
      preview
    />
  ) : (
    <OverviewNotice />
  );
}

export function OverviewView({
  data,
  project,
  viewerName,
  preview,
  completeTask,
  pendingTask,
  completionMessage,
  completionError,
  chatPending,
  chatFailure,
}: {
  data: OverviewData;
  project: WorkspaceProject;
  viewerName: string;
  preview?: boolean;
  completeTask?: (task: OverviewTask) => void;
  pendingTask?: string;
  completionMessage?: string;
  completionError?: string;
  chatPending?: boolean;
  chatFailure?: { retry: () => void };
}) {
  const taskListLink = useRef<HTMLAnchorElement>(null);
  const tasks = projectPath(project, "tasks");
  const chat = projectPath(project, "chat");
  const greeting =
    data.hour < 5 || data.hour >= 18
      ? "Evening"
      : data.hour < 12
        ? "Morning"
        : "Afternoon";
  const firstName = viewerName.trim().split(/\s+/)[0] || "there";

  return (
    <Notebook>
      <NotebookPage>
        <header className="notebook-intro">
          <p>
            <time dateTime={data.date}>
              {dateLabel(data.date, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </time>{" "}
            · {project.name}
          </p>
          <h1 id="overview-title">
            <span>
              {greeting}, {firstName}.
            </span>
          </h1>
        </header>
        <NotebookProgress data={data} />
        <section className="notebook-tasks" aria-labelledby="overview-tasks">
          <header className="notebook-heading">
            <h2 id="overview-tasks">My tasks</h2>
            <Link className="notebook-new-task" to={`${tasks}?new=1`}>
              + New task
            </Link>
            <Link ref={taskListLink} to={`${tasks}?scope=my`}>
              View all <span className="sr-only">my tasks</span> →
            </Link>
          </header>
          {data.tasks.length ? (
            <ul className="notebook-task-list">
              {data.tasks.map((task) => (
                <li key={task.id}>
                  {completeTask && task.version && !task.complete ? (
                    <button
                      className="notebook-checkbox"
                      type="button"
                      aria-label={`Complete ${task.title}`}
                      aria-disabled={Boolean(pendingTask)}
                      onClick={() => {
                        if (pendingTask) return;
                        taskListLink.current?.focus();
                        completeTask(task);
                      }}
                    >
                      {pendingTask === task.id && (
                        <Icon name="clock" size={15} />
                      )}
                    </button>
                  ) : (
                    <span className="notebook-checkbox" aria-hidden="true">
                      {task.complete && <Icon name="check" size={16} />}
                    </span>
                  )}
                  <Link
                    className="notebook-task-title"
                    to={taskPath(project, task.id)}
                  >
                    {task.title}
                  </Link>
                  <span className="notebook-task-key">{task.key}</span>
                  {task.due && (
                    <time dateTime={task.due}>
                      {dateLabel(task.due, { month: "short", day: "numeric" })}
                    </time>
                  )}
                  <StatusMark task={task} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="notebook-empty">
              You have no open tasks assigned to you.
            </p>
          )}
          <p className="sr-only" role="status">
            {completionMessage}
          </p>
          {completionError && (
            <p className="notebook-error" role="alert">
              {completionError}
            </p>
          )}
        </section>
        <section className="notebook-chats" aria-labelledby="overview-chats">
          <header className="notebook-heading">
            <h2 id="overview-chats">My chats</h2>
            <Link to={chat}>Open chat →</Link>
          </header>
          {chatPending ? (
            <p className="notebook-empty" role="status">
              Loading chats…
            </p>
          ) : chatFailure ? (
            <p className="notebook-empty">
              Chat previews are unavailable.{" "}
              <button type="button" onClick={chatFailure.retry}>
                Try again
              </button>
            </p>
          ) : data.chats.length ? (
            <ul className="notebook-chat-list">
              {data.chats.map((item) => (
                <li key={item.id}>
                  <Link to={item.href ?? chat}>
                    <span className="notebook-channel-icon" aria-hidden="true">
                      #
                    </span>
                    <span className="notebook-chat-copy">
                      <strong>{item.title}</strong>
                      <span>{item.excerpt}</span>
                    </span>
                    <span className="notebook-chat-meta">
                      {item.time}
                      {item.unread && (
                        <small aria-label={`${item.unread} unread`}>
                          {item.unread}
                        </small>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="notebook-empty">No recent shared chats.</p>
          )}
        </section>
        {preview && <p className="notebook-preview-caption">Dev preview</p>}
      </NotebookPage>
      <NotebookPage second>
        <p className="notebook-right-title">What’s happening</p>
        <section className="notebook-agents" aria-labelledby="overview-agents">
          <h2 id="overview-agents">Agents at work</h2>
          {data.agents.length ? (
            <ul>
              {data.agents.map((agent) => {
                const note = (
                  <>
                    <strong>
                      <span className="notebook-agent-icon">
                        <Icon name="sparkles" size={17} />
                      </span>
                      {agent.name}
                    </strong>
                    <span className="notebook-agent-note">{agent.note}</span>
                    {agent.time && <small>{agent.time}</small>}
                  </>
                );
                return (
                  <li key={agent.id}>
                    {agent.href ? (
                      <Link to={agent.href}>{note}</Link>
                    ) : (
                      <div>{note}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="notebook-empty">
              No connected agents with activity to show.
            </p>
          )}
        </section>
        <section
          className="notebook-activity"
          aria-labelledby="overview-activity"
        >
          <h2 id="overview-activity">Recent activity</h2>
          {data.activity.length ? (
            <ol>
              {data.activity.map((event) => (
                <li key={event.id}>
                  <span
                    className="notebook-activity-dot"
                    data-agent={event.agent || undefined}
                    aria-hidden="true"
                  >
                    <Icon
                      name={event.agent ? "sparkles" : "circle-check"}
                      size={15}
                    />
                  </span>
                  <p>
                    {event.actor} {event.action}{" "}
                    {event.href ? (
                      <Link to={event.href} title={event.detail}>
                        {event.subject}
                      </Link>
                    ) : (
                      <mark>{event.subject}</mark>
                    )}
                  </p>
                  <small>{event.time}</small>
                </li>
              ))}
            </ol>
          ) : (
            <p className="notebook-empty">No recent activity.</p>
          )}
        </section>
        <div className="notebook-recent">
          <p className="notebook-work-title">Recent work</p>
          <RecentCards
            cards={data.documents}
            kind="documents"
            path={projectPath(project, "documents")}
          />
          <RecentCards
            cards={data.canvases}
            kind="canvases"
            path={projectPath(project, "canvas")}
          />
        </div>
      </NotebookPage>
    </Notebook>
  );
}

export function OverviewNotice({
  unavailable = false,
  busy = false,
  retry,
}: {
  unavailable?: boolean;
  busy?: boolean;
  retry?: () => void;
}) {
  return (
    <Notebook busy={busy}>
      <NotebookPage>
        <h1 id="overview-title">
          {busy
            ? "Loading overview…"
            : unavailable
              ? "Overview unavailable"
              : "No overview data yet"}
        </h1>
        {retry && (
          <button className="notebook-retry" type="button" onClick={retry}>
            Try again
          </button>
        )}
      </NotebookPage>
      <NotebookPage second>
        <span aria-hidden="true" />
      </NotebookPage>
    </Notebook>
  );
}
