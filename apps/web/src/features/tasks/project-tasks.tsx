import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Link,
  useLoaderData,
  useLocation,
  useOutletContext,
  useParams,
  useRevalidator,
  useSearchParams,
} from "react-router";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProjectWorkspaceData } from "../workspace/workspace-model";
import { TaskBoard, TaskList } from "./task-board";
import { TaskDetail } from "./task-detail";
import { TaskForm } from "./task-form";
import {
  priorities,
  statuses,
  taskPath,
  type Task,
  type TaskAnchor,
  type TaskChange,
  type TaskOrderVersion,
  type TaskProject,
  type TaskStatus,
} from "./task-model";
import { statusLabels } from "./task-parts";
import type { TaskPreview } from "./task-preview";
import { projectError } from "../projects/api";
import "./tasks.css";

export function TasksLoading() {
  return (
    <Paper
      as="section"
      edge="cut"
      tilt={false}
      className="workspace-page task-loading"
      aria-busy="true"
    >
      <h1>Loading tasks…</h1>
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="mt-3 h-12 w-full" />
    </Paper>
  );
}

export function TasksError({ retry }: { retry?: () => void } = {}) {
  const { project } = useOutletContext<ProjectWorkspaceData>();
  const revalidator = useRevalidator();
  return (
    <Paper
      as="section"
      edge="cut"
      tilt={false}
      className="workspace-page"
      aria-busy={revalidator.state !== "idle" || undefined}
    >
      <h1>Tasks unavailable</h1>
      <p>
        {retry
          ? "Tasks could not be loaded."
          : "The task preview could not be loaded."}
      </p>
      <div className="workspace-page-note task-form-actions">
        <Button
          size="sm"
          onClick={() => (retry ? retry() : void revalidator.revalidate())}
          disabled={revalidator.state !== "idle"}
        >
          {revalidator.state === "idle" ? "Try again" : "Retrying…"}
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link to={taskPath(project)}>Tasks</Link>
        </Button>
      </div>
    </Paper>
  );
}

export function ProjectTasks({ preview }: { preview: TaskPreview }) {
  const { project } = useOutletContext<ProjectWorkspaceData>();
  const source = useLoaderData() as TaskProject | null;
  const { taskId } = useParams();
  const tasks = useSyncExternalStore(
    preview.subscribe,
    () => preview.get(project.slug) ?? source?.tasks,
  );
  if (!source)
    return (
      <Paper as="section" edge="cut" tilt={false} className="workspace-page">
        <h1>No task preview available</h1>
        <p>{project.name} has no task data to load.</p>
      </Paper>
    );
  return (
    <TaskWorkspace
      key={project.slug}
      source={{ ...source, tasks: tasks ?? source.tasks }}
      commit={(change) => preview.commit(project.slug, source, change)}
      taskId={taskId}
    />
  );
}

export function TaskWorkspace({
  source,
  commit,
  taskId,
  busy = false,
}: {
  source: TaskProject;
  commit: (
    change: TaskChange,
  ) => string | undefined | Promise<string | undefined>;
  taskId?: string;
  busy?: boolean;
}) {
  const { project } = useOutletContext<ProjectWorkspaceData>();
  const location = useLocation();
  const [query, setQuery] = useSearchParams();
  const tasks = source.tasks;
  const [error, setError] = useState("");
  async function perform(change: TaskChange) {
    setError("");
    try {
      await commit(change);
      return true;
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "The task change could not be saved.",
      );
      return false;
    }
  }
  const [localEditor, setEditor] = useState<{
    status: TaskStatus;
    task?: Task;
    path: string;
  }>();
  const fromOverview = !taskId && query.get("new") === "1";
  const editor =
    localEditor ??
    (fromOverview
      ? { status: "to do" as const, path: location.pathname }
      : undefined);
  const [filterOpen, setFilterOpen] = useState(false);
  const [created, setCreated] = useState<string>();
  const trigger = useRef<HTMLElement | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const newTaskButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (taskId) return;
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.key !== "/" ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        target?.closest(
          "input, textarea, select, [contenteditable], [role=dialog]",
        )
      )
        return;
      event.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [taskId]);

  const href = (id?: string) => taskPath(project, id) + location.search;
  const move = (
    id: string,
    status: TaskStatus,
    anchor?: TaskAnchor,
    expected?: TaskOrderVersion,
  ) => {
    if (!busy) void perform({ type: "move", id, status, anchor, expected });
  };
  const open = (
    status: TaskStatus,
    opener: HTMLElement | null,
    task?: Task,
  ) => {
    trigger.current = opener;
    setEditor({ status, task, path: location.pathname });
  };
  const setControl = (key: string, value: string) => {
    const next = new URLSearchParams(query);
    if (value) next.set(key, value);
    else next.delete(key);
    setQuery(next, {
      replace: true,
      preventScrollReset: true,
      flushSync: true,
    });
  };
  const closeEditor = () => {
    setEditor(undefined);
    if (fromOverview) setControl("new", "");
  };
  const task = tasks.find(({ id }) => id === taskId);
  const list = query.get("view") === "list";
  const scope = query.get("scope") ?? "";
  const term = query.get("q") ?? "";
  const statusFilter = query.get("status") ?? "";
  const priorityFilter = query.get("priority") ?? "";
  const assigneeFilter = query.get("assignee") ?? "";
  const filters =
    Number(Boolean(statusFilter)) +
    Number(Boolean(priorityFilter)) +
    Number(Boolean(assigneeFilter));
  const my = tasks.filter(({ assignee }) => assignee === source.viewer).length;
  const blocked = tasks.filter((item) => item.blocked).length;
  const searchTerm = term.trim().toLowerCase();
  const visible = tasks.filter(
    (item) =>
      (scope !== "my" || item.assignee === source.viewer) &&
      (scope !== "blocked" || item.blocked) &&
      (!statusFilter || item.status === statusFilter) &&
      (!priorityFilter || item.priority === priorityFilter) &&
      (!assigneeFilter || (item.assignee || "unassigned") === assigneeFilter) &&
      (!searchTerm ||
        ((item.key ?? item.id) + " " + item.title)
          .toLowerCase()
          .includes(searchTerm)),
  );

  function clearFilters() {
    setQuery(list ? { view: "list" } : {}, { replace: true, flushSync: true });
  }

  if (taskId && !task)
    return (
      <Paper as="section" edge="cut" tilt={false} className="workspace-page">
        <h1>Task not found</h1>
        <p>This task could not be opened in {project.name}.</p>
        <Button
          asChild
          size="sm"
          variant="outline"
          className="workspace-return"
        >
          <Link to={href()}>Back to Tasks</Link>
        </Button>
      </Paper>
    );

  return (
    <>
      {error && (
        <p className="task-error" role="alert">
          {error}
        </p>
      )}
      {task ? (
        <TaskDetail
          key={task.id}
          task={task}
          data={source}
          tasks={tasks}
          project={project}
          href={href}
          canonical={taskPath(project, task.id)}
          edit={(opener) => open(task.status, opener, task)}
          busy={busy}
          remove={
            source.live
              ? () => perform({ type: "remove", id: task.id })
              : undefined
          }
          release={
            source.live
              ? () => perform({ type: "release", id: task.id })
              : undefined
          }
          update={(fields) => {
            if (busy) return;
            if (fields.status) move(task.id, fields.status);
            else void perform({ type: "edit", id: task.id, fields });
          }}
          add={(type, text) => perform({ type, id: task.id, text })}
          toggle={(subtask, done) => {
            if (!busy)
              void perform({ type: "toggle", id: task.id, subtask, done });
          }}
        />
      ) : (
        <div className="task-home">
          <Paper as="header" edge="cut" tilt={false} className="task-toolbar">
            <div className="task-toolbar-heading">
              <p className="workspace-caption">{project.name} / Tasks</p>
              <h1>Tasks</h1>
            </div>
            <div className="task-segment" role="group" aria-label="Task view">
              <Button
                size="sm"
                variant={list ? "outline" : "highlight"}
                aria-pressed={!list}
                onClick={() => setControl("view", "")}
              >
                <Icon name="layout-dashboard" size={15} />
                Board
              </Button>
              <Button
                size="sm"
                variant={list ? "highlight" : "outline"}
                aria-pressed={list}
                onClick={() => setControl("view", "list")}
              >
                <Icon name="list" size={15} />
                List
              </Button>
            </div>
            <div
              className="task-filters"
              role="group"
              aria-label="Task filters"
            >
              <Button
                size="sm"
                variant={!scope ? "highlight" : "outline"}
                aria-pressed={!scope}
                onClick={() => setControl("scope", "")}
              >
                All tasks · {tasks.length}
              </Button>
              <Button
                size="sm"
                variant={scope === "my" ? "highlight" : "outline"}
                aria-pressed={scope === "my"}
                onClick={() => setControl("scope", "my")}
              >
                My tasks · {my}
              </Button>
              <Button
                size="sm"
                variant={scope === "blocked" ? "highlight" : "outline"}
                aria-pressed={scope === "blocked"}
                onClick={() => setControl("scope", "blocked")}
              >
                <Icon name="ban" size={14} />
                Blocked · {blocked}
              </Button>
              <Button
                size="sm"
                variant={filters ? "highlight" : "outline"}
                aria-expanded={filterOpen}
                aria-controls="task-filter-fields"
                onClick={() => setFilterOpen(!filterOpen)}
              >
                <Icon name="sliders-horizontal" size={14} />
                Filter{filters ? " · " + filters : ""}
              </Button>
            </div>
            <div className="task-toolbar-end">
              <div className="task-search">
                <Icon name="search" size={16} />
                <Input
                  ref={search}
                  aria-label="Search tasks"
                  placeholder="Search tasks…"
                  type="search"
                  value={term}
                  onChange={(event) =>
                    setControl("q", event.currentTarget.value)
                  }
                />
              </div>
              <Button
                ref={newTaskButton}
                size="sm"
                onClick={(event) => open("to do", event.currentTarget)}
              >
                <Icon name="plus" size={16} /> New task
              </Button>
            </div>
            <div
              id="task-filter-fields"
              className="task-filter-fields"
              hidden={!filterOpen}
            >
              <label>
                Status
                <select
                  value={statusFilter}
                  onChange={(event) =>
                    setControl("status", event.currentTarget.value)
                  }
                >
                  <option value="">Any status</option>
                  {statuses.map((item) => (
                    <option key={item} value={item}>
                      {statusLabels[item]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select
                  value={priorityFilter}
                  onChange={(event) =>
                    setControl("priority", event.currentTarget.value)
                  }
                >
                  <option value="">Any priority</option>
                  {priorities.map((item) => (
                    <option key={item} value={item}>
                      {item.charAt(0).toUpperCase() + item.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Assignee
                <select
                  value={assigneeFilter}
                  onChange={(event) =>
                    setControl("assignee", event.currentTarget.value)
                  }
                >
                  <option value="">Anyone</option>
                  <option value="unassigned">Unassigned</option>
                  {source.members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button size="sm" variant="ghost" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          </Paper>
          {!visible.length && (
            <Paper edge="cut" tilt={false} className="task-empty" role="status">
              <strong>
                {tasks.length
                  ? "No tasks match these filters."
                  : "No tasks yet."}
              </strong>
              {tasks.length ? (
                <Button size="sm" variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={(event) => open("to do", event.currentTarget)}
                >
                  Create the first task
                </Button>
              )}
            </Paper>
          )}
          {list ? (
            <TaskList tasks={visible} data={source} href={href} move={move} />
          ) : (
            <TaskBoard
              tasks={visible}
              data={source}
              href={href}
              move={move}
              create={(status, opener) => open(status, opener)}
            />
          )}
          {created && (
            <p className="task-created" role="status">
              Task created ·{" "}
              <Link to={href(created)}>
                {tasks.find(({ id }) => id === created)?.key ?? created}
              </Link>
            </p>
          )}
          {!source.live && (
            <p className="task-preview-label">
              Local preview · changes reset on reload
            </p>
          )}
        </div>
      )}
      {editor?.path === location.pathname && (
        <TaskForm
          task={editor.task}
          status={editor.status}
          data={source}
          close={closeEditor}
          restoreFocus={() =>
            (trigger.current ?? newTaskButton.current)?.focus()
          }
          save={async (fields) => {
            if (editor.task) {
              const initial = editor.task;
              const changed = Object.fromEntries(
                Object.entries(fields).filter(
                  ([key, value]) =>
                    JSON.stringify(value) !==
                    JSON.stringify(initial[key as keyof Task]),
                ),
              );
              try {
                if (Object.keys(changed).length)
                  await commit({
                    type: "edit",
                    id: initial.id,
                    fields: changed,
                    version: initial.version,
                  });
              } catch (error) {
                // The next explicit save uses the refreshed version while keeping the original draft and field diff.
                if (
                  error instanceof Error &&
                  projectError(error.cause) === "TASK_VERSION_CONFLICT"
                )
                  setEditor((current) =>
                    current && current.task
                      ? {
                          ...current,
                          task: { ...current.task, version: undefined },
                        }
                      : current,
                  );
                throw error;
              }
            } else setCreated(await commit({ type: "create", fields }));
            closeEditor();
          }}
        />
      )}
    </>
  );
}
