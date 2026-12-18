import { canCompensate, rebaseHistory, sceneChanges } from "./history";
import { useSyncExternalStore } from "react";
import {
  absPos,
  applyOps,
  cloneSubset,
  deserialize,
  descendants,
  emptyScene,
  isEdge,
  isNode,
  newId,
  serialize,
  type BoxEl,
  type EdgeEl,
  type El,
  type NewEdge,
  type NewNode,
  type NodeEl,
  type Op,
  type Role,
  type Scene,
  type ShapeKind,
} from "./scene";
import { boxSize, type FontKey } from "./registry";

export type Tool =
  | "select"
  | "hand"
  | "rectangle"
  | "ellipse"
  | "diamond"
  | "cylinder"
  | "arrow"
  | "line"
  | "text"
  | "pen"
  | "sticky"
  | "image"
  | "frame"
  | "eraser";

export type RendererKey = "lite" | "ink-lean" | "ink-full";

export interface CanvasState {
  scene: Scene;
  past: Scene[];
  future: Scene[];
  selection: string[];
  tool: Tool;
  editing: string | null;
  picker: {
    open: boolean;
    mode: "box" | "icon";
    at?: { x: number; y: number };
  };
  shortcuts: boolean;
  theme: "dark" | "light";
  font: FontKey;
  renderer: RendererKey;
  rough: number;
  dots: boolean;
  snap: boolean;
  zen: boolean;
  hud: boolean;
  sceneName: string;
  toast: { id: number; text: string } | null;
  clipboard: { els: (NewNode | NewEdge)[]; pasted: number } | null;
  stats: { nodes: number; edges: number };
  penColor: Role;
  /** Bumps when the whole scene is replaced, so the view can refit. */
  loadToken: number;
  lease: { holder: string; expiresAt: number } | null;
  /** React Flow onlyRenderVisibleElements: viewport culling for large scenes. */
  cull: boolean;
  durable: "saved" | "saving" | "conflict" | "retry";
  imageBase?: string;
  canReapply: boolean;
}

const initial: CanvasState = {
  scene: emptyScene(),
  past: [],
  future: [],
  selection: [],
  tool: "select",
  editing: null,
  picker: { open: false, mode: "box" },
  shortcuts: false,
  theme: "dark",
  font: "excalifont",
  renderer: "lite",
  rough: 1,
  dots: false,
  snap: true,
  zen: false,
  hud: false,
  sceneName: "",
  toast: null,
  clipboard: null,
  stats: { nodes: 0, edges: 0 },
  penColor: "neutral",
  loadToken: 0,
  lease: null,
  cull: false,
  durable: "saved",
  canReapply: false,
};

let state = initial;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getState = () => state;
export function setState(patch: Partial<CanvasState>) {
  state = { ...state, ...patch };
  emit();
}
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function useCanvas<T>(selector: (s: CanvasState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(state),
  );
}

const HISTORY_MAX = 120;
let gestureBase: Scene | null = null;
let toastId = 1;

export function toast(text: string) {
  const id = toastId++;
  setState({ toast: { id, text } });
  setTimeout(() => {
    if (state.toast?.id === id) setState({ toast: null });
  }, 1800);
}

function countStats(scene: Scene) {
  let nodes = 0;
  let edges = 0;
  for (const k of scene.order) {
    const e = scene.elements[k];
    if (!e) continue;
    if (isEdge(e)) edges++;
    else nodes++;
  }
  return { nodes, edges };
}

function pushHistory(prev: Scene) {
  const past =
    state.past.length >= HISTORY_MAX ? state.past.slice(1) : state.past.slice();
  past.push(prev);
  return past;
}

/** Replace the scene without history (drag frames, loading). */
export function setScene(scene: Scene, patch: Partial<CanvasState> = {}) {
  const selection = state.selection.filter((id) => scene.elements[id]);
  setState({ scene, selection, stats: countStats(scene), ...patch });
}

export function loadScene(scene: Scene, name: string) {
  gestureBase = null;
  setState({
    scene,
    past: [],
    future: [],
    selection: [],
    editing: null,
    sceneName: name,
    stats: countStats(scene),
    loadToken: state.loadToken + 1,
    tool: "select",
  });
}

type Write = { operationId: string; baseRevision: number; ops: Op[] };
type HistoryEntry = { before: Scene; after: Scene };
type Session = {
  save: (write: Write) => Promise<{ revision: number }>;
  refresh: () => void;
  authoritative: Scene;
  pending?: {
    write: Write;
    before: Scene;
    after: Scene;
    mode: "edit" | "undo" | "redo";
  };
  undo: HistoryEntry[];
  redo: HistoryEntry[];
};
let session: Session | undefined;
let gestureSession: Session | undefined;
export function connectCanvas(
  scene: Scene,
  name: string,
  imageBase: string,
  save: Session["save"],
  refresh: Session["refresh"],
) {
  const owner: Session = {
    save,
    refresh,
    authoritative: scene,
    undo: [],
    redo: [],
  };
  state = initial;
  loadScene(scene, name);
  session = owner;
  setState({ imageBase });
  return () => {
    if (session !== owner) return;
    session = undefined;
    gestureBase = null;
    gestureSession = undefined;
    state = initial;
    emit();
  };
}
export function receiveCanvas(scene: Scene, name: string) {
  const owner = session;
  if (!owner) return;
  if (scene.revision >= owner.authoritative.revision)
    owner.authoritative = scene;
  setState({
    sceneName: name,
    canReapply:
      owner.pending?.mode === "edit" &&
      owner.authoritative.revision > owner.pending.before.revision,
  });
  if (
    !owner.pending &&
    !gestureBase &&
    !state.editing &&
    owner.authoritative.revision >= state.scene.revision
  )
    setScene(owner.authoritative);
}
export function receiveIdleCanvas() {
  if (session && !session.pending && !gestureBase && !state.editing)
    receiveCanvas(session.authoritative, state.sceneName);
}
function updateHistory(owner: Session) {
  setState({
    past: owner.undo.map((item) => item.before),
    future: owner.redo.map((item) => item.before),
  });
}
async function send(owner: Session) {
  const pending = owner.pending;
  if (!pending) return;
  setState({ durable: "saving", canReapply: false });
  try {
    const result = await owner.save(pending.write);
    if (owner !== session) return;
    const after = { ...pending.after, revision: result.revision };
    if (pending.mode === "undo") {
      const undone = owner.undo.pop();
      const next = owner.undo.at(-1);
      if (undone && next)
        next.after = rebaseHistory(undone.before, after, next.after);
      owner.redo.push({ before: pending.before, after });
    } else {
      if (pending.mode === "redo") {
        const redone = owner.redo.pop();
        const next = owner.redo.at(-1);
        if (redone && next)
          next.after = rebaseHistory(redone.before, after, next.after);
      } else owner.redo = [];
      owner.undo.push({ before: pending.before, after });
      if (owner.undo.length > HISTORY_MAX) owner.undo.shift();
    }
    owner.pending = undefined;
    if (owner.authoritative.revision <= after.revision)
      owner.authoritative = after;
    setScene(owner.authoritative, { durable: "saved" });
    updateHistory(owner);
    owner.refresh();
  } catch (error) {
    if (owner !== session) return;
    const status =
      typeof error === "object" && error
        ? Reflect.get(error, "status")
        : undefined;
    setState({
      canReapply:
        pending.mode === "edit" &&
        owner.authoritative.revision > pending.before.revision,
      durable:
        status === 409 || status === 400 || status === 413
          ? "conflict"
          : "retry",
    });
    owner.refresh();
  }
}
function submit(
  owner: Session,
  before: Scene,
  after: Scene,
  ops: Op[],
  mode: "edit" | "undo" | "redo" = "edit",
) {
  owner.pending = {
    write: {
      operationId: crypto.randomUUID(),
      baseRevision: before.revision,
      ops,
    },
    before,
    after,
    mode,
  };
  void send(owner);
}
export function resolveCanvas(action: "retry" | "discard" | "reapply") {
  const owner = session,
    pending = owner?.pending;
  if (!owner || !pending || state.durable === "saving") return;
  if (action === "retry") {
    void send(owner);
    return;
  }
  if (action === "discard") {
    owner.pending = undefined;
    setScene(owner.authoritative, { durable: "saved", editing: null });
    return;
  }
  if (pending.mode !== "edit") {
    toast("Discard the conflict before trying undo or redo again");
    return;
  }
  if (owner.authoritative.revision === pending.before.revision) {
    toast("Waiting for the current server revision");
    owner.refresh();
    return;
  }
  const result = applyOps(
    owner.authoritative,
    owner.authoritative.revision,
    pending.write.ops,
  );
  if (!result.ok) {
    toast(result.message);
    return;
  }
  setScene(result.scene);
  submit(owner, owner.authoritative, result.scene, pending.write.ops);
}
function sharedHistory(mode: "undo" | "redo") {
  const owner = session!;
  if (owner.pending || gestureBase) return;
  const entry = (mode === "undo" ? owner.undo : owner.redo).at(-1);
  if (!entry) return;
  const current = owner.authoritative;
  const ops = sceneChanges(entry.after, entry.before);
  if (!ops.length || !canCompensate(entry.after, entry.before, current, ops)) {
    toast(
      "A collaborator changed this content. The action was kept in history.",
    );
    return;
  }
  const result = applyOps(current, current.revision, ops);
  if (!result.ok) {
    toast(result.message);
    return;
  }
  setScene(result.scene, { editing: null });
  submit(owner, current, result.scene, ops, mode);
}
export function beginGesture() {
  if (session?.pending) return;
  if (!gestureBase) {
    gestureBase = state.scene;
    gestureSession = session;
  }
}
export function endGesture() {
  if (gestureSession && gestureBase) {
    const owner = gestureSession,
      base = gestureBase,
      target = state.scene;
    gestureBase = null;
    gestureSession = undefined;
    const ops = sceneChanges(base, target);
    if (!ops.length) {
      receiveIdleCanvas();
      return;
    }
    const result = applyOps(base, base.revision, ops);
    if (!result.ok) {
      setScene(base);
      toast(result.message);
      return;
    }
    setScene(result.scene);
    submit(owner, base, result.scene, ops);
    return;
  }
  if (gestureBase && gestureBase !== state.scene) {
    setState({ past: pushHistory(gestureBase), future: [] });
  }
  gestureBase = null;
}

/** Apply operations with undo history. The UI is the single writer, so revision checks are local. */
export function commit(
  ops: Op[],
  opts: { history?: boolean; select?: "created" | "keep" } = {},
) {
  if (session?.pending) {
    return {
      ok: false as const,
      code: "REVISION_CONFLICT" as const,
      message: "Resolve the pending Canvas change first",
    };
  }
  const before = state.scene;
  const durableOps: Op[] = session
    ? ops.map((op) =>
        op.op === "add"
          ? { ...op, el: { ...op.el, id: op.el.id ?? newId() } }
          : op.op === "update"
            ? {
                ...op,
                patch: Object.fromEntries(
                  Object.entries(op.patch).filter(([, v]) => v !== undefined),
                ),
                unset: [
                  ...new Set([
                    ...(op.unset ?? []),
                    ...Object.keys(op.patch).filter(
                      (k) => op.patch[k] === undefined,
                    ),
                  ]),
                ],
              }
            : op,
      )
    : ops;
  const res = applyOps(before, before.revision, durableOps);
  if (!res.ok) {
    toast(res.message);
    return res;
  }
  const history = !session && opts.history !== false && !gestureBase;
  setState({
    scene: res.scene,
    past: history ? pushHistory(state.scene) : state.past,
    future: history ? [] : state.future,
    stats: countStats(res.scene),
    selection:
      opts.select === "created"
        ? res.created
        : state.selection.filter((id) => res.scene.elements[id]),
  });
  if (session && !gestureBase) submit(session, before, res.scene, durableOps);
  return res;
}

/**
 * Apply a batch from an external writer (mock agent) against the revision it last read.
 * A stale base revision fails with REVISION_CONFLICT; the batch is atomic and undoable.
 */
export function applyExternal(baseRevision: number, ops: Op[]) {
  const res = applyOps(state.scene, baseRevision, ops);
  if (!res.ok) return res;
  setState({
    scene: res.scene,
    past: pushHistory(state.scene),
    future: [],
    stats: countStats(res.scene),
    selection: state.selection.filter((id) => res.scene.elements[id]),
  });
  return res;
}

export function undo() {
  if (session) return sharedHistory("undo");
  const prev = state.past[state.past.length - 1];
  if (!prev) return;
  setState({
    scene: prev,
    past: state.past.slice(0, -1),
    future: [...state.future, state.scene],
    selection: state.selection.filter((id) => prev.elements[id]),
    stats: countStats(prev),
    editing: null,
  });
  toast("Undo");
}
export function redo() {
  if (session) return sharedHistory("redo");
  const next = state.future[state.future.length - 1];
  if (!next) return;
  setState({
    scene: next,
    future: state.future.slice(0, -1),
    past: pushHistory(state.scene),
    selection: state.selection.filter((id) => next.elements[id]),
    stats: countStats(next),
    editing: null,
  });
  toast("Redo");
}

// ---- selection ----------------------------------------------------------------------------------
export function select(ids: string[]) {
  const a = state.selection;
  if (a.length === ids.length && a.every((v, i) => v === ids[i])) return;
  setState({ selection: ids });
}
export function setTool(tool: Tool) {
  setState({ tool, editing: null });
}

export function selectAll() {
  setState({
    selection: state.scene.order.filter((id) => {
      const e = state.scene.elements[id];
      return e && !(isNode(e) && e.locked);
    }),
  });
}

// ---- element commands --------------------------------------------------------------------------
export function patchElements(ids: string[], patch: Record<string, unknown>) {
  const ops: Op[] = ids
    .filter((id) => state.scene.elements[id])
    .map((id) => ({ op: "update", id, patch }));
  if (ops.length) commit(ops);
}

export function updateEl(
  id: string,
  patch: Record<string, unknown>,
  history = true,
) {
  commit([{ op: "update", id, patch }], { history });
}

export function addNodes(nodes: (NewNode | NewEdge)[], select = true) {
  const ops: Op[] = nodes.map((el) => ({ op: "add", el }));
  return commit(ops, { select: select ? "created" : "keep" });
}

export function deleteSelection() {
  const ids = state.selection.filter((id) => {
    const e = state.scene.elements[id];
    return e && !(isNode(e) && e.locked);
  });
  if (!ids.length) return;
  // Skip ids already removed by a parent delete.
  const doomed = new Set(ids);
  const ops: Op[] = [];
  for (const id of ids) {
    const e = state.scene.elements[id];
    if (isNode(e) && e.parentId && doomed.has(e.parentId)) continue;
    ops.push({ op: "delete", id });
  }
  commit(ops);
  toast("Deleted");
}

export function connect(
  from: { id: string; port?: string },
  to: { id: string; port?: string },
  extra: Partial<EdgeEl> = {},
) {
  if (from.id === to.id && !from.port) return;
  const el: NewEdge = {
    kind: "edge",
    from,
    to,
    route: "elbow",
    style: "solid",
    head: "end",
    ...extra,
  };
  return commit([{ op: "add", el }], { select: "created" });
}

export function duplicateSelection() {
  const ids = state.selection.filter((id) => isNode(state.scene.elements[id]));
  if (!ids.length) return;
  const { els } = cloneSubset(state.scene, ids, { x: 24, y: 24 });
  addNodes(els);
  toast("Duplicated");
}

export function copySelection() {
  const ids = state.selection.filter((id) => isNode(state.scene.elements[id]));
  if (!ids.length) return;
  const { els } = cloneSubset(state.scene, ids, { x: 0, y: 0 });
  setState({ clipboard: { els, pasted: 0 } });
  toast("Copied");
}
export function cutSelection() {
  copySelection();
  deleteSelection();
}
export function paste() {
  const clip = state.clipboard;
  if (!clip) return;
  const n = clip.pasted + 1;
  const scene = emptyScene();
  // Re-id on paste so repeated pastes never collide.
  const idMap = new Map<string, string>();
  for (const el of clip.els)
    if (el.id) idMap.set(el.id, newId(el.kind === "edge" ? "ed" : "n"));
  const els = clip.els.map((el) => {
    const copy = { ...el, id: idMap.get(el.id!)! } as NewNode | NewEdge;
    if (copy.kind === "edge") {
      copy.from = { ...copy.from, id: idMap.get(copy.from.id) ?? copy.from.id };
      copy.to = { ...copy.to, id: idMap.get(copy.to.id) ?? copy.to.id };
    } else {
      if (copy.parentId && idMap.has(copy.parentId))
        copy.parentId = idMap.get(copy.parentId);
      else {
        copy.parentId = undefined;
        copy.x += 28 * n;
        copy.y += 28 * n;
      }
    }
    return copy;
  });
  void scene;
  addNodes(els);
  setState({ clipboard: { ...clip, pasted: n } });
  toast("Pasted");
}

export function reorder(to: "front" | "back" | "forward" | "backward") {
  if (!state.selection.length) return;
  commit([{ op: "reorder", ids: state.selection, to }]);
}

export function toggleLock() {
  const ids = state.selection.filter((id) => isNode(state.scene.elements[id]));
  if (!ids.length) return;
  const lock = !ids.every((id) => (state.scene.elements[id] as NodeEl).locked);
  patchElements(ids, { locked: lock });
  toast(lock ? "Locked" : "Unlocked");
}

export function nudge(dx: number, dy: number) {
  const ids = state.selection.filter((id) => {
    const e = state.scene.elements[id];
    return isNode(e) && !e.locked;
  });
  if (!ids.length) return;
  const ops: Op[] = ids.map((id) => {
    const e = state.scene.elements[id] as NodeEl;
    return { op: "update", id, patch: { x: e.x + dx, y: e.y + dy } };
  });
  commit(ops);
}

export function bounds(scene: Scene, ids: string[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const id of ids) {
    const e = scene.elements[id];
    if (!e || !isNode(e)) continue;
    const p = absPos(scene, id);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x + e.w);
    y1 = Math.max(y1, p.y + e.h);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

export function groupSelection() {
  const scene = state.scene;
  const nodes = state.selection
    .map((id) => scene.elements[id])
    .filter((e): e is NodeEl => isNode(e) && !e.locked);
  if (nodes.length < 1) return;
  const parentId = nodes[0]!.parentId;
  if (!nodes.every((n) => n.parentId === parentId)) {
    toast("Select items in the same container to group");
    return;
  }
  const b = bounds(
    scene,
    nodes.map((n) => n.id),
  );
  if (!b) return;
  const pad = 28;
  const parentAbs = parentId ? absPos(scene, parentId) : { x: 0, y: 0 };
  const gid = newId("g");
  const role: Role = "neutral";
  const ops: Op[] = [
    {
      op: "add",
      el: {
        id: gid,
        kind: "group",
        label: "Group",
        role,
        x: b.x - pad - parentAbs.x,
        y: b.y - pad - 14 - parentAbs.y,
        w: b.w + pad * 2,
        h: b.h + pad * 2 + 14,
        parentId,
      },
    },
  ];
  for (const n of nodes) {
    ops.push({
      op: "update",
      id: n.id,
      patch: {
        parentId: gid,
        x: n.x - (b.x - pad - parentAbs.x),
        y: n.y - (b.y - pad - 14 - parentAbs.y),
      },
    });
  }
  // The group must sit behind its children.
  const res = commit(ops, { select: "created" });
  if (res.ok) {
    const order = res.scene.order.filter((k) => k !== gid);
    const firstChild = Math.min(...nodes.map((n) => order.indexOf(n.id)));
    order.splice(Math.max(0, firstChild), 0, gid);
    setScene({ ...res.scene, order });
  }
  toast("Grouped");
}

export function ungroupSelection() {
  const scene = state.scene;
  const ops: Op[] = [];
  const freed: string[] = [];
  for (const id of state.selection) {
    const g = scene.elements[id];
    if (!g || g.kind !== "group") continue;
    for (const k of scene.order) {
      const c = scene.elements[k];
      if (c && isNode(c) && c.parentId === id) {
        ops.push({
          op: "update",
          id: k,
          patch: { parentId: g.parentId, x: c.x + g.x, y: c.y + g.y },
        });
        freed.push(k);
      }
    }
  }
  if (!ops.length) return;
  // Re-parent first, then remove the empty groups (delete cascades to children otherwise).
  const res = commit(ops);
  if (!res.ok) return;
  const dels: Op[] = state.selection
    .filter((id) => state.scene.elements[id]?.kind === "group")
    .map((id) => ({ op: "delete", id }));
  commit(dels, { history: false });
  setState({ selection: freed });
  toast("Ungrouped");
}

/** Move a node into/out of a container while preserving its absolute position. */
export function reparent(id: string, parentId: string | undefined) {
  const scene = state.scene;
  const n = scene.elements[id];
  if (!isNode(n) || n.parentId === parentId) return;
  if (
    parentId &&
    (parentId === id || descendants(scene, id).includes(parentId))
  )
    return;
  const abs = absPos(scene, id);
  const pAbs = parentId ? absPos(scene, parentId) : { x: 0, y: 0 };
  commit(
    [
      {
        op: "update",
        id,
        patch: { parentId, x: abs.x - pAbs.x, y: abs.y - pAbs.y },
      },
    ],
    { history: false },
  );
}

export function setBoxShape(ids: string[], shape: ShapeKind) {
  const ops: Op[] = [];
  for (const id of ids) {
    const e = state.scene.elements[id];
    if (e?.kind !== "box") continue;
    const { w, h } = boxSize(
      (e as BoxEl).label,
      shape,
      (e as BoxEl).icon,
      state.font,
    );
    ops.push({
      op: "update",
      id,
      patch: {
        shape,
        w: Math.max(e.w, w),
        h: Math.max(shape === "diamond" || shape === "cylinder" ? h : e.h, 0),
      },
    });
  }
  if (ops.length) commit(ops);
}

export function persistLocal(key = "probu-canvas-poc") {
  try {
    localStorage.setItem(key, serialize(state.scene));
    toast("Saved locally");
  } catch {
    toast("Could not save");
  }
}
export function restoreLocal(key = "probu-canvas-poc") {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return toast("Nothing saved yet");
    loadScene(deserialize(raw), "Restored");
    toast("Restored from local save");
  } catch (e) {
    toast(`Restore failed: ${(e as Error).message}`);
  }
}

export function allNodeIds(): string[] {
  return state.scene.order.filter((id) => isNode(state.scene.elements[id]));
}
export type { El };
