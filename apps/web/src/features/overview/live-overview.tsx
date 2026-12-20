import { useQuery } from "@tanstack/react-query";
import type { Project } from "@probu/contracts";
import { Button } from "@/components/ui/button";
import { Paper } from "@/components/ui/paper";
import { Skeleton } from "@/components/ui/skeleton";
import { useHumanSession } from "../auth/session-context";
import { liveChatApi, chatOverviewKey } from "../chat/api";
import { projectApi, projectKey } from "../projects/api";
import { workspaceProject } from "../projects/workspace-project";
import { liveView } from "./overview-adapters";
import { overviewApi, overviewKey } from "./overview-api";
import { OverviewView } from "./project-overview";

export function ProjectOverview({ project }: { project: Project }) {
  const { profile } = useHumanSession();
  const overview = useQuery({
    queryKey: overviewKey(project.id),
    queryFn: ({ signal }) => overviewApi.read(project.id, signal),
  });
  const chat = useQuery({
    queryKey: chatOverviewKey(project.id),
    queryFn: ({ signal }) => liveChatApi.overview(project.id, signal),
  });
  const members = useQuery({
    queryKey: [...projectKey(project.id), "related", "members"],
    queryFn: ({ signal }) => projectApi.members(project.id, signal),
  });

  if (overview.isPending)
    return (
      <div className="overview-scroll" aria-busy="true">
        <p className="sr-only" role="status">
          Loading overview…
        </p>
        <div className="overview-layout">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="mt-4 h-80 w-full" />
        </div>
      </div>
    );
  if (overview.isError)
    return (
      <div className="overview-scroll">
        <Paper as="section" edge="cut" tilt={false} className="workspace-page">
          <h1>Overview unavailable</h1>
          <p>The overview could not be loaded.</p>
          <Button variant="outline" onClick={() => void overview.refetch()}>
            Try again
          </Button>
        </Paper>
      </div>
    );

  const data = liveView({
    overview: overview.data,
    conversations: chat.data ?? [],
    members: members.data ?? [],
    project: workspaceProject(project),
  });
  return (
    <OverviewView
      data={data}
      project={workspaceProject(project)}
      viewerName={profile?.name ?? "there"}
    />
  );
}
