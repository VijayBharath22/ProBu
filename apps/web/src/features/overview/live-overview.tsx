import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import type { Project } from "@probu/contracts";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { AgentBadge } from "../agents/agent-badge";
import { chatOverviewKey, liveChatApi } from "../chat/api";
import { chatPath } from "../chat/chat-model";
import { workspaceProject } from "../projects/workspace-project";
import { liveTaskApi, taskQueryKey } from "../tasks/api";
import { taskPath } from "../tasks/task-model";

export function ProjectOverview({ project }: { project: Project }) {
  const summary = useQuery({
    queryKey: [...taskQueryKey(project.id), "summary"],
    queryFn: ({ signal }) => liveTaskApi.summary(project.id, signal),
  });
  const tasksPath = taskPath(workspaceProject(project));
  const chat = useQuery({
    queryKey: chatOverviewKey(project.id),
    queryFn: ({ signal }) => liveChatApi.overview(project.id, signal),
  });
  return (
    <Paper
      as="section"
      edge="cut"
      tilt={false}
      className="workspace-page project-sheet"
    >
      <p className="workspace-caption">Overview</p>
      <h1>
        <Icon
          name={project.icon}
          data-project-color={project.color}
          size={25}
        />{" "}
        {project.name}
      </h1>
      <p className="project-description">
        {project.description || "This project has no description yet."}
      </p>
      <div className="project-actions">
        <Button asChild>
          <Link to="../members">Invite teammates</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="../settings">Project settings</Link>
        </Button>
      </div>
      <section className="project-tasks-summary" aria-label="Project tasks">
        <h2>Tasks</h2>
        {summary.isPending && <p role="status">Loading tasks…</p>}
        {summary.isError && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => void summary.refetch()}
          >
            Retry task summary
          </Button>
        )}
        {summary.data && (
          <>
            <p>
              {summary.data.open} open · {summary.data.done} done ·{" "}
              {summary.data.overdue} overdue · {summary.data.unassigned}{" "}
              unassigned
            </p>
            {summary.data.tasks.length ? (
              <ul>
                {summary.data.tasks.map((task) => (
                  <li key={task.id}>
                    <Link to={taskPath(workspaceProject(project), task.id)}>
                      {task.key} · {task.title}
                    </Link>
                    {(task.updaterKind === "agent" ||
                      task.reporterKind === "agent") && (
                      <>
                        {" "}
                        <AgentBadge />{" "}
                        {task.updaterKind === "agent"
                          ? task.updaterName
                          : task.reporterName}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No open tasks.</p>
            )}
          </>
        )}
        <Button variant="link" asChild>
          <Link to={tasksPath}>Open Tasks</Link>
        </Button>
      </section>
      <section
        className="project-tasks-summary"
        aria-label="Recent AI-enabled conversations"
      >
        <h2>Chat</h2>
        {chat.isPending && <p role="status">Loading conversations…</p>}
        {chat.isError && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => void chat.refetch()}
          >
            Retry chat previews
          </Button>
        )}
        {chat.isSuccess &&
          (chat.data.length ? (
            <ul>
              {chat.data.map((message) => (
                <li key={message.id}>
                  <Link
                    to={chatPath(
                      workspaceProject(project),
                      message.conversationId,
                      message.id,
                    )}
                  >
                    #{message.name} · {message.author.name}
                  </Link>
                  {message.author.kind === "agent" && (
                    <>
                      {" "}
                      <AgentBadge />
                    </>
                  )}
                  {message.excerpt && <p>{message.excerpt}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p>No messages in AI-enabled channels yet.</p>
          ))}
        <Button variant="link" asChild>
          <Link to="../chat">Open Chat</Link>
        </Button>
      </section>
    </Paper>
  );
}
