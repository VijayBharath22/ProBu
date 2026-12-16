import {
  priorities,
  statuses,
  type Task,
  type TaskFields,
  type TaskProject,
  type TaskStatus,
} from "./task-model";

type Change =
  | { type: "create"; fields: TaskFields }
  | { type: "edit"; id: string; fields: TaskFields }
  | { type: "move"; id: string; status: TaskStatus }
  | { type: "comment" | "subtask"; id: string; text: string }
  | { type: "toggle"; id: string; subtask: string; done: boolean };

export function createTaskPreview() {
  const projects = new Map<string, readonly Task[]>();
  const listeners = new Set<() => void>();

  function commit(
    slug: string,
    data: TaskProject,
    change: Change,
  ): string | undefined {
    const tasks = projects.get(slug) ?? data.tasks;
    const date = new Date().toISOString();
    const entry = (text: string) => ({
      id: crypto.randomUUID(),
      actor: data.viewer,
      text,
      date,
    });
    let updated: Task;

    if (change.type === "create") {
      const fields = checkedFields(change.fields, data);
      const next =
        Math.max(
          0,
          ...tasks.map((task) => Number(task.id.split("-").at(-1)) || 0),
        ) + 1;
      const id = data.prefix + "-" + String(next).padStart(3, "0");
      updated = {
        ...fields,
        id,
        created: date,
        reporter: data.viewer,
        subtasks: [],
        comments: [],
        activity: [entry("created this task")],
        resources: [],
      };
      projects.set(slug, [...tasks, updated]);
    } else {
      const task = tasks.find(({ id }) => id === change.id);
      if (!task) return;
      let summary: string;
      switch (change.type) {
        case "edit": {
          const fields = checkedFields(change.fields, data);
          updated = { ...task, ...fields };
          summary =
            fields.status === task.status
              ? "edited task details"
              : "edited task details and moved it to " + fields.status;
          break;
        }
        case "move":
          if (
            task.status === change.status ||
            !statuses.includes(change.status)
          )
            return;
          updated = { ...task, status: change.status };
          summary = "moved this task to " + change.status;
          break;
        case "comment":
          if (!change.text.trim()) return;
          updated = {
            ...task,
            comments: [...task.comments, entry(change.text.trim())],
          };
          summary = "added a comment";
          break;
        case "subtask":
          if (!change.text.trim()) return;
          updated = {
            ...task,
            subtasks: [
              ...task.subtasks,
              {
                id: crypto.randomUUID(),
                title: change.text.trim(),
                done: false,
              },
            ],
          };
          summary = "added a subtask";
          break;
        case "toggle": {
          const subtask = task.subtasks.find(({ id }) => id === change.subtask);
          if (!subtask || subtask.done === change.done) return;
          updated = {
            ...task,
            subtasks: task.subtasks.map((item) =>
              item === subtask ? { ...item, done: change.done } : item,
            ),
          };
          summary = (change.done ? "completed " : "reopened ") + subtask.title;
          break;
        }
      }
      updated = {
        ...updated,
        updated: date,
        activity: [...task.activity, entry(summary)],
      };
      projects.set(
        slug,
        tasks.map((item) => (item === task ? updated : item)),
      );
    }

    listeners.forEach((listener) => listener());
    return updated.id;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get(slug: string) {
      return projects.get(slug);
    },
    commit,
  };
}

function checkedFields(fields: TaskFields, data: TaskProject): TaskFields {
  const title = fields.title.trim();
  if (!title) throw new Error("Enter a task title.");
  if (
    !statuses.includes(fields.status) ||
    !priorities.includes(fields.priority)
  )
    throw new Error("Choose a valid status and priority.");
  if (fields.assignee && !data.members.some(({ id }) => id === fields.assignee))
    throw new Error("Choose an assignee from this project.");
  if (
    fields.due &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(fields.due) ||
      Number.isNaN(Date.parse(fields.due)))
  )
    throw new Error("Enter a valid due date.");
  return {
    title,
    description: fields.description.trim(),
    status: fields.status,
    priority: fields.priority,
    assignee: fields.assignee,
    due: fields.due,
    labels: [
      ...new Set(fields.labels.map((label) => label.trim()).filter(Boolean)),
    ],
    blocked: fields.blocked,
    blocker: fields.blocked ? fields.blocker.trim() : "",
  };
}

export type TaskPreview = ReturnType<typeof createTaskPreview>;
