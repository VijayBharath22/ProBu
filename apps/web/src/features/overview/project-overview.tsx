import { Link, useLoaderData, useOutletContext } from "react-router";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import {
  projectPath,
  type ProjectWorkspaceData,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import { previewView } from "./overview-adapters";
import type { OverviewData, OverviewFixture } from "./overview-model";
import {
  AgentsPanel,
  CanvasPreview,
  formatDate,
  MemberAvatar,
  ProjectCalendar,
  QuickActions,
  TaskSheet,
} from "./overview-sections";
import "./overview.css";
import "./overview-live.css";

import { taskPath } from "../tasks/task-model";

const resourceIcons = {
  repository: "code",
  archive: "archive",
  map: "map",
  reference: "file-text",
} as const;

const greeting = (hour: number) =>
  hour < 5
    ? "Good evening,"
    : hour < 12
      ? "Good morning,"
      : hour < 18
        ? "Good afternoon,"
        : "Good evening,";

/** Development preview route: fixture data through the shared composition. */
export function ProjectOverview() {
  const { project, profile } = useOutletContext<ProjectWorkspaceData>();
  const fixture = useLoaderData() as OverviewFixture | null;
  if (!fixture) return <OverviewNotice />;
  return (
    <OverviewView
      data={previewView(fixture)}
      project={project}
      viewerName={profile.name}
    />
  );
}

export function OverviewView({
  data,
  project,
  viewerName,
}: {
  data: OverviewData;
  project: WorkspaceProject;
  viewerName: string;
}) {
  const completion = data.totals.planned
    ? Math.round((data.totals.completed / data.totals.planned) * 100)
    : 0;
  const members = new Map(data.members.map((member) => [member.id, member]));
  const tasks = projectPath(project, "tasks");
  const chat = projectPath(project, "chat");
  const documents = projectPath(project, "documents");
  const live = data.mode === "live";

  return (
    <div className="overview-scroll" data-mode={data.mode}>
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
                {greeting(data.hour)}
                <br />
                {viewerName.split(" ")[0]}.
              </h1>
              <p className="overview-project-status">
                <strong>{project.name}</strong>
                {data.totals.planned > 0 ? (
                  <>
                    {" "}
                    is <mark>{completion}% done</mark>
                    {data.status ? <> · {data.status}</> : null}.
                  </>
                ) : (
                  <> has no tasks yet.</>
                )}
              </p>
              {project.description && (
                <p className="overview-description">{project.description}</p>
              )}
              <dl className="overview-stats">
                {data.stats.map(({ value, label }) => (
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
                  <Icon
                    name={data.pulse.sparkle ? "sparkles" : "trending-up"}
                    size={16}
                  />{" "}
                  {data.pulse.title}
                </h2>
                <span className="overview-meta">{data.pulse.note}</span>
              </header>
              <ul className="overview-pulse-list">
                {data.pulse.items.map(({ icon, term, text, href }) => (
                  <li key={term}>
                    <Icon name={icon} size={15} />
                    <p>
                      <strong>{term}</strong> ·{" "}
                      {href ? (
                        <Link className="overview-activity-link" to={href}>
                          {text}
                        </Link>
                      ) : (
                        text
                      )}
                    </p>
                  </li>
                ))}
              </ul>
              {data.pulse.callout && (
                <div className="overview-pulse-callout">
                  <Icon name="lightbulb" size={15} />
                  <p>
                    <strong>{data.pulse.callout.term}</strong> ·{" "}
                    {data.pulse.callout.href ? (
                      <Link
                        className="overview-activity-link"
                        to={data.pulse.callout.href}
                      >
                        {data.pulse.callout.text}
                      </Link>
                    ) : (
                      data.pulse.callout.text
                    )}
                  </p>
                </div>
              )}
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
                    ({
                      id,
                      actor,
                      action,
                      subject,
                      module,
                      href,
                      detail,
                      time,
                    }) => {
                      const member = members.get(actor);
                      const target =
                        href ??
                        (module
                          ? module === "tasks"
                            ? taskPath(project, subject)
                            : projectPath(project, module)
                          : undefined);
                      return (
                        <li key={id}>
                          {member && <MemberAvatar member={member} />}
                          <div className="overview-row-copy">
                            <p>
                              <strong>
                                {member?.agent
                                  ? member.name
                                  : (member?.name.split(" ")[0] ??
                                    "Project member")}
                              </strong>
                              {member?.agent && (
                                <>
                                  {" "}
                                  <Icon
                                    className="overview-agent-mark"
                                    name="sparkles"
                                    size={12}
                                    aria-label="AI agent"
                                  />
                                </>
                              )}{" "}
                              {action}{" "}
                              {target ? (
                                <Link
                                  className="overview-activity-link"
                                  to={target}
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
                <p className="overview-empty">
                  {live
                    ? "Nothing has happened yet. Tasks, documents and canvases will show up here as they change."
                    : "No recent activity."}
                </p>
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
                    ({
                      id,
                      channel,
                      author,
                      agent,
                      message,
                      time,
                      unread,
                      href,
                    }) => (
                      <li key={id}>
                        <span className="overview-hash" aria-hidden="true">
                          #
                        </span>
                        <div className="overview-row-copy">
                          <p>
                            {href ? (
                              <Link
                                className="overview-activity-link"
                                to={href}
                              >
                                {channel}
                              </Link>
                            ) : (
                              <strong>{channel}</strong>
                            )}{" "}
                            · {author}
                            {agent && (
                              <>
                                {" "}
                                <Icon
                                  className="overview-agent-mark"
                                  name="sparkles"
                                  size={12}
                                  aria-label="AI agent"
                                />
                              </>
                            )}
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
          <QuickActions project={project} live={live} />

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
                {data.documents.map(
                  ({ id, title, detail, updated, href, locked }) => (
                    <li key={id}>
                      <Icon name={locked ? "lock" : "file-text"} size={16} />
                      <div>
                        <span className="overview-meta">{updated}</span>
                        {href ? (
                          <Link className="overview-document-link" to={href}>
                            <strong>{title}</strong>
                          </Link>
                        ) : (
                          <strong>{title}</strong>
                        )}
                        <p className="overview-secondary">{detail}</p>
                      </div>
                    </li>
                  ),
                )}
              </ul>
            ) : (
              <p className="overview-empty">
                {live
                  ? "No documents yet. Start one for notes, specs or meeting minutes."
                  : "No recent documents."}
              </p>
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
                aria-label={live ? "Open Members" : "Open Members preview"}
              >
                View team <Icon name="arrow-right" />
              </Link>
            </header>
            {data.members.some((member) => !member.agent) ? (
              <ul className="overview-team">
                {data.members
                  .filter((member) => !member.agent)
                  .slice(0, 6)
                  .map((member) => (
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

          {data.side.kind === "resources" ? (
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
              {data.side.items.length ? (
                <ul className="overview-resources">
                  {data.side.items.map(({ title, detail, kind }) => (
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
          ) : (
            <AgentsPanel project={project} agents={data.side.items} />
          )}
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
