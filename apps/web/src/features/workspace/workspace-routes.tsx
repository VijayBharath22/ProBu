import {
  Link,
  redirect,
  useOutletContext,
  useLoaderData,
  type RouteObject,
} from "react-router";
import { Button } from "@/components/ui/button";
import { Paper } from "@/components/ui/paper";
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
  const isOverview = module?.slug === "overview";

  return (
    <Paper as="section" edge="cut" tilt={false} className="workspace-page">
      <p className="workspace-caption">{module ? project.name : "ProBu"}</p>
      <h1>{module?.label ?? "Account"}</h1>
      {isOverview && <p>{project.description}</p>}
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
            {back === "/" ? "Back to workspace" : "Back to overview"}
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

function ProjectRoute() {
  const data = useLoaderData() as ProjectWorkspaceData | null;

  return data ? (
    <WorkspaceLayout data={data} />
  ) : (
    <EntryNotice
      title="Project not found"
      detail="This project could not be opened."
      back="/"
    />
  );
}

export function createWorkspaceRoutes(
  loadWorkspace: WorkspaceSource,
): RouteObject[] {
  return [
    {
      path: "/",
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
      path: "/projects/:projectSlug",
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
          back="/"
        />
      ),
      children: [
        { index: true, loader: () => redirect("overview") },
        ...workspaceModules.map((module) => ({
          path: module.slug,
          handle: { workspaceModule: module },
          element: <Destination module={module} />,
        })),
        { path: "account", element: <Destination /> },
        { path: "*", Component: MissingModule },
      ],
    },
    { path: "*", element: <EntryNotice title="Page not found" back="/" /> },
  ];
}
