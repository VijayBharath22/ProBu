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
  save: (fields: TaskFields) => void | Promise<void>;
  restoreFocus: () => void;
}) {
  const current = task ?? blankTask(status);
  const [blocked, setBlocked] = useState(current.blocked);
  const [error, setError] = useState("");

  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "");
    try {
      await save({
        title: read("title"),
        description: read("description"),
        status: read("status") as TaskStatus,
        priority: read("priority") as TaskFields["priority"],
        assignee: read("assignee"),
        due: read("due"),
        labels: read("labels")
          .split(",")
          .map((label) => label.trim())
          .filter(Boolean),
        blocked,
        blocker: read("blocker"),
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The task update could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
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
          {data.live
            ? "Set the task details for this project."
            : "Preview changes reset when you reload."}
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
            {data.labels?.length ? (
              <span className="task-help">
                Project labels · {data.labels.join(", ")}
              </span>
            ) : null}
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
              <Button variant="outline" size="sm" disabled={saving}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Saving…" : task ? "Save changes" : "Create task"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
