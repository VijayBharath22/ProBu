import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@probu/contracts";
import { useHumanSession } from "../auth/session-context";
import { liveChatApi, chatOverviewKey } from "../chat/api";
import { projectError } from "../projects/api";
import { workspaceProject } from "../projects/workspace-project";
import { liveTaskApi, taskError, taskQueryKey } from "../tasks/api";
import { liveView } from "./overview-adapters";
import { overviewApi, overviewKey } from "./overview-api";
import type { OverviewTask } from "./overview-model";
import { OverviewNotice, OverviewView } from "./project-overview";

export function ProjectOverview({ project }: { project: Project }) {
  return <LiveNotebook key={project.id} project={project} />;
}

function LiveNotebook({ project }: { project: Project }) {
  const { profile } = useHumanSession();
  const query = useQueryClient();
  const overview = useQuery({
    queryKey: overviewKey(project.id),
    queryFn: ({ signal }) => overviewApi.read(project.id, signal),
  });
  const chat = useQuery({
    queryKey: chatOverviewKey(project.id),
    queryFn: ({ signal }) => liveChatApi.overview(project.id, signal),
  });
  const pending = useRef(false);
  const retry = useRef<{ key: string; operationId: string } | undefined>(
    undefined,
  );
  const completion = useMutation({
    mutationFn: async ({
      task,
      revision,
    }: {
      task: OverviewTask & { version: number };
      revision: number;
    }) => {
      const key = `${task.id}:${task.version}:${revision}`;
      const operationId =
        retry.current?.key === key
          ? retry.current.operationId
          : crypto.randomUUID();
      retry.current = { key, operationId };
      try {
        await liveTaskApi.move(project.id, task.id, {
          version: task.version,
          revision,
          status: "done",
          anchor: null,
          operationId,
        });
        retry.current = undefined;
      } catch (error) {
        if (projectError(error)) retry.current = undefined;
        throw error;
      } finally {
        await Promise.all([
          query.invalidateQueries({ queryKey: overviewKey(project.id) }),
          query.invalidateQueries({ queryKey: taskQueryKey(project.id) }),
        ]);
        pending.current = false;
      }
      return task.title;
    },
  });

  if (overview.isPending) return <OverviewNotice busy />;
  if (overview.isError)
    return <OverviewNotice unavailable retry={() => void overview.refetch()} />;

  const workspace = workspaceProject(project);
  const data = liveView({
    overview: overview.data,
    conversations: chat.isError ? [] : (chat.data ?? []),
    project: workspace,
  });

  return (
    <OverviewView
      data={data}
      project={workspace}
      viewerName={profile?.name ?? "there"}
      chatPending={chat.isPending}
      chatFailure={
        chat.isError ? { retry: () => void chat.refetch() } : undefined
      }
      completeTask={(task) => {
        if (pending.current || !task.version) return;
        pending.current = true;
        completion.mutate({
          task: { ...task, version: task.version },
          revision: overview.data.tasks.revision,
        });
      }}
      pendingTask={
        completion.isPending ? completion.variables?.task.id : undefined
      }
      completionMessage={
        completion.isSuccess ? `${completion.data} marked done.` : undefined
      }
      completionError={
        completion.isError ? taskError(completion.error) : undefined
      }
    />
  );
}
