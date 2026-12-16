import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  blankTask,
  priorities,
  statuses,
  type Task,
  type TaskFields,
  type TaskProject,
  type TaskStatus,
} from "./task-model";
import { statusLabels } from "./task-parts";

export function TaskForm({
  task,
  status,
  data,
  close,
  save,
  restoreFocus,
}: {
  task?: Task;
  status: TaskStatus;
  data: TaskProject;
  close: () => void;
  save: (fields: TaskFields) => void;
  restoreFocus: () => void;
}) {
  const current = task ?? blankTask(status);
  const [blocked, setBlocked] = useState(current.blocked);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "");
    try {
      save({
        title: read("title"),
        description: read("description"),
        status: read("status") as TaskStatus,
        priority: read("priority") as TaskFields["priority"],
        assignee: read("assignee"),
        due: read("due"),
        labels: read("labels").split(","),
        blocked,
        blocker: read("blocker"),
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The preview update could not be saved.",
      );
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="task-dialog"
        edge="cut"
        tilt={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <DialogTitle>{task ? "Edit task" : "New task"}</DialogTitle>
        <DialogDescription>
          Preview changes reset when you reload.
        </DialogDescription>
        <form className="task-form" onSubmit={submit}>
          <label className="task-span">
            Title
            <Input
              name="title"
              required
              maxLength={120}
              defaultValue={current.title}
            />
          </label>
          <label className="task-span">
            Description
            <Textarea
              name="description"
              rows={3}
              defaultValue={current.description}
            />
          </label>
          <label>
            Status
            <select name="status" defaultValue={current.status}>
              {statuses.map((item) => (
                <option key={item} value={item}>
                  {statusLabels[item]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select name="priority" defaultValue={current.priority}>
              {priorities.map((item) => (
                <option key={item} value={item}>
                  {item.charAt(0).toUpperCase() + item.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Assignee
            <select name="assignee" defaultValue={current.assignee}>
              <option value="">Unassigned</option>
              {data.members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Due date
            <Input name="due" type="date" defaultValue={current.due} />
          </label>
          <label className="task-span">
            Labels{" "}
            <span className="task-help">Separate labels with commas</span>
            <Input name="labels" defaultValue={current.labels.join(", ")} />
          </label>
          <label className="task-span task-form-check">
            <Checkbox
              checked={blocked}
              onCheckedChange={(value) => setBlocked(value === true)}
            />{" "}
            Blocked
          </label>
          {blocked && (
            <label className="task-span">
              Blocker
              <Input name="blocker" defaultValue={current.blocker} />
            </label>
          )}
          {error && (
            <p className="task-span task-error" role="alert">
              {error}
            </p>
          )}
          <div className="task-span task-form-actions">
            <DialogClose asChild>
              <Button variant="outline" size="sm">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" size="sm">
              {task ? "Save changes" : "Create task"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
