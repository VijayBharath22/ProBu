import { AgentBadge } from "../agents/agent-badge";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useBlocker, useNavigate, useParams } from "react-router";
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
import type { Scene } from "./scene";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { projectClient, projectKey } from "../projects/api";
import "@xyflow/react/dist/style.css";
import "@fontsource/kalam/latin-400.css";
import "./canvas-poc.css";

type Metadata = {
  id: string;
  title: string;
  visibility: "ai_enabled" | "human_only";
  version: number;
  editorName?: string;
  editorKind?: "human" | "agent";
};
type Detail = { canvas: Metadata; scene: Scene };
const failure = (error: unknown) =>
  typeof error === "object" && error ? Reflect.get(error, "status") : undefined;

export default function LiveCanvas({
  projectId,
  viewerId,
}: {
  projectId: string;
  viewerId: string;
}) {
  const { canvasId } = useParams();
  const root = "/projects/" + projectId + "/canvas",
    api = "/projects/" + projectId + "/canvases";
  return canvasId ? (
    <CanvasDetail
      key={viewerId + "/" + canvasId}
      root={root}
      api={api}
      id={canvasId}
      projectId={projectId}
      viewerId={viewerId}
    />
  ) : (
    <CanvasList
      root={root}
      api={api}
      projectId={projectId}
      viewerId={viewerId}
    />
  );
}
const keys = (projectId: string, viewerId: string) => [
  ...projectKey(projectId),
  "related",
  "canvas",
  viewerId,
];
function CanvasList({
  root,
  api,
  projectId,
  viewerId,
}: {
  root: string;
  api: string;
  projectId: string;
  viewerId: string;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState<Metadata>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: [...keys(projectId, viewerId), "list", q, cursor?.id],
    queryFn: async ({ signal }) =>
      (
        await projectClient.get<Metadata[]>(api, {
          signal,
          params: { q, afterTitle: cursor?.title, afterId: cursor?.id },
        })
      ).data,
  });
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const result = await projectClient.post<{ id: string }>(api, {
        operationId: crypto.randomUUID(),
        title: data.get("title"),
        visibility: data.get("visibility"),
      });
      void navigate(root + "/" + result.data.id);
    } catch {
      setMessage("Could not create a canvas.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="workspace-page project-sheet">
      <h1>Canvas</h1>
      <form className="live-canvas-controls" onSubmit={(e) => void create(e)}>
        <label>
          New canvas <Input name="title" maxLength={160} required />
        </label>
        <label>
          Visibility{" "}
          <select name="visibility">
            <option value="ai_enabled">AI-enabled</option>
            <option value="human_only">Human-only</option>
          </select>
        </label>
        <Button size="sm" type="submit" disabled={busy}>
          Create canvas
        </Button>
      </form>
      <label>
        Search canvases{" "}
        <Input
          value={q}
          maxLength={160}
          onChange={(e) => {
            setQ(e.target.value);
            setCursor(undefined);
          }}
        />
      </label>
      {message && <p role="alert">{message}</p>}
      {query.isPending ? (
        <p>Loading canvases…</p>
      ) : query.isError ? (
        <p role="alert">Canvases unavailable.</p>
      ) : query.data.length ? (
        <ul>
          {query.data.map((c) => (
            <li key={c.id}>
              <Link to={root + "/" + c.id}>{c.title}</Link>
              {c.visibility === "human_only" ? " · Human-only" : ""}
              {c.editorKind === "agent" && (
                <>
                  {" "}
                  <AgentBadge /> {c.editorName}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>No canvases found.</p>
      )}
      {cursor && (
        <Button size="sm" onClick={() => setCursor(undefined)}>
          First page
        </Button>
      )}
      {query.data?.length === 50 && (
        <Button size="sm" onClick={() => setCursor(query.data?.at(-1))}>
          Next page
        </Button>
      )}
    </section>
  );
}
function CanvasDetail({
  root,
  api,
  id,
  projectId,
  viewerId,
}: {
  root: string;
  api: string;
  id: string;
  projectId: string;
  viewerId: string;
}) {
  const query = useQuery({
    queryKey: [...keys(projectId, viewerId), "detail", id],
    queryFn: async ({ signal }) =>
      (await projectClient.get<Detail>(api + "/" + id, { signal })).data,
    refetchInterval: 20000,
    retry: false,
  });
  if (
    query.isError &&
    (failure(query.error) === 404 || failure(query.error) === 401)
  )
    return (
      <p role="alert">
        Canvas unavailable. <Link to={root}>All canvases</Link>
      </p>
    );
  if (!query.data)
    return (
      <p role={query.isError ? "alert" : "status"}>
        {query.isError ? "Canvas unavailable." : "Opening canvas…"}
      </p>
    );
  return (
    <MountedCanvas
      projectId={projectId}
      viewerId={viewerId}
      root={root}
      endpoint={api + "/" + id}
      detail={query.data}
    />
  );
}
function MountedCanvas({
  projectId,
  viewerId,
  root,
  endpoint,
  detail,
}: {
  projectId: string;
  viewerId: string;
  root: string;
  endpoint: string;
  detail: Detail;
}) {
  const navigate = useNavigate(),
    client = useQueryClient();
  const prefix = keys(projectId, viewerId);
  const initial = useRef(detail);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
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
      "/api" + endpoint + "/files",
      async (write) =>
        (
          await projectClient.post<{ revision: number }>(
            endpoint + "/ops",
            write,
          )
        ).data,
      () =>
        void client.invalidateQueries({
          queryKey: [...keys(projectId, viewerId), "detail", data.canvas.id],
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
  async function metadata(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      await projectClient.patch(endpoint, {
        operationId: crypto.randomUUID(),
        version: detail.canvas.version,
        title: data.get("title"),
        visibility: data.get("visibility"),
      });
      await client.invalidateQueries({ queryKey: prefix });
    } catch {
      setMessage(
        "Could not update the canvas. Check the current title and visibility.",
      );
      void client.invalidateQueries({ queryKey: prefix });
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
      void navigate(root);
      void client.invalidateQueries({ queryKey: prefix });
    } catch {
      setMessage("Could not delete the canvas.");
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
  return (
    <section className="live-canvas">
      <div className="live-canvas-controls">
        <Link to={root}>All canvases</Link>
        <h1>{detail.canvas.title}</h1>
        {detail.canvas.editorKind === "agent" && (
          <span>
            <AgentBadge /> Edited by {detail.canvas.editorName}
          </span>
        )}
        <span role="status">
          {uploading
            ? "Uploading image…"
            : {
                saved: "Saved",
                saving: "Saving…",
                conflict: "Change needs review",
                retry: "Save interrupted",
              }[durable]}
        </span>
        <form key={detail.canvas.version} onSubmit={(e) => void metadata(e)}>
          <Input
            aria-label="Canvas title"
            name="title"
            defaultValue={detail.canvas.title}
            maxLength={160}
            required
          />
          <select
            aria-label="Canvas visibility"
            name="visibility"
            defaultValue={detail.canvas.visibility}
          >
            <option value="ai_enabled">AI-enabled</option>
            <option value="human_only">Human-only</option>
          </select>
          <Button size="sm" type="submit" disabled={busy || unsaved}>
            Save details
          </Button>
        </form>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || unsaved}
          onClick={() => setDeleting(true)}
        >
          Delete canvas
        </Button>
      </div>
      {deleting && (
        <div role="alert">
          Delete this canvas for the whole project?{" "}
          <Button
            size="sm"
            variant="destructive"
            disabled={busy || unsaved}
            onClick={() => void remove()}
          >
            Confirm deletion
          </Button>{" "}
          <Button size="sm" onClick={() => setDeleting(false)}>
            Cancel
          </Button>
        </div>
      )}
      {message && <p role="alert">{message}</p>}
      {durable === "conflict" && (
        <p role="alert">
          Your change is still on screen. Reapply it to the current version or
          discard it.{" "}
          <Button
            size="sm"
            disabled={!canReapply}
            onClick={() => resolveCanvas("reapply")}
          >
            Reapply my change
          </Button>{" "}
          <Button size="sm" onClick={() => resolveCanvas("discard")}>
            Discard change
          </Button>
        </p>
      )}
      {durable === "retry" && (
        <p role="alert">
          The server may have saved your change.{" "}
          <Button size="sm" onClick={() => resolveCanvas("retry")}>
            Retry save
          </Button>
        </p>
      )}
      {blocker.state === "blocked" && (
        <p role="alert">
          Leave with an unfinished change?{" "}
          <Button size="sm" onClick={() => blocker.proceed()}>
            Leave canvas
          </Button>{" "}
          <Button size="sm" onClick={() => blocker.reset()}>
            Keep editing
          </Button>
        </p>
      )}
      <div className="live-canvas-stage">
        <ReactFlowProvider>
          <Editor
            live
            uploadImage={(file, point) => void upload(file, point)}
          />
        </ReactFlowProvider>
      </div>
    </section>
  );
}
