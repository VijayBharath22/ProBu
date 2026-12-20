import { ProjectChat, ChatLoading, ChatError } from "../chat/project-chat";
import type { DocumentsPreviewSource } from "../documents/documents-source";
import type { ChatSource } from "../chat/chat-model";
import { createChatPreview, type ChatPreview } from "../chat/chat-preview";
import {
  Link,
  redirect,
  useOutletContext,
  useLoaderData,
  type RouteObject,
} from "react-router";
import { Button } from "@/components/ui/button";
import { Paper } from "@/components/ui/paper";
import { OverviewNotice, ProjectOverview } from "../overview/project-overview";
import type { OverviewSource } from "../overview/overview-model";
import { ProjectTasks, TasksError, TasksLoading } from "../tasks/project-tasks";
import { createTaskPreview } from "../tasks/task-preview";
import type { TaskSource } from "../tasks/task-model";
import { useState } from "react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { WorkspaceLayout } from "./workspace-layout";
import {
  projectPath,
  workspaceModules,
  type ProjectWorkspaceData,
  type WorkspaceModule,
  type WorkspaceSource,
} from "./workspace-model";

function Destination({ module }: { module?: WorkspaceModule }) {
  const { project, profile } = useOutletContext<ProjectWorkspaceData>();

  return (
    <Paper as="section" edge="cut" tilt={false} className="workspace-page">
      <p className="workspace-caption">{module ? project.name : "ProBu"}</p>
      <h1>{module?.label ?? "Account"}</h1>
      <p className="workspace-page-note">
        {module
          ? `The ${module.label.toLowerCase()} page is still in development.`
          : `Profile for ${profile.name}. Account settings are still in development.`}
      </p>
    </Paper>
  );
}

function WorkspaceNotice({
  title,
  detail,
  back,
}: {
  title: string;
  detail?: string;
  back?: string;
}) {
  return (
    <Paper as="section" edge="cut" tilt={false} className="workspace-page">
      <h1>{title}</h1>
      {detail && <p>{detail}</p>}
      {back && (
        <Button
          asChild
          variant="outline"
          size="sm"
          className="workspace-return"
        >
          <Link to={back}>
            {back === "/dev/workspace"
              ? "Back to workspace"
              : "Back to overview"}
          </Link>
        </Button>
      )}
    </Paper>
  );
}

function MissingModule() {
  const { project } = useOutletContext<ProjectWorkspaceData>();
  return (
    <WorkspaceNotice
      title="Page not found"
      detail="This workspace page could not be found."
      back={projectPath(project)}
    />
  );
}

function EntryNotice({
  title,
  detail,
  back,
}: {
  title: string;
  detail?: string;
  back?: string;
}) {
  return (
    <main className="workspace-entry">
      <WorkspaceNotice title={title} detail={detail} back={back} />
    </main>
  );
}

function PreviewLogout() {
  const [selected, setSelected] = useState(false);

  return (
    <>
      <DropdownMenuItem
        variant="destructive"
        onSelect={(event) => {
          event.preventDefault();
          setSelected(true);
        }}
      >
        <Icon name="log-out" />
        Log out
      </DropdownMenuItem>
      {selected && (
        <p className="workspace-account-feedback" role="status">
          The preview has no active session.
        </p>
      )}
    </>
  );
}

function ProjectRoute() {
  const data = useLoaderData() as ProjectWorkspaceData | null;

  return data ? (
    <WorkspaceLayout
      data={data}
      accountAction={<PreviewLogout />}
      previewLoading={{ chat: <ChatLoading />, tasks: <TasksLoading /> }}
    />
  ) : (
    <EntryNotice
      title="Project not found"
      detail="This project could not be opened."
      back="/dev/workspace"
    />
  );
}

export function createWorkspaceRoutes(
  loadWorkspace: WorkspaceSource,
  loadOverview: OverviewSource,
  loadTasks: TaskSource,
  loadChat: ChatSource,
  loadDocuments: DocumentsPreviewSource,
): RouteObject[] {
  const chats = new Map<string, ChatPreview>();
  const taskPreview = createTaskPreview();
  return [
    {
      index: true,
      loader: async ({ request }) => {
        const { projects } = await loadWorkspace(request);
        return projects[0] ? redirect(projectPath(projects[0])) : null;
      },
      element: (
        <EntryNotice
          title="No projects yet"
          detail="Your workspace will appear here when a project is available."
        />
      ),
      errorElement: (
        <EntryNotice
          title="Workspace unavailable"
          detail="The project list could not be loaded. Refresh to try again."
        />
      ),
    },
    {
      path: "projects/:projectSlug",
      loader: async ({ params, request }) => {
        const workspace = await loadWorkspace(request);
        const project = workspace.projects.find(
          ({ slug }) => slug === params.projectSlug,
        );
        return project ? { ...workspace, project } : null;
      },
      HydrateFallback: () => <EntryNotice title="Opening workspace…" />,
      Component: ProjectRoute,
      errorElement: (
        <EntryNotice
          title="Workspace unavailable"
          detail="The project could not be loaded."
          back="/dev/workspace"
        />
      ),
      children: [
        { index: true, loader: () => redirect("overview") },
        ...workspaceModules.map((module): RouteObject => ({
          path:
            module.slug === "tasks"
              ? "tasks/:taskId?"
              : module.slug === "chat"
                ? "chat/:conversationId?/:segment?/:messageId?"
                : module.slug === "documents"
                  ? "documents/:documentId?"
                  : module.slug,
          handle: { workspaceModule: module },
          ...(module.slug === "members"
            ? {
                lazy: async () => ({
                  Component: (await import("../agents/agent-preview"))
                    .AgentPreview,
                }),
              }
            : {}),
          ...(module.slug === "overview"
            ? {
                loader: ({ params, request }) =>
                  params.projectSlug
                    ? loadOverview(params.projectSlug, request)
                    : null,
                Component: ProjectOverview,
                errorElement: <OverviewNotice unavailable />,
              }
            : module.slug === "tasks"
              ? {
                  loader: ({ params, request }) =>
                    params.projectSlug
                      ? loadTasks(params.projectSlug, request)
                      : null,
                  shouldRevalidate: ({
                    currentParams,
                    nextParams,
                    currentUrl,
                    nextUrl,
                    defaultShouldRevalidate,
                  }) =>
                    currentParams.projectSlug !== nextParams.projectSlug ||
                    (currentUrl.href === nextUrl.href &&
                      defaultShouldRevalidate),
                  HydrateFallback: TasksLoading,
                  element: <ProjectTasks preview={taskPreview} />,
                  errorElement: <TasksError />,
                }
              : module.slug === "chat"
                ? {
                    loader: async ({ params, request }) => {
                      const slug = params.projectSlug!;
                      const cached = chats.get(slug);
                      if (cached) return cached;
                      const data = await loadChat(slug, request);
                      if (!data || request.signal.aborted) return null;
                      const preview = createChatPreview(data);
                      chats.set(slug, preview);
                      return preview;
                    },
                    shouldRevalidate: ({
                      currentParams,
                      nextParams,
                      currentUrl,
                      nextUrl,
                    }) =>
                      currentParams.projectSlug !== nextParams.projectSlug ||
                      currentUrl.href === nextUrl.href,
                    Component: ProjectChat,
                    HydrateFallback: ChatLoading,
                    errorElement: <ChatError />,
                  }
                : module.slug === "documents"
                  ? {
                      loader: ({ params }) =>
                        loadDocuments(params.projectSlug!),
                      lazy: async () => ({
                        Component: (
                          await import("../documents/documents-preview")
                        ).DocumentsPreview,
                      }),
                      HydrateFallback: () => (
                        <p role="status">Opening Documents…</p>
                      ),
                    }
                  : module.slug === "vault"
                    ? {
                        lazy: async () => ({
                          Component: (await import("../vault/vault-preview"))
                            .VaultPreview,
                        }),
                        HydrateFallback: () => (
                          <p role="status">Opening Vault…</p>
                        ),
                        errorElement: (
                          <WorkspaceNotice
                            title="Vault unavailable"
                            detail="Refresh to try again."
                          />
                        ),
                      }
                    : {
                        ...(module.slug === "members"
                          ? {}
                          : { element: <Destination module={module} /> }),
                      }),
        })),
        { path: "account", element: <Destination /> },
        { path: "*", Component: MissingModule },
      ],
    },
    {
      path: "*",
      element: <EntryNotice title="Page not found" back="/dev/workspace" />,
    },
  ];
}
