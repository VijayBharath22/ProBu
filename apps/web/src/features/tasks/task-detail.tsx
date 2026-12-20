import { AgentBadge } from "../agents/agent-badge";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Icon, type IconName } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import { Progress } from "@/components/ui/progress";
import { Tape } from "@/components/ui/tape";
import { Textarea } from "@/components/ui/textarea";
import {
  projectPath,
  type WorkspaceProject,
} from "../workspace/workspace-model";
import {
  isOverdue,
  priorities,
  statuses,
  taskDate,
  type Priority,
  type Task,
  type TaskProject,
  type TaskResource,
  type TaskStatus,
} from "./task-model";
import {
  AgentMark,
  StatusBadge,
  statusLabels,
  TaskAvatar,
  TaskDue,
  TaskLabels,
} from "./task-parts";

const resourceIcons: Record<TaskResource["kind"], IconName> = {
  "pull request": "git-branch",
  document: "file-text",
  canvas: "git-branch",
  decision: "bookmark",
  resource: "folder",
  message: "message-square",
};

function ResourcePreview({
  resource,
  project,
  children,
}: {
  resource: TaskResource;
  project: WorkspaceProject;
  children: React.ReactElement;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent edge="cut" tilt={false}>
        <DialogTitle>{resource.title}</DialogTitle>
        <DialogDescription>
          {project.name} · {resource.kind} preview
        </DialogDescription>
        <p>{resource.summary}</p>
        <div className="task-form-actions">
          <DialogClose asChild>
            <Button size="sm" variant="outline">
              Close preview
            </Button>
          </DialogClose>
          {resource.module && (
            <Button size="sm" asChild>
              <Link to={projectPath(project, resource.module)}>
                Open {resource.module}
              </Link>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

type DetailProps = {
  task: Task;
  data: TaskProject;
  tasks: readonly Task[];
  project: WorkspaceProject;
  href: (id?: string) => string;
  canonical: string;
  edit: (trigger: HTMLElement) => void;
  update: (
    fields: Partial<Pick<Task, "status" | "priority" | "assignee">>,
  ) => void;
  add: (type: "comment" | "subtask", text: string) => Promise<boolean>;
  remove?: () => Promise<boolean>;
  release?: () => Promise<boolean>;
  busy?: boolean;
  toggle: (id: string, done: boolean) => void;
};

export function TaskDetail({
  task,
  data,
  tasks,
  project,
  href,
  canonical,
  edit,
  update,
  add,
  toggle,
  remove,
  release,
  busy,
}: DetailProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [addingSubtask, setAddingSubtask] = useState(false);
  const index = tasks.findIndex(({ id }) => id === task.id);
  const previous = tasks[index - 1];
  const next = tasks[index + 1];
  const completed = task.subtasks.filter((item) => item.done).length;
  const context = data.resources.find(({ id }) => id === task.context);
  const resources = data.resources.filter(({ id }) =>
    task.resources.includes(id),
  );
  const reporter = data.members.find(({ id }) => task.reporter === id);
  const memberName = (id: string) =>
    data.members.find((member) => member.id === id)?.name ?? "Project member";

  async function copyLink() {
    const url = new URL(canonical, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Link copied");
    } catch {
      setCopyStatus("Select and copy the task link.");
    }
  }

  async function submit(
    event: FormEvent<HTMLFormElement>,
    type: "comment" | "subtask",
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get("text") ?? "").trim();
    if (!text || busy) return;
    if (!(await add(type, text))) return;
    form.reset();
    if (type === "subtask") {
      setAddingSubtask(false);
      requestAnimationFrame(() =>
        document.getElementById("task-add-subtask")?.focus(),
      );
    }
  }

  return (
    <div className="task-detail-scroll">
      {confirmDelete && remove && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setConfirmDelete(false);
          }}
        >
          <DialogContent edge="cut" tilt={false}>
            <DialogTitle>Delete task?</DialogTitle>
            <DialogDescription>
              {task.title} and its comments will be removed from the board.
            </DialogDescription>
            <div className="task-form-actions">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={async () => {
                  if (await remove()) setConfirmDelete(false);
                }}
              >
                Delete task
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      <Paper
        as="header"
        edge="cut"
        tilt={false}
        className="task-toolbar task-detail-toolbar"
      >
        <Tape
          className="task-toolbar-tape"
          data-tone="sky"
          length={65}
          height={17}
        />
        <Button asChild size="icon-sm" variant="outline">
          <Link to={href()} aria-label="Back to Tasks">
            <Icon name="arrow-left" />
          </Link>
        </Button>
        <div className="task-toolbar-heading">
          <p className="workspace-caption">Tasks / {task.key ?? task.id}</p>
          <p className="task-help">
            Created {taskDate(task.created)} by{" "}
            {task.reporterKind === "agent" ? (
              <>
                {task.reporterName} <AgentBadge />
              </>
            ) : (
              ((task.reporterName ?? reporter?.name)?.split(" ")[0] ??
              "Project member")
            )}
            {task.updated && " · updated " + taskDate(task.updated)}
            {task.updaterKind === "agent" && (
              <>
                {" "}
                by {task.updaterName} <AgentBadge />
              </>
            )}
          </p>
        </div>
        <div className="task-detail-actions">
          <nav aria-label="Adjacent tasks" className="task-adjacent">
            {previous ? (
              <Button asChild size="icon-xs" variant="ghost">
                <Link to={href(previous.id)} aria-label="Previous task">
                  <Icon name="chevron-left" />
                </Link>
              </Button>
            ) : (
              <Button
                size="icon-xs"
                variant="ghost"
                disabled
                aria-label="Previous task"
              >
                <Icon name="chevron-left" />
              </Button>
            )}
            <span className="task-key">
              {index + 1} / {tasks.length}
            </span>
            {next ? (
              <Button asChild size="icon-xs" variant="ghost">
                <Link to={href(next.id)} aria-label="Next task">
                  <Icon name="chevron-right" />
                </Link>
              </Button>
            ) : (
              <Button
                size="icon-xs"
                variant="ghost"
                disabled
                aria-label="Next task"
              >
                <Icon name="chevron-right" />
              </Button>
            )}
          </nav>
          <Button
            size="icon-sm"
            variant="outline"
            onClick={() => void copyLink()}
            aria-label="Copy task link"
            title="Copy task link"
          >
            <Icon name="link" />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            onClick={(event) => edit(event.currentTarget)}
            aria-label="Edit task"
            title="Edit task"
          >
            <Icon name="pencil" />
          </Button>
          {remove && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </Button>
          )}
          <Button
            size="sm"
            variant={
              (task.complete ?? task.status === "done") ? "outline" : "default"
            }
            onClick={() =>
              update({
                status:
                  (task.complete ?? task.status === "done") ? "to do" : "done",
              })
            }
          >
            <Icon name="check" size={15} />
            {(task.complete ?? task.status === "done") ? "Reopen" : "Mark done"}
          </Button>
        </div>
        {copyStatus && (
          <div className="task-copy-feedback" role="status">
            {copyStatus}
            {copyStatus !== "Link copied" && (
              <Input
                aria-label="Task link"
                value={new URL(canonical, window.location.origin).href}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
            )}
          </div>
        )}
      </Paper>
      <div className="task-detail-grid">
        <Paper
          as="article"
          edge="cut"
          tilt={false}
          className="task-detail-main"
          aria-labelledby="task-heading"
        >
          <div className="task-detail-badges">
            <span className="task-key">{task.key ?? task.id}</span>
            <StatusBadge status={task.status} />
            {isOverdue(task, data.date) && (
              <Badge tone="peach">
                <Icon name="calendar" />
                Overdue · {taskDate(task.due)}
              </Badge>
            )}
            {task.blocked && (
              <Badge tone="peach">
                <Icon name="ban" />
                Blocked
              </Badge>
            )}
          </div>
          <h1 id="task-heading">{task.title}</h1>
          <p className="task-description">
            {task.description || "No description yet."}
          </p>
          {task.blocked && task.blocker && (
            <p className="task-blocker">
              <strong>Blocker</strong> {task.blocker}
            </p>
          )}
          <section
            className="task-detail-section"
            aria-labelledby="task-subtasks"
          >
            <header>
              <h2 id="task-subtasks">Subtasks</h2>
              <span className="task-key">
                {completed} / {task.subtasks.length}
              </span>
              {task.subtasks.length > 0 && (
                <Progress
                  className="task-progress"
                  size="sm"
                  tone="green"
                  value={completed}
                  max={task.subtasks.length}
                  aria-label="Subtask completion"
                />
              )}
            </header>
            <ul className="task-subtasks">
              {task.subtasks.map((item) => (
                <li key={item.id} data-done={item.done}>
                  <label>
                    <Checkbox
                      checked={item.done}
                      onCheckedChange={(value) =>
                        toggle(item.id, value === true)
                      }
                    />
                    <span>{item.title}</span>
                  </label>
                  {item.assignee && (
                    <TaskAvatar data={data} id={item.assignee} />
                  )}
                </li>
              ))}
            </ul>
            {addingSubtask ? (
              <form
                className="task-inline-form"
                onSubmit={(event) => void submit(event, "subtask")}
              >
                <Input
                  name="text"
                  aria-label="Subtask title"
                  placeholder="Subtask title"
                  required
                  autoFocus
                  maxLength={120}
                />
                <Button type="submit" size="sm">
                  Add
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setAddingSubtask(false);
                    requestAnimationFrame(() =>
                      document.getElementById("task-add-subtask")?.focus(),
                    );
                  }}
                >
                  Cancel
                </Button>
              </form>
            ) : (
              <Button
                id="task-add-subtask"
                variant="ghost"
                size="sm"
                onClick={() => setAddingSubtask(true)}
              >
                <Icon name="plus" size={15} /> Add subtask
              </Button>
            )}
          </section>
          {context && (
            <Paper
              as="aside"
              stock="sticky-yellow"
              edge="cut"
              tilt={false}
              className="task-context"
            >
              <Tape
                className="task-column-tape"
                data-tone="tangerine"
                length={54}
                height={17}
              />
              <p className="workspace-caption">
                <Icon name="message-square" size={14} /> Why this task exists ·{" "}
                {context.title}
              </p>
              <div>
                <p>{context.summary}</p>
                <ResourcePreview resource={context} project={project}>
                  <Button size="sm" variant="outline">
                    View message
                  </Button>
                </ResourcePreview>
              </div>
            </Paper>
          )}
          <section
            className="task-detail-section"
            aria-labelledby="task-comments"
          >
            <header>
              <h2 id="task-comments">Comments</h2>
              <span className="task-key">{task.comments.length}</span>
            </header>
            {task.comments.length ? (
              <ul className="task-comment-list">
                {task.comments.map((comment) => (
                  <li key={comment.id}>
                    <TaskAvatar data={data} id={comment.actor} />
                    <div>
                      <strong>
                        {comment.kind === "agent"
                          ? comment.name
                          : (comment.name ?? memberName(comment.actor)).split(
                              " ",
                            )[0]}
                      </strong>{" "}
                      {comment.kind === "agent" && <AgentBadge />}
                      <time className="task-key" dateTime={comment.date}>
                        {taskDate(comment.date)}
                      </time>
                      <p>{comment.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="task-help">No comments yet.</p>
            )}
            <form
              className="task-comment-form"
              onSubmit={(event) => void submit(event, "comment")}
            >
              <TaskAvatar data={data} id={data.viewer} />
              <div>
                <Textarea
                  name="text"
                  aria-label="Write a comment"
                  placeholder="Write a comment…"
                  rows={1}
                  required
                  maxLength={2000}
                />
                <Button type="submit" size="sm">
                  Comment
                </Button>
              </div>
            </form>
          </section>
          <section
            className="task-detail-section"
            aria-labelledby="task-activity"
          >
            <header>
              <h2 id="task-activity">Activity</h2>
            </header>
            {task.activity.length ? (
              <ul className="task-activity-list">
                {[...task.activity].reverse().map((item) => (
                  <li key={item.id}>
                    <Icon name="clock" size={14} />
                    <p>
                      <strong>
                        {item.kind === "agent"
                          ? item.name
                          : (item.name ?? memberName(item.actor)).split(" ")[0]}
                      </strong>{" "}
                      {item.kind === "agent" && (
                        <>
                          <AgentBadge />{" "}
                        </>
                      )}
                      {item.text}
                    </p>
                    <time className="task-key" dateTime={item.date}>
                      {taskDate(item.date)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="task-help">No activity yet.</p>
            )}
          </section>
        </Paper>
        <aside className="task-detail-side" aria-label="Task information">
          <Paper
            as="section"
            edge="cut"
            tilt={false}
            tape="top"
            className="task-detail-aside"
          >
            <h2 className="workspace-caption">Details</h2>
            <dl className="task-properties">
              <div>
                <dt>
                  <label htmlFor="task-detail-status">Status</label>
                </dt>
                <dd>
                  <select
                    id="task-detail-status"
                    data-status={task.status}
                    value={task.status}
                    onChange={(event) =>
                      update({
                        status: event.currentTarget.value as TaskStatus,
                      })
                    }
                  >
                    {statuses.map((status) => (
                      <option key={status} value={status}>
                        {statusLabels[status]}
                      </option>
                    ))}
                  </select>
                </dd>
              </div>
              <div>
                <dt>
                  <label htmlFor="task-detail-assignee">Assignee</label>
                </dt>
                <dd>
                  <TaskAvatar data={data} id={task.assignee} />
                  <select
                    id="task-detail-assignee"
                    value={task.assignee}
                    onChange={(event) =>
                      update({ assignee: event.currentTarget.value })
                    }
                  >
                    <option value="">Unassigned</option>
                    {data.members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </dd>
              </div>
              <div>
                <dt>
                  <label htmlFor="task-detail-priority">Priority</label>
                </dt>
                <dd>
                  <select
                    id="task-detail-priority"
                    data-priority={task.priority}
                    value={task.priority}
                    onChange={(event) =>
                      update({
                        priority: event.currentTarget.value as Priority,
                      })
                    }
                  >
                    {priorities.map((priority) => (
                      <option key={priority} value={priority}>
                        {priority.charAt(0).toUpperCase() + priority.slice(1)}
                      </option>
                    ))}
                  </select>
                </dd>
              </div>
              <div>
                <dt>Due date</dt>
                <dd>
                  {task.due ? (
                    <TaskDue task={task} data={data} />
                  ) : (
                    "No due date"
                  )}
                </dd>
              </div>
              <div>
                <dt>Labels</dt>
                <dd>
                  {task.labels.length ? (
                    <TaskLabels labels={task.labels} />
                  ) : (
                    "None"
                  )}
                </dd>
              </div>
              {task.activeClaim && (
                <div>
                  <dt>Claim</dt>
                  <dd>
                    <div className="task-claim">
                      <AgentMark name={task.activeClaim.name} />
                      <p className="task-help">
                        Until{" "}
                        {new Date(task.activeClaim.expiresAt).toLocaleString()}
                      </p>
                      {task.activeClaim.note && <p>{task.activeClaim.note}</p>}
                      {release && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => void release()}
                        >
                          Release claim
                        </Button>
                      )}
                    </div>
                  </dd>
                </div>
              )}
              <div>
                <dt>Reporter</dt>
                <dd>
                  {reporter ? (
                    <TaskAvatar data={data} id={task.reporter} named />
                  ) : (
                    <>
                      {task.reporterName ?? "Project member"}{" "}
                      {task.reporterKind === "agent" && <AgentBadge />}
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>
                  <time dateTime={task.created}>
                    {taskDate(task.created, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </time>
                </dd>
              </div>
            </dl>
          </Paper>
          {(!data.live || resources.length > 0) && (
            <Paper
              as="section"
              edge="cut"
              tilt={false}
              fastener="clip"
              className="task-detail-aside"
            >
              <h2 className="workspace-caption">Linked</h2>
              {resources.length ? (
                <ul className="task-resource-list">
                  {resources.map((resource) => (
                    <li key={resource.id}>
                      <ResourcePreview resource={resource} project={project}>
                        <button type="button">
                          <Icon name={resourceIcons[resource.kind]} size={18} />
                          <span>
                            <strong>{resource.title}</strong>
                            <small>{resource.summary}</small>
                          </span>
                        </button>
                      </ResourcePreview>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="task-help">No linked resources yet.</p>
              )}
            </Paper>
          )}
        </aside>
      </div>
      {!data.live && (
        <p className="task-preview-label">
          Local preview · changes reset on reload
        </p>
      )}
    </div>
  );
}
