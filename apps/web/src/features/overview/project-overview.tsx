import { Link, useLoaderData, useOutletContext } from "react-router";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import {
  projectPath,
  type ProjectWorkspaceData,
} from "../workspace/workspace-model";
import type { OverviewData } from "./overview-model";
import {
  CanvasPreview,
  formatDate,
  MemberAvatar,
  ProjectCalendar,
  QuickActions,
  TaskSheet,
} from "./overview-sections";
import "./overview.css";

import { taskPath } from "../tasks/task-model";

const resourceIcons = {
  repository: "code",
  archive: "archive",
  map: "map",
  reference: "file-text",
} as const;

export function ProjectOverview() {
  const { project, profile } = useOutletContext<ProjectWorkspaceData>();
  const data = useLoaderData() as OverviewData | null;

  if (!data) return <OverviewNotice />;

  const completion = data.totals.planned
    ? Math.round((data.totals.completed / data.totals.planned) * 100)
    : 0;
  const daysToTarget =
    (Date.parse(data.target.date) - Date.parse(data.date)) / 86_400_000;
  const stats = [
    { value: data.totals.completedThisWeek, label: "tasks done this week" },
    {
      value: data.tasks.filter((task) => task.status !== "done").length,
      label: "open on my plate",
    },
    { value: data.totals.merged, label: "PRs merged" },
  ];
  const members = new Map(data.members.map((member) => [member.id, member]));
  const tasks = projectPath(project, "tasks");
  const chat = projectPath(project, "chat");
  const documents = projectPath(project, "documents");

  return (
    <div className="overview-scroll">
      <article className="overview-layout" aria-labelledby="overview-title">
        <div className="overview-columns">
          <div className="overview-column">
            <header className="overview-intro">
              <p className="overview-meta overview-dateline">
                <time dateTime={data.date}>
                  {formatDate(data.date, { weekday: "short" })} ·{" "}
                  {formatDate(data.date, { month: "short", day: "numeric" })} ·{" "}
                  {data.date.slice(0, 4)}
                </time>
              </p>
              <h1 id="overview-title">
                Good evening,
                <br />
                {profile.name.split(" ")[0]}.
              </h1>
              <p className="overview-project-status">
                <strong>{project.name}</strong> is{" "}
                <mark>{completion}% done</mark>
                {daysToTarget > 0 && (
                  <>
                    {" "}
                    · {daysToTarget === 1
                      ? "1 day"
                      : `${daysToTarget} days`}{" "}
                    until {data.target.label}
                  </>
                )}
                .
              </p>
              <p className="overview-description">{project.description}</p>
              <dl className="overview-stats">
                {stats.map(({ value, label }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{String(value).padStart(2, "0")}</dd>
                  </div>
                ))}
              </dl>
            </header>

            <TaskSheet data={data} project={project} />
          </div>

          <div className="overview-column">
            <Paper
              as="section"
              aria-labelledby="overview-pulse"
              stock="slip"
              className="overview-panel overview-pulse"
              tape="top"
              tilt={0.25}
            >
              <header className="overview-heading">
                <h2 id="overview-pulse">
                  <Icon name="sparkles" size={16} /> Project Pulse
                </h2>
                <span className="overview-meta">Sample brief</span>
              </header>
              <ul className="overview-pulse-list">
                <li>
                  <Icon name="trending-up" size={15} />
                  <p>
                    <strong>Shipped</strong> · {data.pulse.shipped}
                  </p>
                </li>
                <li>
                  <Icon name="git-branch" size={15} />
                  <p>
                    <strong>In flight</strong> · {data.pulse.inFlight}
                  </p>
                </li>
                <li>
                  <Icon name="triangle-alert" size={15} />
                  <p>
                    <strong>Blocker</strong> · {data.pulse.blocker}
                  </p>
                </li>
              </ul>
              <div className="overview-pulse-callout">
                <Icon name="lightbulb" size={15} />
                <p>
                  <strong>Next priority</strong> · {data.pulse.next}
                </p>
              </div>
              <footer className="overview-pulse-footer">
                <span className="overview-meta">Related modules</span>
                <div>
                  <Link className="overview-link" to={chat}>
                    Chat
                  </Link>
                  <Link className="overview-link" to={tasks}>
                    Tasks
                  </Link>
                  <Link className="overview-link" to={documents}>
                    Documents
                  </Link>
                </div>
              </footer>
            </Paper>

            <Paper
              as="section"
              aria-labelledby="overview-activity"
              className="overview-panel overview-activity"
              tape="top"
              tilt={-0.25}
            >
              <header className="overview-heading">
                <h2 id="overview-activity">Recent activity</h2>
              </header>
              {data.activity.length ? (
                <ol className="overview-rows overview-activity-log">
                  {data.activity.map(
                    ({ id, actor, action, subject, module, detail, time }) => {
                      const member = members.get(actor);
                      return (
                        <li key={id}>
                          {member && <MemberAvatar member={member} />}
                          <div className="overview-row-copy">
                            <p>
                              <strong>
                                {member?.name.split(" ")[0] ?? "Project member"}
                              </strong>{" "}
                              {action}{" "}
                              {module ? (
                                <Link
                                  className="overview-activity-link"
                                  to={
                                    module === "tasks"
                                      ? taskPath(project, subject)
                                      : projectPath(project, module)
                                  }
                                >
                                  {subject}
                                </Link>
                              ) : (
                                <strong>{subject}</strong>
                              )}
                            </p>
                            {detail && (
                              <p className="overview-secondary">{detail}</p>
                            )}
                          </div>
                          <span className="overview-meta">{time}</span>
                        </li>
                      );
                    },
                  )}
                </ol>
              ) : (
                <p className="overview-empty">No recent activity.</p>
              )}
            </Paper>
          </div>

          <div className="overview-column">
            <ProjectCalendar data={data} />

            <Paper
              as="section"
              aria-labelledby="overview-messages"
              className="overview-panel overview-messages"
              fastener="clip"
              tilt={-0.25}
            >
              <header className="overview-heading">
                <h2 id="overview-messages">Recent messages</h2>
                <Link className="overview-link" to={chat}>
                  Open chat
                </Link>
              </header>
              {data.conversations.length ? (
                <ul className="overview-rows">
                  {data.conversations.map(
                    ({ channel, author, message, time, unread }) => (
                      <li key={channel}>
                        <span className="overview-hash" aria-hidden="true">
                          #
                        </span>
                        <div className="overview-row-copy">
                          <p>
                            <strong>{channel}</strong> · {author}
                          </p>
                          <p className="overview-secondary overview-message-preview">
                            {message}
                          </p>
                        </div>
                        <div className="overview-message-meta">
                          <span className="overview-meta">{time}</span>
                          {unread ? (
                            <span className="overview-unread">
                              {unread}
                              <span className="sr-only"> unread messages</span>
                            </span>
                          ) : null}
                        </div>
                      </li>
                    ),
                  )}
                </ul>
              ) : (
                <p className="overview-empty">No recent shared messages.</p>
              )}
            </Paper>

            <CanvasPreview canvas={data.canvas} project={project} />
          </div>
        </div>

        <div className="overview-bottom">
          <QuickActions />

          <Paper
            as="section"
            aria-labelledby="overview-documents"
            className="overview-panel overview-documents"
            fastener="clip"
            tilt={-0.25}
          >
            <header className="overview-heading">
              <h2 id="overview-documents">Recent documents</h2>
              <Link className="overview-link" to={documents}>
                View all<span className="sr-only"> documents</span>
              </Link>
            </header>
            {data.documents.length ? (
              <ul>
                {data.documents.map(({ title, detail, updated }) => (
                  <li key={title}>
                    <Icon name="file-text" size={16} />
                    <div>
                      <span className="overview-meta">{updated}</span>
                      <strong>{title}</strong>
                      <p className="overview-secondary">{detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="overview-empty">No recent documents.</p>
            )}
          </Paper>
        </div>

        <div className="overview-project-details">
          <Paper
            as="section"
            aria-labelledby="overview-team"
            className="overview-panel overview-members-note"
            tape="top"
            tilt={-0.25}
          >
            <header className="overview-heading">
              <h2 id="overview-team">Team members</h2>
              <Link
                className="overview-link"
                to={projectPath(project, "members")}
                aria-label="Open Members preview"
              >
                View team <Icon name="arrow-right" />
              </Link>
            </header>
            {data.members.length ? (
              <ul className="overview-team">
                {data.members.map((member) => (
                  <li key={member.id}>
                    <MemberAvatar member={member} size="default" />
                    <strong>{member.name}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="overview-empty">No team members to show.</p>
            )}
          </Paper>

          <Paper
            as="section"
            aria-labelledby="overview-resources"
            className="overview-panel overview-resources-note"
            fastener="clip"
            tilt={0.25}
          >
            <header className="overview-heading">
              <h2 id="overview-resources">Linked resources</h2>
              <Link
                className="overview-link"
                to={projectPath(project, "resources")}
                aria-label="Open Resources preview"
              >
                View resources <Icon name="arrow-right" />
              </Link>
            </header>
            {data.resources.length ? (
              <ul className="overview-resources">
                {data.resources.map(({ title, detail, kind }) => (
                  <li key={title} data-kind={kind}>
                    <Icon name={resourceIcons[kind]} />
                    <div>
                      <strong>{title}</strong>
                      <p className="overview-secondary">{detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="overview-empty">No linked resources yet.</p>
            )}
          </Paper>
        </div>
      </article>
    </div>
  );
}

export function OverviewNotice({
  unavailable = false,
}: {
  unavailable?: boolean;
}) {
  const { project } = useOutletContext<ProjectWorkspaceData>();

  return (
    <Paper as="section" className="workspace-page" edge="cut" tilt={false}>
      <p className="workspace-caption">{project.name}</p>
      <h1>{unavailable ? "Overview unavailable" : "No overview data yet"}</h1>
      <p>
        {unavailable
          ? "The overview could not be loaded. Refresh to try again."
          : project.description}
      </p>
      <p className="workspace-page-note">
        <Link className="underline" to={projectPath(project, "tasks")}>
          Open Tasks
        </Link>
        {" · "}
        <Link className="underline" to={projectPath(project, "documents")}>
          Open Documents
        </Link>
      </p>
    </Paper>
  );
}
