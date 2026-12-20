import { AgentBadge } from "../agents/agent-badge";
import {
  lazy,
  Suspense,
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";
import { Link, Navigate, useParams, type RouteObject } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  projectIdSchema,
  projectsSchema,
  type Project,
} from "@probu/contracts";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { useHumanSession } from "../auth/session-context";
import { WorkspaceLayout } from "../workspace/workspace-layout";
import {
  workspaceModules,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import { projectApi, projectError, projectKey, projectListKey } from "./api";
import {
  EntryStatus,
  JoinProject,
  ManageProjects,
  ProjectEntry,
  useProjects,
} from "./entry";
import { Members, ProjectSettings } from "./pages";
import { useProjectSignOut } from "./use-project-sign-out";
import { LiveTasks } from "../tasks/live-tasks";
import { liveTaskApi, taskQueryKey } from "../tasks/api";
import { taskPath } from "../tasks/task-model";
import {
  ProjectSocketContext,
  useProjectRealtime,
} from "../realtime/use-project-realtime";
import { chatOverviewKey, liveChatApi } from "../chat/api";

import { chatPath } from "../chat/chat-model";
import "./projects.css";

const LiveChat = lazy(async () => ({
  default: (await import("../chat/live-chat")).LiveChat,
}));
const LiveVault = lazy(() => import("../vault/vault-live"));
const LiveCanvas = lazy(() => import("../canvas/live"));
const LiveDocuments = lazy(async () => ({
  default: (await import("../documents/live-documents")).LiveDocuments,
}));
const ProjectContext = createContext<Project | null>(null);
const workspaceProject = (project: Project): WorkspaceProject => ({
  slug: project.id,
  name: project.name,
  description: project.description,
  appearance: { icon: project.icon, color: project.color },
});
let preferenceWrite: Promise<unknown> = Promise.resolve();

function WorkspaceGate() {
  const { profile } = useHumanSession();
  const { id } = useParams();
  if (!profile) return <Navigate replace to="/sign-in" />;
  const parsed = projectIdSchema.safeParse(id);
  if (!parsed.success)
    return <EntryStatus title="Project could not be opened" back />;
  return (
    <LiveWorkspace
      key={profile.id + "/" + parsed.data}
      id={parsed.data}
      profile={profile}
    />
  );
}

function LiveWorkspace({
  id,
  profile,
}: {
  id: string;
  profile: { name: string };
}) {
  const query = useQueryClient();
  const account = useProjectSignOut();
  const list = useProjects();
  const detail = useQuery({
    queryKey: projectKey(id),
    queryFn: ({ signal }) => projectApi.get(id, signal),
  });
  const [recording, setRecording] = useState<
    "pending" | "ready" | "missing" | "failed"
  >("pending");
  const [attempt, setAttempt] = useState(0);
  const authorized = detail.isSuccess;
  useEffect(() => {
    if (!authorized) return;
    let active = true;
    preferenceWrite = preferenceWrite.then(async () => {
      if (!active) return;
      try {
        await projectApi.remember(id);
        if (active) {
          query.setQueryData<z.infer<typeof projectsSchema>>(
            projectListKey,
            (list) =>
              list?.projects.some((project) => project.id === id)
                ? { ...list, lastProjectId: id }
                : list,
          );
          setRecording("ready");
        }
      } catch (error) {
        if (active)
          setRecording(
            projectError(error) === "PROJECT_NOT_FOUND" ? "missing" : "failed",
          );
      }
    });
    return () => {
      active = false;
    };
  }, [id, authorized, attempt, query]);

  const inaccessible =
    recording === "missing" ||
    projectError(detail.error) === "PROJECT_NOT_FOUND" ||
    (list.isSuccess &&
      !list.data.projects.some((project) => project.id === id) &&
      !list.isFetching);
  useEffect(() => {
    if (!inaccessible) return;
    void query.cancelQueries({ queryKey: [...projectKey(id), "related"] });
    query.removeQueries({ queryKey: [...projectKey(id), "related"] });
  }, [query, id, inaccessible]);

  const socket = useProjectRealtime(
    id,
    authorized && !inaccessible && recording === "ready",
  );

  if (inaccessible)
    return <EntryStatus title="Project could not be opened" back />;
  if (detail.isError || list.isError || recording === "failed")
    return (
      <EntryStatus
        title="Project could not be loaded"
        back
        retry={() => {
          setRecording("pending");
          setAttempt((value) => value + 1);
          void detail.refetch();
          void list.refetch();
        }}
      />
    );
  if (!detail.data || !list.data || recording !== "ready")
    return <EntryStatus title="Opening project…" />;

  const project = detail.data;
  return (
    <ProjectContext.Provider value={project}>
      <ProjectSocketContext.Provider value={socket}>
        <WorkspaceLayout
          accountAction={<WorkspaceSignOut {...account} />}
          data={{
            project: workspaceProject(project),
            projects: list.data.projects.map(workspaceProject),
            profile: {
              name: profile.name,
              initials: profile.name
                .split(/\s+/)
                .slice(0, 2)
                .map((word) => word[0])
                .join("")
                .toUpperCase(),
            },
          }}
        />
      </ProjectSocketContext.Provider>
    </ProjectContext.Provider>
  );
}

function WorkspaceSignOut({
  signOut,
  busy,
  failed,
}: ReturnType<typeof useProjectSignOut>) {
  return (
    <>
      <DropdownMenuItem
        variant="destructive"
        disabled={busy}
        onSelect={(event) => {
          event.preventDefault();
          void signOut();
        }}
      >
        <Icon name="log-out" />
        Log out
      </DropdownMenuItem>
      {busy && (
        <p className="workspace-account-feedback" role="status">
          Logging out…
        </p>
      )}
      {failed && (
        <p className="workspace-account-feedback" role="alert">
          Log out failed. Try again.
        </p>
      )}
    </>
  );
}

function ProjectOverview({ project }: { project: Project }) {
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

function Destination({ slug, label }: { slug?: string; label: string }) {
  const project = useContext(ProjectContext)!;
  const { profile } = useHumanSession();
  if (slug === "chat" && profile)
    return (
      <Suspense fallback={<EntryStatus title="Opening Chat…" />}>
        <LiveChat
          key={profile.id + "/" + project.id}
          project={workspaceProject(project)}
          viewer={{ id: profile.id, name: profile.name, tone: "teal" }}
        />
      </Suspense>
    );
  if (slug === "documents" && profile)
    return (
      <Suspense fallback={<EntryStatus title="Opening Documents…" />}>
        <LiveDocuments
          key={profile.id + "/" + project.id}
          projectId={project.id}
          viewerId={profile.id}
        />
      </Suspense>
    );
  if (slug === "vault" && profile)
    return (
      <Suspense fallback={<EntryStatus title="Opening Vault…" />}>
        <LiveVault
          key={profile.id + "/" + project.id}
          projectId={project.id}
          projectName={project.name}
          viewerId={profile.id}
        />
      </Suspense>
    );
  if (slug === "canvas" && profile)
    return (
      <Suspense fallback={<EntryStatus title="Opening Canvas…" />}>
        <LiveCanvas
          key={profile.id + "/" + project.id}
          projectId={project.id}
          viewerId={profile.id}
        />
      </Suspense>
    );
  if (slug === "overview") return <ProjectOverview project={project} />;
  if (slug === "tasks") return <LiveTasks />;
  if (slug === "members") return <Members project={project} />;
  if (slug === "settings") return <ProjectSettings project={project} />;
  return (
    <Paper
      as="section"
      edge="cut"
      tilt={false}
      className="workspace-page project-sheet"
    >
      <h1>{label}</h1>
      <p>
        {slug
          ? `${label} is currently unavailable in live projects.`
          : "This workspace page could not be found."}
      </p>
      <Button variant="link" asChild>
        <Link to="../overview">Back to overview</Link>
      </Button>
    </Paper>
  );
}

export const projectRoutes: RouteObject[] = [
  { index: true, Component: ProjectEntry },
  { path: "onboarding", Component: ProjectEntry },
  { path: "onboarding/manage", Component: ManageProjects },
  { path: "join", Component: JoinProject },
  {
    path: "projects/:id",
    Component: WorkspaceGate,
    children: [
      { index: true, element: <Navigate replace to="overview" /> },
      ...workspaceModules.map((module): RouteObject => ({
        path:
          module.slug === "chat"
            ? "chat/:conversationId?/:segment?/:messageId?"
            : module.slug === "documents"
              ? "documents/:documentId?"
              : module.slug === "canvas"
                ? "canvas/:canvasId?"
                : module.slug,
        handle: { workspaceModule: module },
        element: (
          <Destination
            key={module.slug}
            slug={module.slug}
            label={module.label}
          />
        ),
      })),
      {
        path: "tasks/:taskId",
        handle: {
          workspaceModule: workspaceModules.find(
            ({ slug }) => slug === "tasks",
          ),
        },
        Component: LiveTasks,
      },
      { path: "*", element: <Destination label="Page not found" /> },
    ],
  },
  { path: "projects/*", Component: WorkspaceGate },
];
