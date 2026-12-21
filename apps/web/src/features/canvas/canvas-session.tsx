import { apiUrl } from "@/lib/api";
import { AgentBadge } from "../agents/agent-badge";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { Link, useBlocker, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactFlowProvider } from "@xyflow/react";
import { uploadStatus } from "@probu/contracts";
import Editor from "./editor";
import { view } from "./actions";
import {
  commit,
  paste as pasteElements,
  connectCanvas,
  getState,
  receiveCanvas,
  receiveIdleCanvas,
  resolveCanvas,
  useCanvas,
} from "./store";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { projectClient } from "../projects/api";
import {
  canvasKeys,
  failureStatus,
  type CanvasVisibility,
  type Detail,
} from "./canvas-data";

export function CanvasDetail({
  root,
  api,
  id,
  projectId,
  viewerId,
  controlsHost,
  onMissing,
}: {
  root: string;
  api: string;
  id: string;
  projectId: string;
  viewerId: string;
  controlsHost: HTMLElement | null;
  onMissing: () => void;
}) {
  const query = useQuery({
    queryKey: [...canvasKeys(projectId, viewerId), "detail", id],
    queryFn: async ({ signal }) =>
      (await projectClient.get<Detail>(api + "/" + id, { signal })).data,
    refetchInterval: 20000,
    retry: false,
  });
  const missing =
    query.isError &&
    (failureStatus(query.error) === 404 || failureStatus(query.error) === 401);
  useEffect(() => {
    if (missing) onMissing();
  }, [missing, onMissing]);
  if (missing)
    return (
      <div className="canvas-stage-note" role="alert">
        <Icon name="circle-alert" size={20} />
        <p>
          This canvas is unavailable. It may have been deleted or made private.
        </p>
        <Button asChild size="sm">
          <Link to={root}>Open another canvas</Link>
        </Button>
      </div>
    );
  if (!query.data)
    return (
      <div
        className="canvas-stage-note"
        role={query.isError ? "alert" : "status"}
      >
        <p>{query.isError ? "Canvas unavailable." : "Opening canvas…"}</p>
        {query.isError && (
          <Button size="sm" onClick={() => void query.refetch()}>
            Try again
          </Button>
        )}
      </div>
    );
  return (
    <MountedCanvas
      projectId={projectId}
      viewerId={viewerId}
      root={root}
      endpoint={api + "/" + id}
      detail={query.data}
      controlsHost={controlsHost}
    />
  );
}

const statusText = {
  saved: "Saved",
  saving: "Saving…",
  conflict: "Needs review",
  retry: "Save interrupted",
} as const;

function MountedCanvas({
  projectId,
  viewerId,
  root,
  endpoint,
  detail,
  controlsHost,
}: {
  projectId: string;
  viewerId: string;
  root: string;
  endpoint: string;
  detail: Detail;
  controlsHost: HTMLElement | null;
}) {
  const navigate = useNavigate(),
    client = useQueryClient();
  const prefix = canvasKeys(projectId, viewerId);
  const initial = useRef(detail);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const [uploading, setUploading] = useState(false);
  const active = useRef<AbortController | null>(null);
  const durable = useCanvas((s) => s.durable);
  const canReapply = useCanvas((s) => s.canReapply);
  const editing = useCanvas((s) => s.editing);
  const unsaved = durable !== "saved" || uploading || editing !== null;
  const blocker = useBlocker(unsaved);
  useLayoutEffect(() => {
    const data = initial.current;
    return connectCanvas(
      data.scene,
      data.canvas.title,
      apiUrl(`/api${endpoint}/files`),
      async (write) =>
        (
          await projectClient.post<{ revision: number }>(
            endpoint + "/ops",
            write,
          )
        ).data,
      () =>
        void client.invalidateQueries({
          queryKey: [
            ...canvasKeys(projectId, viewerId),
            "detail",
            data.canvas.id,
          ],
        }),
    );
  }, [client, endpoint, projectId, viewerId]);
  useLayoutEffect(
    () => receiveCanvas(detail.scene, detail.canvas.title),
    [detail],
  );
  useEffect(() => {
    if (!editing) receiveIdleCanvas();
  }, [editing]);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!unsaved) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  async function patch(title: string, visibility: CanvasVisibility) {
    setBusy(true);
    setMessage("");
    try {
      await projectClient.patch(endpoint, {
        operationId: crypto.randomUUID(),
        version: detail.canvas.version,
        title,
        visibility,
      });
      await client.invalidateQueries({ queryKey: prefix });
      return true;
    } catch {
      setMessage(
        "Could not update the canvas. Someone may have changed it. Try again.",
      );
      void client.invalidateQueries({ queryKey: prefix });
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await projectClient.delete(endpoint, {
        data: {
          operationId: crypto.randomUUID(),
          version: detail.canvas.version,
        },
      });
      setDialog(null);
      await client.invalidateQueries({ queryKey: prefix });
      void navigate(root);
    } catch {
      setMessage("Could not delete the canvas.");
      setDialog(null);
      setBusy(false);
      void client.invalidateQueries({ queryKey: prefix });
    }
  }
  async function upload(file: File, point = view.center()) {
    if (active.current || getState().durable !== "saved") return;
    const controller = new AbortController();
    active.current = controller;
    setUploading(true);
    setMessage("");
    const { signal } = controller;
    let fileId: string | undefined;
    try {
      const reservation = uploadStatus.parse(
        (
          await projectClient.post(
            endpoint + "/files",
            {
              uploadId: crypto.randomUUID(),
              filename: file.name || "Screenshot.png",
              sizeBytes: file.size,
              contentType: file.type,
            },
            { signal },
          )
        ).data,
      );
      fileId = reservation.id;
      const status = uploadStatus.parse(
        (
          await projectClient.put(
            endpoint + "/files/" + fileId + "/content",
            file,
            { signal, headers: { "Content-Type": "application/octet-stream" } },
          )
        ).data,
      );
      if (status.state !== "ready" || signal.aborted) return;
      const result = commit(
        [
          {
            op: "add",
            el: {
              kind: "image",
              fileId,
              x: point.x - 130,
              y: point.y - 90,
              w: 260,
              h: 180,
            },
          },
        ],
        { select: "created" },
      );
      if (!result.ok) throw Error(result.message);
      fileId = undefined;
    } catch {
      if (!signal.aborted) {
        setMessage(
          "Image could not be inserted. Use a supported image and try again.",
        );
        if (fileId)
          void projectClient
            .delete(endpoint + "/files/" + fileId)
            .catch(() => undefined);
      }
    } finally {
      if (!signal.aborted) setUploading(false);
      active.current = null;
    }
  }
  function paste(e: ClipboardEvent) {
    const target = e.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.closest("input,textarea"))
    )
      return;
    const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
      f.type.startsWith("image/"),
    );
    if (file) {
      e.preventDefault();
      void upload(file);
    } else if (getState().clipboard) {
      e.preventDefault();
      pasteElements();
    }
  }
  const onPaste = useRef(paste);
  useLayoutEffect(() => {
    onPaste.current = paste;
  });
  useEffect(() => {
    const listener = (e: ClipboardEvent) => onPaste.current(e);
    window.addEventListener("paste", listener);
    return () => window.removeEventListener("paste", listener);
  }, []);

  const state = uploading ? "saving" : durable;
  const label = uploading ? "Uploading image…" : statusText[durable];
  const locked = busy || unsaved;
  const controls = (
    <>
      <span
        className="canvas-status"
        role="status"
        data-state={state}
        title={label}
      >
        <span className="canvas-status-dot" aria-hidden="true" />
        <span className="canvas-status-text">{label}</span>
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="canvas-bar-button"
            aria-label={`Canvas options for ${detail.canvas.title}`}
          >
            <Icon name="ellipsis" size={18} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="canvas-options-menu">
          <DropdownMenuLabel className="canvas-options-label">
            <span>{detail.canvas.title}</span>
            {detail.canvas.editorKind === "agent" && (
              <span className="canvas-options-agent">
                <AgentBadge /> Edited by {detail.canvas.editorName}
              </span>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={locked}
            onSelect={() => setDialog("rename")}
          >
            <Icon name="pencil" size={16} />
            Rename…
          </DropdownMenuItem>
          <DropdownMenuLabel className="canvas-options-heading">
            Who can read it
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={detail.canvas.visibility}
            onValueChange={(value) =>
              void patch(detail.canvas.title, value as CanvasVisibility)
            }
          >
            <DropdownMenuRadioItem value="ai_enabled" disabled={locked}>
              AI-enabled
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="human_only" disabled={locked}>
              Human-only
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={locked}
            onSelect={() => setDialog("delete")}
          >
            <Icon name="trash" size={16} />
            Delete canvas…
          </DropdownMenuItem>
          {unsaved && (
            <p className="canvas-options-hint">
              Available once your changes are saved.
            </p>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
  return (
    <div className="canvas-session">
      {controlsHost && createPortal(controls, controlsHost)}
      <div className="canvas-notices">
        {message && (
          <p role="alert" className="canvas-notice" data-tone="danger">
            {message}
            <Button size="xs" variant="ghost" onClick={() => setMessage("")}>
              Dismiss
            </Button>
          </p>
        )}
        {durable === "conflict" && (
          <p role="alert" className="canvas-notice" data-tone="warn">
            Your change is still on screen. Reapply it to the current version or
            discard it.
            <span className="canvas-notice-actions">
              <Button
                size="xs"
                disabled={!canReapply}
                onClick={() => resolveCanvas("reapply")}
              >
                Reapply my change
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => resolveCanvas("discard")}
              >
                Discard change
              </Button>
            </span>
          </p>
        )}
        {durable === "retry" && (
          <p role="alert" className="canvas-notice" data-tone="warn">
            The server may have saved your change.
            <span className="canvas-notice-actions">
              <Button size="xs" onClick={() => resolveCanvas("retry")}>
                Retry save
              </Button>
            </span>
          </p>
        )}
        {blocker.state === "blocked" && (
          <p role="alert" className="canvas-notice" data-tone="warn">
            Leave with an unfinished change?
            <span className="canvas-notice-actions">
              <Button size="xs" onClick={() => blocker.proceed()}>
                Leave canvas
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => blocker.reset()}
              >
                Keep editing
              </Button>
            </span>
          </p>
        )}
      </div>
      <div className="live-canvas-stage">
        <ReactFlowProvider>
          <Editor
            live
            uploadImage={(file, point) => void upload(file, point)}
          />
        </ReactFlowProvider>
      </div>
      {dialog === "rename" && (
        <RenameDialog
          title={detail.canvas.title}
          busy={busy}
          close={() => setDialog(null)}
          save={async (title) => {
            if (await patch(title, detail.canvas.visibility)) setDialog(null);
          }}
        />
      )}
      {dialog === "delete" && (
        <Dialog open onOpenChange={(open) => !open && setDialog(null)}>
          <DialogContent className="canvas-dialog">
            <DialogHeader>
              <DialogTitle>Delete this canvas?</DialogTitle>
              <DialogDescription>
                “{detail.canvas.title}” will be removed for the whole project.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </DialogClose>
              <Button
                variant="destructive"
                disabled={busy || unsaved}
                onClick={() => void remove()}
              >
                Confirm deletion
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function RenameDialog({
  title,
  busy,
  close,
  save,
}: {
  title: string;
  busy: boolean;
  close: () => void;
  save: (title: string) => Promise<void>;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = String(new FormData(event.currentTarget).get("title")).trim();
    if (next && next !== title) void save(next);
    else close();
  }
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="canvas-dialog">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Rename canvas</DialogTitle>
            <DialogDescription>
              Everyone in the project sees the new name.
            </DialogDescription>
          </DialogHeader>
          <label className="canvas-field">
            <span>Name</span>
            <Input
              name="title"
              defaultValue={title}
              maxLength={160}
              required
              autoFocus
            />
          </label>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={busy}>
              Save name
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
