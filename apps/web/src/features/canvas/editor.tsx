import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  type Connection,
  type Edge,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { centerInside, startEdit, view } from "./actions";
import {
  ContextBar,
  Hud,
  Picker,
  PenPalette,
  ShortcutsModal,
  ToastView,
  ToolBar,
  TopBar,
  ZoomBar,
} from "./chrome";
import { ConnectionLine, edgeTypes } from "./edge";
import { installDebugApi } from "./bench";
import { useShortcuts, GRID } from "./keys";
import { nodeTypes, tableDisplayHeight, type CNode } from "./nodes";
import {
  isEdge,
  isNode,
  stableParentsFirst,
  type NodeEl,
  type Op,
  type Port,
  type Scene,
} from "./scene";
import { sceneList } from "./scenes";
import {
  beginGesture,
  commit,
  connect,
  endGesture,
  getState,
  loadScene,
  reparent,
  select,
  setState,
  setTool,
  useCanvas,
  type RendererKey,
} from "./store";
import { ToolLayer } from "./tools";
import type { FontKey } from "./registry";

// ---- scene -> React Flow, with identity caching so a drag frame only rebuilds what changed ------
function useRfNodes(scene: Scene, selection: string[]): CNode[] {
  const cache = useRef(
    new Map<string, { el: NodeEl; selected: boolean; node: CNode }>(),
  );
  const sel = useMemo(() => new Set(selection), [selection]);
  return useMemo(() => {
    const next = new Map<
      string,
      { el: NodeEl; selected: boolean; node: CNode }
    >();
    const out: CNode[] = [];
    for (const id of stableParentsFirst(scene)) {
      const el = scene.elements[id];
      if (!isNode(el)) continue;
      const selected = sel.has(id);
      const prev = cache.current.get(id);
      const entry =
        prev && prev.el === el && prev.selected === selected
          ? prev
          : {
              el,
              selected,
              node: {
                id,
                type: el.kind,
                position: { x: el.x, y: el.y },
                width: el.w,
                height: el.kind === "table" ? tableDisplayHeight(el) : el.h,
                data: { el },
                parentId: el.parentId,
                draggable: !el.locked,
                selected,
              } satisfies CNode,
            };
      next.set(id, entry);
      out.push(entry.node);
    }
    cache.current = next;
    return out;
  }, [scene, sel]);
}

const handleFor = (scene: Scene, p: Port): string => {
  if (!p.port) return "body";
  const n = scene.elements[p.id];
  return n?.kind === "table" && n.columns.some((c) => c.id === p.port)
    ? `col:${p.port}`
    : "body";
};

function useRfEdges(scene: Scene, selection: string[]): Edge[] {
  const cache = useRef(
    new Map<
      string,
      { src: unknown; selected: boolean; sh: string; th: string; edge: Edge }
    >(),
  );
  const sel = useMemo(() => new Set(selection), [selection]);
  return useMemo(() => {
    const next = new Map<
      string,
      { src: unknown; selected: boolean; sh: string; th: string; edge: Edge }
    >();
    const out: Edge[] = [];
    for (const id of scene.order) {
      const e = scene.elements[id];
      if (!isEdge(e)) continue;
      if (
        !isNode(scene.elements[e.from.id]) ||
        !isNode(scene.elements[e.to.id])
      )
        continue;
      const selected = sel.has(id);
      const sh = handleFor(scene, e.from);
      const th = handleFor(scene, e.to);
      const prev = cache.current.get(id);
      const entry =
        prev &&
        prev.src === e &&
        prev.selected === selected &&
        prev.sh === sh &&
        prev.th === th
          ? prev
          : {
              src: e,
              selected,
              sh,
              th,
              edge: {
                id,
                type: "sketch",
                source: e.from.id,
                target: e.to.id,
                sourceHandle: sh,
                targetHandle: th,
                selected,
                focusable: false,
              } satisfies Edge,
            };
      next.set(id, entry);
      out.push(entry.edge);
    }
    cache.current = next;
    return out;
  }, [scene, sel]);
}

/** React Flow reports selection as select changes; fold them into the store selection. */
function foldSelection(
  changes: { type: string; id?: string; selected?: boolean }[],
) {
  let touched = false;
  const cur = new Set(getState().selection);
  for (const c of changes) {
    if (c.type !== "select" || !c.id) continue;
    touched = true;
    if (c.selected) cur.add(c.id);
    else cur.delete(c.id);
  }
  if (touched) select([...cur]);
}

const portOf = (h?: string | null) =>
  h?.startsWith("col:") ? h.slice(4) : undefined;

/** Drop-to-group: the top-most container under a dragged node's centre becomes its parent. */
function reparentDropped(ids: string[]) {
  const { scene } = getState();
  const dragged = new Set(ids);
  const containers = scene.order.filter((id) => {
    const e = scene.elements[id];
    return (
      e && (e.kind === "group" || e.kind === "frame" || e.kind === "screen")
    );
  });
  for (const id of ids) {
    const el = scene.elements[id];
    if (!isNode(el)) continue;
    if (el.parentId && dragged.has(el.parentId)) continue; // moves with its parent
    let target: string | undefined;
    for (let i = containers.length - 1; i >= 0; i--) {
      const c = containers[i]!;
      if (c === id) continue;
      if (centerInside(scene, id, c) && !isInside(scene, c, id)) {
        target = c;
        break;
      }
    }
    if (target !== el.parentId) reparent(id, target);
  }
}
/** True when `maybe` is `ancestor` or one of its descendants. */
function isInside(scene: Scene, maybe: string, ancestor: string): boolean {
  let cur = scene.elements[maybe];
  let guard = 0;
  while (cur && isNode(cur) && guard++ < 32) {
    if (cur.id === ancestor) return true;
    cur = cur.parentId ? scene.elements[cur.parentId] : undefined;
  }
  return false;
}

/** Leave room for the top bar and the bottom tool bar when fitting. */
const FIT = {
  padding: { top: "96px", bottom: "92px", left: "56px", right: "56px" },
  minZoom: 0.05,
  maxZoom: 1.5,
} as const;

function ViewBridge({
  rootRef,
}: {
  rootRef: React.RefObject<HTMLDivElement | null>;
}) {
  const rf = useReactFlow();
  const loadToken = useCanvas((s) => s.loadToken);
  useEffect(() => {
    view.zoomIn = () => void rf.zoomIn({ duration: 120 });
    view.zoomOut = () => void rf.zoomOut({ duration: 120 });
    view.zoomTo = (z) => void rf.zoomTo(z, { duration: 160 });
    view.fitAll = () => void rf.fitView({ ...FIT, duration: 200 });
    view.fitSelection = () => {
      const { selection, scene } = getState();
      const ids = selection.flatMap((id) => {
        const e = scene.elements[id];
        return isEdge(e) ? [e.from.id, e.to.id] : isNode(e) ? [id] : [];
      });
      if (ids.length)
        void rf.fitView({
          nodes: ids.map((id) => ({ id })),
          padding: 0.3,
          duration: 200,
          maxZoom: 1.5,
        });
    };
    view.center = () => {
      const r = rootRef.current?.getBoundingClientRect();
      return rf.screenToFlowPosition({
        x: (r?.left ?? 0) + (r?.width ?? 0) / 2,
        y: (r?.top ?? 0) + (r?.height ?? 0) / 2,
      });
    };
    view.zoom = () => rf.getZoom();
    view.screenToFlow = (p) => rf.screenToFlowPosition(p);
    view.flowToScreen = (p) => rf.flowToScreenPosition(p);
    view.setViewport = (v) => void rf.setViewport(v);
    view.getViewport = () => rf.getViewport();
    view.root = () => rootRef.current;
  }, [rf, rootRef]);
  // Refit whenever a whole scene is loaded.
  useEffect(() => {
    if (!loadToken) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => void rf.fitView(FIT));
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [loadToken, rf]);
  return null;
}

async function loadFonts() {
  if (!document.fonts) return;
  await Promise.all(
    ['20px "Excalifont"', '20px "Caveat Variable"', "20px Kalam"].map((f) =>
      document.fonts.load(f).catch(() => []),
    ),
  );
}

export default function Editor({
  live = false,
  uploadImage,
}: {
  live?: boolean;
  uploadImage?: (file: File, point?: { x: number; y: number }) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scene = useCanvas((s) => s.scene);
  const selection = useCanvas((s) => s.selection);
  const tool = useCanvas((s) => s.tool);
  const theme = useCanvas((s) => s.theme);
  const font = useCanvas((s) => s.font);
  const dots = useCanvas((s) => s.dots);
  const snap = useCanvas((s) => s.snap);
  const zen = useCanvas((s) => s.zen);
  const cull = useCanvas((s) => s.cull);
  const nodes = useRfNodes(scene, selection);
  const edges = useRfEdges(scene, selection);
  useShortcuts();

  useEffect(
    () => (!import.meta.env.DEV || live ? undefined : installDebugApi()),
    [live],
  );

  // First load: URL parameters allow deterministic screenshots (?scene=complex&theme=light&font=caveat).
  useEffect(() => {
    if (!import.meta.env.DEV || live) return;
    let alive = true;
    const q = new URLSearchParams(window.location.search);
    const patch: Record<string, unknown> = {};
    const th = q.get("theme");
    if (th === "light" || th === "dark") patch.theme = th;
    const f = q.get("font") as FontKey | null;
    if (f === "excalifont" || f === "caveat" || f === "kalam") patch.font = f;
    const r = q.get("renderer") as RendererKey | null;
    if (r === "lite" || r === "ink-lean" || r === "ink-full")
      patch.renderer = r;
    if (q.get("hud") === "1") patch.hud = true;
    if (q.get("dots") === "1") patch.dots = true;
    if (q.get("cull") === "1") patch.cull = true;
    if (q.get("rough")) patch.rough = Number(q.get("rough"));
    setState(patch);
    void loadFonts().finally(() => {
      if (!alive) return;
      const def =
        sceneList.find((s) => s.id === q.get("scene")) ?? sceneList[0]!;
      loadScene(def.make(), def.label);
    });
    return () => {
      alive = false;
    };
  }, [live]);

  const onNodesChange = useCallback<OnNodesChange<CNode>>((changeset) => {
    const changes = changeset.toArray();
    const moves: Op[] = [];
    for (const c of changes) {
      if (
        c.type === "position" &&
        c.position &&
        typeof c.dragging === "boolean"
      ) {
        moves.push({
          op: "update",
          id: c.id,
          patch: {
            x: Math.round(c.position.x * 10) / 10,
            y: Math.round(c.position.y * 10) / 10,
          },
        });
      }
    }
    if (moves.length) commit(moves, { history: false });
    foldSelection(changes);
  }, []);
  const onEdgesChange = useCallback<OnEdgesChange<Edge>>(
    (changeset) => foldSelection(changeset.toArray()),
    [],
  );

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target) return;
    const { scene: sc, tool: t } = getState();
    const from = { id: c.source, port: portOf(c.sourceHandle) };
    const to = { id: c.target, port: portOf(c.targetHandle) };
    const extra: Record<string, unknown> = {};
    if (t === "line") extra.head = "none";
    const fk =
      (sc.elements[from.id]?.kind === "table" && from.port) ||
      (sc.elements[to.id]?.kind === "table" && to.port);
    if (fk) {
      extra.card = {
        from: sc.elements[from.id]?.kind === "table" ? "N" : undefined,
        to: sc.elements[to.id]?.kind === "table" ? "1" : undefined,
      };
    }
    connect(from, to, extra);
    setTool("select");
  }, []);

  const panDrag = tool === "hand" ? true : [1, 2];
  const connecting = tool === "arrow" || tool === "line";

  return (
    <div
      ref={rootRef}
      className="cpoc-root"
      data-theme={theme}
      data-font={font}
      data-tool={tool}
      data-zen={zen}
      data-live={live}
      onDragOver={
        uploadImage
          ? (e) => {
              if (e.dataTransfer.types.includes("Files")) e.preventDefault();
            }
          : undefined
      }
      onDrop={
        uploadImage
          ? (e) => {
              const file = e.dataTransfer.files[0];
              if (!file) return;
              e.preventDefault();
              uploadImage(
                file,
                view.screenToFlow({ x: e.clientX, y: e.clientY }),
              );
            }
          : undefined
      }
    >
      <ReactFlow<CNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        connectionLineComponent={ConnectionLine}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={32}
        minZoom={0.05}
        maxZoom={4}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode="Shift"
        panActivationKeyCode="Space"
        disableKeyboardA11y
        panOnScroll
        panOnDrag={panDrag}
        selectionOnDrag={tool === "select"}
        selectionMode={SelectionMode.Partial}
        zoomOnDoubleClick={false}
        nodesDraggable={tool === "select"}
        nodesConnectable={connecting}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={tool === "select"}
        snapToGrid={snap}
        snapGrid={[GRID, GRID]}
        nodeDragThreshold={3}
        // Selection must never change what is on top: layering comes only from the scene's order.
        elevateNodesOnSelect={false}
        elevateEdgesOnSelect={false}
        onlyRenderVisibleElements={cull}
        onNodeDragStart={() => beginGesture()}
        onNodeDragStop={(_, __, dragged) => {
          reparentDropped(dragged.map((n) => n.id));
          endGesture();
        }}
        onSelectionDragStart={() => beginGesture()}
        onSelectionDragStop={(_, dragged) => {
          reparentDropped(dragged.map((n) => n.id));
          endGesture();
        }}
        onNodeDoubleClick={(_, n) => {
          if (n.type === "table") return;
          select([n.id]);
          startEdit();
        }}
        onEdgeDoubleClick={(_, e) => {
          select([e.id]);
          startEdit();
        }}
        proOptions={{ hideAttribution: false }}
      >
        {dots ? (
          <Background
            variant={BackgroundVariant.Dots}
            gap={GRID}
            size={1.6}
            color="var(--c-dots)"
          />
        ) : null}
        <ViewBridge rootRef={rootRef} />
      </ReactFlow>
      <ToolLayer uploadImage={uploadImage} />
      <TopBar live={live} />
      <ToolBar live={live} />
      <PenPalette />
      <ContextBar />
      <ZoomBar />
      <Hud />
      <ToastView />
      <Picker />
      <ShortcutsModal />
    </div>
  );
}
