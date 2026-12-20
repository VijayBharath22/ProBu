import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AgentBadge } from "../agents/agent-badge";
import { projectClient } from "../projects/api";
import { useImmersiveNavigation } from "../workspace/immersive-nav";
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
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  canvasApi,
  canvasKeys,
  canvasRoot,
  readLastCanvas,
  rememberCanvas,
  useCanvasList,
  type CanvasVisibility,
  type Metadata,
} from "./canvas-data";
import { CanvasDetail } from "./canvas-session";
import "@xyflow/react/dist/style.css";
import "@fontsource/kalam/latin-400.css";
import "./canvas-poc.css";
import "./canvas-workspace.css";

const narrow = () => window.matchMedia("(width < 48rem)").matches;

export default function CanvasWorkspace({
  projectId,
  viewerId,
}: {
  projectId: string;
  viewerId: string;
}) {
  const { canvasId } = useParams();
  const navigate = useNavigate();
  const root = canvasRoot(projectId);
  const list = useCanvasList(projectId, viewerId);
  const canvases = useMemo(() => list.data ?? [], [list.data]);
  const [explorer, setExplorer] = useState(false);
  const [creating, setCreating] = useState(false);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const explorerToggle = useRef<HTMLButtonElement>(null);
  const known = canvasId ? canvases.some((c) => c.id === canvasId) : false;

  // /canvas opens the last canvas this human used, else the first one.
  useEffect(() => {
    if (canvasId || !list.data) return;
    const last = readLastCanvas(projectId, viewerId);
    const target = list.data.find((c) => c.id === last) ?? list.data[0];
    if (target) void navigate(root + "/" + target.id, { replace: true });
  }, [canvasId, list.data, navigate, projectId, root, viewerId]);

  useEffect(() => {
    if (canvasId && known) rememberCanvas(projectId, viewerId, canvasId);
  }, [canvasId, known, projectId, viewerId]);

  const forgetMissing = useCallback(() => {
    if (readLastCanvas(projectId, viewerId) === canvasId)
      rememberCanvas(projectId, viewerId, null);
  }, [canvasId, projectId, viewerId]);

  const empty = list.isSuccess && canvases.length === 0 && !canvasId;
  return (
    <section className="canvas-workspace" data-explorer={explorer}>
      <CanvasBar
        root={root}
        canvases={canvases}
        activeId={canvasId}
        loading={list.isPending}
        explorer={explorer}
        toggleExplorer={() => setExplorer((open) => !open)}
        toggleRef={explorerToggle}
        create={() => setCreating(true)}
        setHost={setHost}
      />
      <div className="canvas-body">
        {explorer && (
          <>
            <button
              type="button"
              className="canvas-explorer-scrim"
              aria-label="Close canvas explorer"
              tabIndex={-1}
              onClick={() => setExplorer(false)}
            />
            <CanvasExplorer
              root={root}
              canvases={canvases}
              activeId={canvasId}
              onPick={() => narrow() && setExplorer(false)}
              close={() => {
                setExplorer(false);
                explorerToggle.current?.focus();
              }}
            />
          </>
        )}
        <div className="canvas-main">
          {canvasId ? (
            <CanvasDetail
              key={viewerId + "/" + canvasId}
              root={root}
              api={canvasApi(projectId)}
              id={canvasId}
              projectId={projectId}
              viewerId={viewerId}
              controlsHost={host}
              onMissing={forgetMissing}
            />
          ) : list.isError ? (
            <div className="canvas-stage-note" role="alert">
              <Icon name="circle-alert" size={20} />
              <p>Canvases could not be loaded.</p>
              <Button size="sm" onClick={() => void list.refetch()}>
                Try again
              </Button>
            </div>
          ) : empty ? (
            <EmptyCanvases create={() => setCreating(true)} />
          ) : (
            <div className="canvas-stage-note" role="status">
              <p>Opening canvas…</p>
            </div>
          )}
        </div>
      </div>
      {creating && (
        <NewCanvasDialog
          projectId={projectId}
          viewerId={viewerId}
          root={root}
          close={() => setCreating(false)}
        />
      )}
    </section>
  );
}

function CanvasBar({
  root,
  canvases,
  activeId,
  loading,
  explorer,
  toggleExplorer,
  toggleRef,
  create,
  setHost,
}: {
  root: string;
  canvases: Metadata[];
  activeId?: string;
  loading: boolean;
  explorer: boolean;
  toggleExplorer: () => void;
  toggleRef: React.RefObject<HTMLButtonElement | null>;
  create: () => void;
  setHost: (element: HTMLElement | null) => void;
}) {
  const navigation = useImmersiveNavigation();
  const scroller = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft > 2,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
    });
  }, []);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure, canvases.length]);
  useEffect(() => {
    const active = scroller.current?.querySelector<HTMLElement>(
      '[aria-current="page"]',
    );
    active?.scrollIntoView({ block: "nearest", inline: "nearest" });
    measure();
  }, [activeId, canvases, measure]);

  function scrollBy(direction: -1 | 1) {
    const el = scroller.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(120, el.clientWidth * 0.6),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }
  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const links = Array.from(
      event.currentTarget.querySelectorAll<HTMLAnchorElement>("a"),
    );
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? links.length - 1
          : (at + (event.key === "ArrowRight" ? 1 : -1) + links.length) %
            links.length;
    links[next]?.focus();
  }

  return (
    <header className="canvas-bar">
      {navigation?.available && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="canvas-bar-button canvas-bar-nav"
          aria-label="Open workspace navigation"
          title="Workspace navigation (or move the pointer to the left edge)"
          onClick={navigation.open}
        >
          <Icon name="book-open" size={20} />
        </Button>
      )}
      <Button
        ref={toggleRef}
        variant="ghost"
        size="icon-sm"
        className="canvas-bar-button"
        aria-label={explorer ? "Close canvas explorer" : "Open canvas explorer"}
        aria-expanded={explorer}
        title="Canvas explorer"
        data-active={explorer || undefined}
        onClick={toggleExplorer}
      >
        <Icon
          name={explorer ? "panel-left-close" : "panel-left-open"}
          size={18}
        />
      </Button>
      <span className="canvas-bar-divider" aria-hidden="true" />
      <div
        className="canvas-tabs"
        data-start={edges.start || undefined}
        data-end={edges.end || undefined}
      >
        {edges.start && (
          <button
            type="button"
            className="canvas-tabs-arrow"
            data-side="start"
            aria-label="Scroll canvases left"
            tabIndex={-1}
            onClick={() => scrollBy(-1)}
          >
            <Icon name="chevron-left" size={16} />
          </button>
        )}
        <nav aria-label="Open canvas" className="canvas-tabs-nav">
          <ul
            ref={scroller}
            className="canvas-tabs-list"
            onScroll={measure}
            onKeyDown={onKeyDown}
          >
            {canvases.map((canvas) => {
              const current = canvas.id === activeId;
              return (
                <li key={canvas.id} className="canvas-tab-item">
                  <Link
                    to={root + "/" + canvas.id}
                    className="canvas-tab"
                    aria-current={current ? "page" : undefined}
                    tabIndex={
                      current || (!activeId && canvas === canvases[0]) ? 0 : -1
                    }
                    title={canvas.title}
                  >
                    {canvas.visibility === "human_only" && (
                      <Icon
                        name="lock"
                        size={13}
                        aria-label="Human-only"
                        className="canvas-tab-lock"
                      />
                    )}
                    <span className="canvas-tab-title">{canvas.title}</span>
                  </Link>
                </li>
              );
            })}
            {loading && (
              <li
                className="canvas-tab-item canvas-tab-loading"
                aria-hidden="true"
              />
            )}
          </ul>
        </nav>
        {edges.end && (
          <button
            type="button"
            className="canvas-tabs-arrow"
            data-side="end"
            aria-label="Scroll canvases right"
            tabIndex={-1}
            onClick={() => scrollBy(1)}
          >
            <Icon name="chevron-right" size={16} />
          </button>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="canvas-bar-button canvas-bar-plus"
        aria-label="New canvas"
        title="New canvas"
        onClick={create}
      >
        <Icon name="plus" size={18} />
      </Button>
      <div className="canvas-bar-actions" ref={setHost} />
    </header>
  );
}

function CanvasExplorer({
  root,
  canvases,
  activeId,
  onPick,
  close,
}: {
  root: string;
  canvases: Metadata[];
  activeId?: string;
  onPick: () => void;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const shown = canvases.filter((c) =>
    c.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <Paper
      as="aside"
      edge="cut"
      tilt={false}
      shadow="none"
      className="canvas-explorer"
      aria-label="Canvas explorer"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}
    >
      <div className="canvas-explorer-head">
        <h2>Canvases</h2>
        <span className="canvas-explorer-count">{canvases.length}</span>
      </div>
      <label className="canvas-explorer-search">
        <Icon name="search" size={15} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search canvases"
          aria-label="Search canvases"
          maxLength={160}
        />
      </label>
      <ul className="canvas-explorer-list">
        {shown.map((canvas) => (
          <li key={canvas.id}>
            <Link
              to={root + "/" + canvas.id}
              className="canvas-explorer-row"
              aria-current={canvas.id === activeId ? "page" : undefined}
              onClick={onPick}
              title={canvas.title}
            >
              <span className="canvas-explorer-title">{canvas.title}</span>
              {canvas.visibility === "human_only" && (
                <Icon name="lock" size={13} aria-label="Human-only" />
              )}
              {canvas.editorKind === "agent" && <AgentBadge />}
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && (
        <p className="canvas-explorer-empty">
          {canvases.length
            ? "No canvas matches that search."
            : "No canvases yet."}
        </p>
      )}
    </Paper>
  );
}

function EmptyCanvases({ create }: { create: () => void }) {
  return (
    <div className="canvas-empty">
      <Paper
        as="div"
        edge="cut"
        tape="top"
        tilt={0.6}
        className="canvas-empty-sheet"
      >
        <Icon name="git-branch" size={34} />
        <h1>Draw the system.</h1>
        <p>
          Canvases hold architecture diagrams, database sketches and flows the
          whole team (and its agents) can edit together.
        </p>
        <Button onClick={create}>
          <Icon name="plus" size={16} />
          Create the first canvas
        </Button>
      </Paper>
    </div>
  );
}

function NewCanvasDialog({
  projectId,
  viewerId,
  root,
  close,
}: {
  projectId: string;
  viewerId: string;
  root: string;
  close: () => void;
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [visibility, setVisibility] = useState<CanvasVisibility>("ai_enabled");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A retry of the same request reuses one operation id so the server can
  // recognise it; changed input gets a fresh id.
  const attempt = useRef<{ id: string; key: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title")).trim();
    if (!title) return;
    const key = title + "\u0000" + visibility;
    if (attempt.current?.key !== key)
      attempt.current = { id: crypto.randomUUID(), key };
    setBusy(true);
    setError("");
    try {
      const { data } = await projectClient.post<{ id: string }>(
        canvasApi(projectId),
        { operationId: attempt.current.id, title, visibility },
      );
      await client.invalidateQueries({
        queryKey: canvasKeys(projectId, viewerId),
      });
      close();
      void navigate(root + "/" + data.id);
    } catch {
      setError(
        "Could not create the canvas. Check your connection and try again.",
      );
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="canvas-dialog">
        <form onSubmit={(event) => void submit(event)}>
          <DialogHeader>
            <DialogTitle>New canvas</DialogTitle>
            <DialogDescription>
              Give it a name and choose who can read it.
            </DialogDescription>
          </DialogHeader>
          <label className="canvas-field">
            <span>Name</span>
            <Input
              name="title"
              maxLength={160}
              required
              autoFocus
              placeholder="e.g. Sync architecture"
            />
          </label>
          <RadioGroup
            value={visibility}
            onValueChange={(value) => setVisibility(value as CanvasVisibility)}
            className="canvas-visibility"
            aria-label="Visibility"
          >
            <label className="canvas-choice">
              <RadioGroupItem value="ai_enabled" />
              <span>
                <strong>AI-enabled</strong>
                <small>Project agents can read and edit it.</small>
              </span>
            </label>
            <label className="canvas-choice">
              <RadioGroupItem value="human_only" />
              <span>
                <strong>Human-only</strong>
                <small>Hidden from every agent and from AI features.</small>
              </span>
            </label>
          </RadioGroup>
          {error && (
            <p role="alert" className="canvas-dialog-error">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={busy}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create canvas"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
