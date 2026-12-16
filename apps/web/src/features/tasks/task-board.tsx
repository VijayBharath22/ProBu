import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  pointerWithin,
  rectIntersection,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { Tape } from "@/components/ui/tape";
import {
  statuses,
  type Task,
  type TaskProject,
  type TaskStatus,
} from "./task-model";
import {
  StatusBadge,
  statusIcons,
  statusLabels,
  TaskAvatar,
  TaskDue,
  TaskLabels,
  TaskPriority,
} from "./task-parts";

type ViewProps = {
  tasks: readonly Task[];
  data: TaskProject;
  href: (id: string) => string;
  move: (id: string, status: TaskStatus) => void;
};

const columnTapes = {
  backlog: "lemon",
  "to do": "sky",
  "in progress": "tangerine",
  "in review": "lemon",
  done: "sky",
} as const;

const keyboardColumns: KeyboardCoordinateGetter = (
  event,
  { currentCoordinates, context },
) => {
  const delta =
    event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
  if (!delta || !context.collisionRect) return;
  const current = context.over?.id ?? context.active?.data.current?.status;
  const index = statuses.findIndex((status) => status === current);
  const next = index < 0 ? undefined : statuses[index + delta];
  const target = next && context.droppableRects.get(next);
  if (!target) return;
  event.preventDefault();
  return {
    x:
      currentCoordinates.x +
      target.left +
      (target.width - context.collisionRect.width) / 2 -
      context.collisionRect.left,
    y: currentCoordinates.y,
  };
};

function Note({
  task,
  data,
  href,
  handle,
}: {
  task: Task;
  data: TaskProject;
  href?: string;
  handle?: React.ReactNode;
}) {
  const done = task.subtasks.filter((item) => item.done).length;
  return (
    <Paper
      as="article"
      stock="slip"
      edge="cut"
      tilt={false}
      className="task-note"
      data-done={task.status === "done"}
    >
      <div className="task-note-head">
        <span className="task-key">{task.id}</span>
        <TaskPriority priority={task.priority} />
        {handle}
      </div>
      <h3>
        {href ? (
          <Link className="task-note-link" to={href} draggable={false}>
            {task.title}
          </Link>
        ) : (
          task.title
        )}
      </h3>
      <TaskLabels labels={task.labels} />
      <div className="task-note-foot">
        <div className="task-note-meta">
          <TaskDue task={task} data={data} />
          {task.comments.length > 0 && (
            <span>
              <Icon name="message-square" size={13} />
              <span className="sr-only">Comments </span>
              {task.comments.length}
            </span>
          )}
          {task.subtasks.length > 0 && (
            <span>
              <Icon name="check" size={13} />
              <span className="sr-only">Subtasks completed </span>
              {done}/{task.subtasks.length}
            </span>
          )}
          {task.blocked && (
            <Badge tone="peach">
              <Icon name="ban" />
              Blocked
            </Badge>
          )}
          {task.resources.length > 0 && !task.subtasks.length && (
            <span>
              <Icon name="link" size={13} />
              <span className="sr-only">Linked resources </span>
              {task.resources.length}
            </span>
          )}
        </div>
        <TaskAvatar data={data} id={task.assignee} />
      </div>
    </Paper>
  );
}

function DraggableNote({
  task,
  data,
  href,
}: {
  task: Task;
  data: TaskProject;
  href: string;
}) {
  const { setNodeRef, setActivatorNodeRef, listeners, attributes, isDragging } =
    useDraggable({ id: task.id, data: { status: task.status } });
  const { onPointerDown, ...handleListeners } = listeners ?? {};
  return (
    <li
      ref={setNodeRef}
      className="task-board-item"
      data-task-id={task.id}
      data-dragging={isDragging}
      onPointerDown={(event) => {
        if (event.pointerType !== "touch") onPointerDown?.(event);
      }}
    >
      <Note
        task={task}
        data={data}
        href={href}
        handle={
          <Button
            ref={setActivatorNodeRef}
            size="icon-xs"
            variant="ghost"
            className="task-drag-handle"
            {...handleListeners}
            {...attributes}
            onPointerDown={(event) => {
              // Touch starts on the grip so swiping the card can scroll the board.
              if (event.pointerType === "touch") onPointerDown?.(event);
            }}
            aria-label={"Drag " + task.title}
          >
            <Icon name="grip-vertical" />
          </Button>
        }
      />
    </li>
  );
}

function Column({
  status,
  tape,
  tasks,
  data,
  href,
  create,
}: {
  status: TaskStatus;
  tape: (typeof columnTapes)[TaskStatus];
  create: (status: TaskStatus, trigger: HTMLElement) => void;
} & Omit<ViewProps, "move">) {
  const { setNodeRef, isOver, active } = useDroppable({ id: status });
  const heading = "task-column-" + status.replaceAll(" ", "-");
  return (
    <Paper
      ref={setNodeRef}
      as="section"
      edge="cut"
      tilt={false}
      rules="ruled"
      className="task-column"
      aria-labelledby={heading}
      data-drop={isOver && active?.data.current?.status !== status}
    >
      <Tape
        kind="masking"
        length={65}
        height={19}
        angle={tape === "tangerine" ? 3 : -3}
        className="task-column-tape"
        data-tone={tape}
      />
      <header className="task-column-head">
        <Icon name={statusIcons[status]} size={16} />
        <h2 id={heading}>{statusLabels[status]}</h2>
        <Badge tone="yellow" className="task-count">
          {tasks.length}
        </Badge>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={(event) => create(status, event.currentTarget)}
          aria-label={"New task in " + statusLabels[status]}
        >
          <Icon name="plus" />
        </Button>
      </header>
      {tasks.length ? (
        <ul className="task-column-notes">
          {tasks.map((task) => (
            <DraggableNote
              key={task.id}
              task={task}
              data={data}
              href={href(task.id)}
            />
          ))}
        </ul>
      ) : (
        <p className="task-column-empty">No tasks</p>
      )}
    </Paper>
  );
}

export function TaskBoard({
  tasks,
  data,
  href,
  move,
  create,
}: ViewProps & { create: (status: TaskStatus, trigger: HTMLElement) => void }) {
  const [activeId, setActiveId] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const [reduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardColumns }),
  );
  const active = tasks.find(({ id }) => id === activeId);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) =>
        args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args)
      }
      accessibility={{
        screenReaderInstructions: {
          draggable:
            "Press Space to pick up a task. Use the left and right arrows to change columns, Space to drop or Escape to cancel.",
        },
      }}
      onDragStart={({ active }) => {
        setAnnouncement("");
        setActiveId(String(active.id));
      }}
      onDragCancel={() => setActiveId(undefined)}
      onDragEnd={({ active, over, activatorEvent }) => {
        setActiveId(undefined);
        const status = statuses.find((item) => item === over?.id);
        const task = tasks.find(({ id }) => id === active.id);
        if (!status || !task || status === task.status) return;
        move(task.id, status);
        setAnnouncement(task.title + " moved to " + statusLabels[status] + ".");
        if (activatorEvent instanceof KeyboardEvent) {
          requestAnimationFrame(() => {
            const handle = [
              ...document.querySelectorAll<HTMLButtonElement>(
                ".task-drag-handle",
              ),
            ].find(
              (button) =>
                button.getAttribute("aria-label") === "Drag " + task.title &&
                button
                  .closest("[data-task-id]")
                  ?.getAttribute("data-task-id") === task.id,
            );
            (handle ?? document.getElementById("task-board-region"))?.focus();
          });
        }
      }}
    >
      <div
        className="task-board-scroll"
        role="region"
        aria-label="Kanban board"
        tabIndex={0}
        id="task-board-region"
      >
        <div className="task-board">
          {statuses.map((status) => (
            <Column
              key={status}
              status={status}
              tape={columnTapes[status]}
              tasks={tasks.filter((task) => task.status === status)}
              data={data}
              href={href}
              create={create}
            />
          ))}
        </div>
      </div>
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {createPortal(
        <DragOverlay
          dropAnimation={reduced ? null : { duration: 160, easing: "ease-out" }}
          className="task-drag-overlay"
        >
          {active && (
            <div className="task-drag-preview" aria-hidden="true">
              <Note
                task={active}
                data={data}
                handle={
                  <span className="task-drag-grip-preview">
                    <Icon name="grip-vertical" size={12} />
                  </span>
                }
              />
            </div>
          )}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}

export function TaskList({ tasks, data, href, move }: ViewProps) {
  return (
    <Paper
      as="section"
      className="task-list"
      edge="cut"
      tilt={false}
      aria-label="Task list"
    >
      <ul>
        {tasks.map((task) => (
          <li key={task.id} data-done={task.status === "done"}>
            <div>
              <span className="task-key">{task.id}</span>
              <Link to={href(task.id)}>{task.title}</Link>
              <TaskLabels labels={task.labels} />
            </div>
            <div className="task-list-meta">
              <StatusBadge status={task.status} />
              {task.blocked && <Badge tone="peach">Blocked</Badge>}
              <TaskPriority priority={task.priority} />
              <TaskDue task={task} data={data} />
              <TaskAvatar data={data} id={task.assignee} named />
            </div>
            <label className="task-list-move">
              <span className="sr-only">Move {task.title}</span>
              <select
                value={task.status}
                onChange={(event) =>
                  move(task.id, event.currentTarget.value as TaskStatus)
                }
              >
                {statuses.map((item) => (
                  <option key={item} value={item}>
                    {statusLabels[item]}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
    </Paper>
  );
}
