import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useOutletContext, useParams } from "react-router";
import {
  projectIdSchema,
  type TaskBoardData,
  type TaskCard,
} from "@probu/contracts";
import { overviewKey } from "../overview/overview-api";
import { projectApi, projectError, projectKey } from "../projects/api";
import type { ProjectWorkspaceData } from "../workspace/workspace-model";
import { liveTaskApi, taskError, taskQueryKey } from "./api";
import { TaskWorkspace, TasksLoading, TasksError } from "./project-tasks";
import {
  taskPath,
  type Task,
  type TaskChange,
  type TaskFields,
} from "./task-model";

export function LiveTasks() {
  const { project } = useOutletContext<ProjectWorkspaceData>();
  const { taskId } = useParams();
  const navigate = useNavigate();
  const query = useQueryClient();
  const id = project.slug;
  const prefix = taskQueryKey(id);
  const board = useQuery({
    queryKey: [...prefix, "board"],
    queryFn: ({ signal }) => liveTaskApi.board(id, signal),
  });
  const members = useQuery({
    queryKey: [...projectKey(id), "related", "members"],
    queryFn: ({ signal }) => projectApi.members(id, signal),
  });
  const detail = useQuery({
    queryKey: [...prefix, "detail", taskId],
    queryFn: ({ signal }) => liveTaskApi.detail(id, taskId!, signal),
    enabled: projectIdSchema.safeParse(taskId).success,
    retry: (count, error) =>
      projectError(error) !== "TASK_NOT_FOUND" && count < 1,
  });
  const [pendingMove, setPendingMove] =
    useState<Extract<TaskChange, { type: "move" }>>();
  const busy = useRef(false);
  const retry = useRef<
    { fingerprint: string; send: () => Promise<{ id: string }> } | undefined
  >(undefined);

  function request(change: TaskChange) {
    const source = board.data!;
    const current =
      change.type === "create"
        ? undefined
        : detail.data?.id === change.id
          ? detail.data
          : source.tasks.find(({ id }) => id === change.id);
    const operationId = crypto.randomUUID();
    const version = current?.version ?? 0;
    const fields = (input: Partial<TaskFields>) => ({
      ...input,
      ...(input.assignee !== undefined && {
        assignee: input.assignee || null,
      }),
      ...(input.due !== undefined && { due: input.due || null }),
      ...(input.labels && {
        labels: input.labels.map((label) => label.trim()).filter(Boolean),
      }),
    });
    switch (change.type) {
      case "create":
        return () =>
          liveTaskApi.create(id, {
            ...change.fields,
            assignee: change.fields.assignee || null,
            due: change.fields.due || null,
            labels: change.fields.labels
              .map((label) => label.trim())
              .filter(Boolean),
            operationId,
          });
      case "edit":
        return () =>
          liveTaskApi.edit(id, change.id, {
            ...fields(change.fields),
            version: change.version ?? version,
            operationId,
          });
      case "move":
        return () =>
          liveTaskApi.move(id, change.id, {
            version: change.expected?.version ?? version,
            revision: change.expected?.revision ?? source.revision,
            status: change.status,
            anchor: change.anchor ?? null,
            operationId,
          });
      case "comment":
        return () =>
          liveTaskApi.comment(id, change.id, {
            text: change.text,
            operationId,
          });
      case "subtask": {
        const subtasks = [
          ...(current?.subtasks ?? []),
          { id: operationId, title: change.text, done: false },
        ];
        return () =>
          liveTaskApi.edit(id, change.id, {
            subtasks,
            version,
            operationId,
          });
      }
      case "toggle": {
        const subtasks = current?.subtasks.map((item) =>
          item.id === change.subtask ? { ...item, done: change.done } : item,
        );
        return () =>
          liveTaskApi.edit(id, change.id, {
            subtasks,
            version,
            operationId,
          });
      }
      case "release":
        return () => liveTaskApi.release(id, change.id);
      case "remove":
        return () =>
          liveTaskApi.remove(id, change.id, { version, operationId });
    }
  }

  const mutation = useMutation({
    mutationFn: (send: () => Promise<{ id: string }>) => send(),
  });

  async function commit(change: TaskChange) {
    if (busy.current) throw new Error("A task change is still saving.");
    busy.current = true;
    if (change.type === "move") setPendingMove(change);
    try {
      const fingerprint = JSON.stringify(change);
      const send =
        retry.current?.fingerprint === fingerprint
          ? retry.current.send
          : request(change);
      retry.current = { fingerprint, send };
      const result = await mutation.mutateAsync(send);
      retry.current = undefined;
      if (change.type === "remove")
        void navigate(taskPath(project), { replace: true });
      await Promise.all([
        query.invalidateQueries({ queryKey: prefix }),
        query.invalidateQueries({ queryKey: overviewKey(id) }),
      ]);
      return result.id;
    } catch (error) {
      const code = projectError(error);
      if (code) retry.current = undefined;
      await query.invalidateQueries({ queryKey: prefix });
      throw new Error(taskError(error), { cause: error });
    } finally {
      busy.current = false;
      setPendingMove(undefined);
    }
  }

  const unavailable =
    board.isError ||
    members.isError ||
    (detail.isError && projectError(detail.error) !== "TASK_NOT_FOUND");
  if (unavailable && (!board.data || !members.data || detail.isError))
    return (
      <TasksError
        retry={() => {
          void board.refetch();
          void members.refetch();
          if (taskId && projectIdSchema.safeParse(taskId).success)
            void detail.refetch();
        }}
      />
    );
  if (
    !board.data ||
    !members.data ||
    (taskId &&
      detail.fetchStatus === "fetching" &&
      !detail.data &&
      !detail.isError)
  )
    return <TasksLoading />;

  const taskCards = pendingMove
    ? optimisticMove(board.data, pendingMove)
    : board.data.tasks;
  const asTask = (card: TaskCard): Task => ({
    ...card,
    assignee: card.assignee ?? "",
    due: card.due ?? "",
    comments: [],
    activity: [],
    resources: [],
  });
  const available = detail.isError
    ? taskCards.filter(({ id }) => id !== taskId)
    : taskCards;
  const tasks = available.map((card) =>
    detail.data?.id === card.id
      ? {
          ...asTask(detail.data),
          status: card.status,
          complete: card.complete,
          comments: detail.data.comments,
          activity: detail.data.activity,
        }
      : asTask(card),
  );
  const tones = ["teal", "lemon", "tomato", "grape"] as const;
  return (
    <TaskWorkspace
      source={{
        live: true,
        revision: board.data.revision,
        labels: board.data.labels,
        tasks,
        members: members.data.map((member, index) => ({
          ...member,
          tone: tones[index % tones.length]!,
        })),
        date: new Date().toISOString().slice(0, 10),
        prefix: "TASK",
        viewer: board.data.viewer,
        resources: [],
      }}
      taskId={taskId}
      commit={commit}
      busy={mutation.isPending || Boolean(pendingMove)}
    />
  );
}

function optimisticMove(
  board: TaskBoardData,
  change: Extract<TaskChange, { type: "move" }>,
) {
  const moving = board.tasks.find(({ id }) => id === change.id);
  if (!moving) return board.tasks;
  const next = board.tasks.filter(({ id }) => id !== change.id);
  const anchor =
    change.anchor && next.findIndex(({ id }) => id === change.anchor?.id);
  const index =
    typeof anchor === "number" && anchor >= 0
      ? anchor + Number(change.anchor?.side === "after")
      : next.map(({ status }) => status).lastIndexOf(change.status) + 1;
  next.splice(index, 0, {
    ...moving,
    status: change.status,
    complete: change.status === "done",
  });
  return next;
}
