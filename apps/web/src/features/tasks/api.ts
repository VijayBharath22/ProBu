import {
  taskBoardSchema,
  taskDetailSchema,
  taskReceiptSchema,
  tasksSummarySchema,
  type TaskFieldsInput,
  type moveTaskSchema,
} from "@probu/contracts";
import type { z } from "zod";
import { projectClient, projectError, projectKey } from "../projects/api";

export const taskQueryKey = (project: string) =>
  [...projectKey(project), "related", "tasks"] as const;
const path = (project: string, task?: string) =>
  `/projects/${encodeURIComponent(project)}/tasks${task ? "/" + encodeURIComponent(task) : ""}`;

export const liveTaskApi = {
  async board(project: string, signal: AbortSignal) {
    return taskBoardSchema.parse(
      (await projectClient.get(path(project), { signal })).data,
    );
  },
  async detail(project: string, task: string, signal: AbortSignal) {
    return taskDetailSchema.parse(
      (await projectClient.get(path(project, task), { signal })).data,
    );
  },
  async summary(project: string, signal: AbortSignal) {
    return tasksSummarySchema.parse(
      (await projectClient.get(path(project) + "/summary", { signal })).data,
    );
  },
  async create(
    project: string,
    payload: TaskFieldsInput & { operationId: string },
  ) {
    return taskReceiptSchema.parse(
      (await projectClient.post(path(project), payload)).data,
    );
  },
  async edit(
    project: string,
    task: string,
    payload: Partial<TaskFieldsInput> & {
      version: number;
      operationId: string;
      subtasks?: { id: string; title: string; done: boolean }[];
    },
  ) {
    return taskReceiptSchema.parse(
      (await projectClient.patch(path(project, task), payload)).data,
    );
  },
  async move(
    project: string,
    task: string,
    payload: z.infer<typeof moveTaskSchema>,
  ) {
    return taskReceiptSchema.parse(
      (await projectClient.patch(path(project, task) + "/position", payload))
        .data,
    );
  },
  async comment(
    project: string,
    task: string,
    payload: { text: string; operationId: string },
  ) {
    return taskReceiptSchema.parse(
      (await projectClient.post(path(project, task) + "/comments", payload))
        .data,
    );
  },
  async release(project: string, task: string) {
    await projectClient.post(path(project, task) + "/release", {});
    return { id: task };
  },
  async remove(
    project: string,
    task: string,
    payload: { version: number; operationId: string },
  ) {
    return taskReceiptSchema.parse(
      (await projectClient.delete(path(project, task), { data: payload })).data,
    );
  },
};
export function taskError(error: unknown) {
  switch (projectError(error)) {
    case "TASK_VERSION_CONFLICT":
      return "This task or board changed. Review the latest changes and try again.";
    case "ASSIGNEE_NOT_CURRENT_MEMBER":
      return "Choose someone who is still a project member.";
    case "INVALID_TASK_INPUT":
      return "Check the task fields and try again.";
    case "TASK_NOT_FOUND":
      return "This task is no longer available.";
    default:
      return "The task change could not be saved. Try again.";
  }
}
