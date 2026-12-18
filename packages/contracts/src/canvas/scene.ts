/**
 * Canvas POC scene model.
 *
 * One flat map of typed elements with stable ids (nodes and edges share the map), a z-order
 * array, and a revision counter. Child positions are relative to their parent. Every mutation —
 * from the UI, from tests or from a simulated agent — goes through `applyOps`, which is the
 * vocabulary future MCP operations would use (revision-checked, validated, atomic).
 */
export const SCENE_VERSION = 2;

export type Role =
  | "actor"
  | "network"
  | "compute"
  | "data"
  | "cache"
  | "messaging"
  | "security"
  | "external"
  | "neutral";

export const roles: Role[] = [
  "actor",
  "network",
  "compute",
  "data",
  "cache",
  "messaging",
  "security",
  "external",
  "neutral",
];

export type ShapeKind =
  "rectangle" | "rounded" | "ellipse" | "diamond" | "cylinder" | "pill";

export type Cardinality = "1" | "0..1" | "N" | "0..N" | "1..N";

export interface Column {
  id: string;
  name: string;
  type: string;
  pk?: boolean;
  fk?: boolean;
  nullable?: boolean;
  unique?: boolean;
}

interface Base {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  parentId?: string;
  locked?: boolean;
  version: number;
}

export interface BoxEl extends Base {
  kind: "box";
  shape: ShapeKind;
  role: Role;
  label: string;
  icon?: string;
  fontScale?: number;
}
export interface IconEl extends Base {
  kind: "icon";
  icon: string;
  label?: string;
}
export interface StickyEl extends Base {
  kind: "sticky";
  text: string;
  tone: "yellow" | "green" | "pink" | "blue";
  rotate?: number;
}
export interface TextEl extends Base {
  kind: "text";
  text: string;
  size: number;
  role?: Role;
}
export interface GroupEl extends Base {
  kind: "group";
  label: string;
  role: Role;
}
export interface FrameEl extends Base {
  kind: "frame";
  title: string;
}
export interface TableEl extends Base {
  kind: "table";
  name: string;
  schema?: string;
  role: Role;
  columns: Column[];
}
export interface ScreenEl extends Base {
  kind: "screen";
  device: "mobile" | "tablet" | "desktop";
  title: string;
}
export interface WireEl extends Base {
  kind: "wire";
  widget:
    "button" | "input" | "nav" | "card" | "image" | "lines" | "avatar" | "tabs";
  label: string;
}
export interface ImageEl extends Base {
  kind: "image";
  fileId: string;
}

export interface StrokeEl extends Base {
  kind: "stroke";
  /** Flat [x0,y0,x1,y1,...] relative to the element origin. */
  pts: number[];
  role: Role;
  size: number;
}

export interface Port {
  id: string;
  /** Column id for table ports; undefined = automatic side anchor. */
  port?: string;
}
export interface EdgeEl {
  id: string;
  kind: "edge";
  from: Port;
  to: Port;
  route: "elbow" | "curved" | "straight";
  style: "solid" | "dashed" | "dotted";
  head: "end" | "both" | "none";
  label?: string;
  card?: { from?: Cardinality; to?: Cardinality };
  version: number;
}

export type NodeEl =
  | BoxEl
  | IconEl
  | StickyEl
  | TextEl
  | GroupEl
  | FrameEl
  | TableEl
  | ScreenEl
  | WireEl
  | ImageEl
  | StrokeEl;
export type El = NodeEl | EdgeEl;
export type NodeKind = NodeEl["kind"];

export interface Scene {
  schemaVersion: number;
  revision: number;
  elements: Record<string, El>;
  order: string[];
}

export const emptyScene = (): Scene => ({
  schemaVersion: SCENE_VERSION,
  revision: 0,
  elements: {},
  order: [],
});

let counter = 0;
export const newId = (prefix = "e") =>
  `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const isEdge = (e: El | undefined): e is EdgeEl => e?.kind === "edge";
export const isNode = (e: El | undefined): e is NodeEl =>
  e !== undefined && e.kind !== "edge";

export type NewNode = DistributiveOmit<NodeEl, "version" | "id"> & {
  id?: string;
};
export type NewEdge = Omit<EdgeEl, "version" | "id"> & { id?: string };
type DistributiveOmit<T, K extends keyof never> = T extends unknown
  ? Omit<T, K>
  : never;

export type Op =
  | { op: "add"; el: NewNode | NewEdge }
  | {
      op: "update";
      id: string;
      patch: Record<string, unknown>;
      unset?: string[];
    }
  | { op: "delete"; id: string }
  | {
      op: "reorder";
      ids: string[];
      to: "front" | "back" | "forward" | "backward";
    };

export type OpResult =
  | { ok: true; scene: Scene; created: string[] }
  | {
      ok: false;
      code: "REVISION_CONFLICT" | "INVALID_OP" | "NOT_FOUND";
      message: string;
    };

const finite = (n: unknown) => typeof n === "number" && Number.isFinite(n);

/** Absolute position of a node (parents are relative). */
export function absPos(scene: Scene, id: string): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let cur: El | undefined = scene.elements[id];
  let guard = 0;
  while (cur && isNode(cur) && guard++ < 32) {
    x += cur.x;
    y += cur.y;
    cur = cur.parentId ? scene.elements[cur.parentId] : undefined;
  }
  return { x, y };
}

export function descendants(scene: Scene, id: string): string[] {
  const out: string[] = [];
  for (const k of scene.order) {
    const e = scene.elements[k];
    if (e && isNode(e) && e.parentId === id) {
      out.push(k, ...descendants(scene, k));
    }
  }
  return out;
}

function validateEl(scene: Scene, el: El): string | undefined {
  if (isEdge(el)) {
    const a = scene.elements[el.from.id];
    const b = scene.elements[el.to.id];
    if (!isNode(a) || !isNode(b))
      return "Edge endpoints must be existing nodes";
    return undefined;
  }
  if (![el.x, el.y, el.w, el.h].every(finite)) return "Non-finite geometry";
  if (el.w < 1 || el.h < 1) return "Size must be positive";
  if (el.parentId) {
    let ancestor: string | undefined = el.parentId;
    for (let depth = 0; ancestor; depth++) {
      if (ancestor === el.id || depth >= 32) return "Invalid parent chain";
      const parent: El | undefined = scene.elements[ancestor];
      ancestor = isNode(parent) ? parent.parentId : undefined;
    }
    const p = scene.elements[el.parentId];
    if (!p || (p.kind !== "group" && p.kind !== "frame" && p.kind !== "screen"))
      return "Parent must be a group, frame or screen";
  }
  if (
    el.kind === "table" &&
    new Set(el.columns.map((c) => c.id)).size !== el.columns.length
  )
    return "Duplicate column ids";
  return undefined;
}

/** Revision-checked, atomic batch of operations. Returns a new scene; input is never mutated. */
export function applyOps(
  scene: Scene,
  baseRevision: number,
  ops: Op[],
  opts: { skipRevisionCheck?: boolean; bump?: boolean } = {},
): OpResult {
  if (!opts.skipRevisionCheck && baseRevision !== scene.revision)
    return {
      ok: false,
      code: "REVISION_CONFLICT",
      message: `Scene is at revision ${scene.revision}, operation based on ${baseRevision}`,
    };
  const elements = { ...scene.elements };
  let order = scene.order.slice();
  const created: string[] = [];
  const draft: Scene = { ...scene, elements, order };
  for (const op of ops) {
    if (op.op === "add") {
      const id = op.el.id ?? newId(op.el.kind === "edge" ? "ed" : "n");
      if (elements[id])
        return { ok: false, code: "INVALID_OP", message: `Duplicate id ${id}` };
      const el = { ...op.el, id, version: scene.revision + 1 } as El;
      const err = validateEl(draft, el);
      if (err) return { ok: false, code: "INVALID_OP", message: err };
      elements[id] = el;
      order.push(id);
      created.push(id);
    } else if (op.op === "update") {
      const cur = elements[op.id];
      if (!cur)
        return { ok: false, code: "NOT_FOUND", message: `No element ${op.id}` };
      const next = {
        ...cur,
        ...op.patch,
        id: cur.id,
        kind: cur.kind,
        version: Math.max(cur.version, scene.revision) + 1,
      } as El;
      for (const key of op.unset ?? [])
        delete (next as unknown as Record<string, unknown>)[key];
      const err = validateEl(draft, next);
      if (err) return { ok: false, code: "INVALID_OP", message: err };
      elements[op.id] = next;
    } else if (op.op === "delete") {
      const doomed = new Set<string>([op.id]);
      if (!elements[op.id])
        return { ok: false, code: "NOT_FOUND", message: `No element ${op.id}` };
      for (const d of descendants(draft, op.id)) doomed.add(d);
      for (const [k, e] of Object.entries(elements))
        if (isEdge(e) && (doomed.has(e.from.id) || doomed.has(e.to.id)))
          doomed.add(k);
      for (const k of doomed) delete elements[k];
      order = order.filter((k) => !doomed.has(k));
      draft.order = order;
    } else if (op.op === "reorder") {
      const ids = new Set(op.ids);
      const picked = order.filter((k) => ids.has(k));
      const rest = order.filter((k) => !ids.has(k));
      if (op.to === "front") order = [...rest, ...picked];
      else if (op.to === "back") order = [...picked, ...rest];
      else {
        const next = order.slice();
        const dir = op.to === "forward" ? 1 : -1;
        const idxs = picked
          .map((k) => next.indexOf(k))
          .sort((a, b) => dir * (b - a));
        for (const i of idxs) {
          const j = i + dir;
          if (j < 0 || j >= next.length || ids.has(next[j]!)) continue;
          [next[i], next[j]] = [next[j]!, next[i]!];
        }
        order = next;
      }
      draft.order = order;
    }
  }
  // Parents must precede children for correct stacking and rendering.
  order = stableParentsFirst({ ...draft, order, elements });
  return {
    ok: true,
    created,
    scene: {
      schemaVersion: scene.schemaVersion,
      revision: opts.bump === false ? scene.revision : scene.revision + 1,
      elements,
      order,
    },
  };
}

export function stableParentsFirst(scene: Scene): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const visit = (id: string) => {
    if (seen.has(id)) return;
    const e = scene.elements[id];
    if (!e) return;
    if (isNode(e) && e.parentId) visit(e.parentId);
    seen.add(id);
    out.push(id);
  };
  for (const id of scene.order) visit(id);
  return out;
}

// ---- serialisation ----------------------------------------------------------------------------
export function serialize(scene: Scene): string {
  return JSON.stringify(scene);
}

export function deserialize(json: string): Scene {
  const raw = JSON.parse(json) as Scene;
  if (!raw || typeof raw !== "object" || typeof raw.elements !== "object")
    throw new Error("Not a Canvas scene");
  if (raw.schemaVersion > SCENE_VERSION)
    throw new Error(
      `Scene schema ${raw.schemaVersion} is newer than this editor`,
    );
  const order = raw.order.filter((id) => raw.elements[id]);
  return { ...raw, schemaVersion: SCENE_VERSION, order };
}

function withoutVersion<T extends { version: number }>(
  e: T,
): Omit<T, "version"> {
  const copy: Partial<T> = { ...e };
  delete copy.version;
  return copy as Omit<T, "version">;
}

/** Copy a set of nodes (plus edges fully inside the set) with fresh ids and offset. */
export function cloneSubset(
  scene: Scene,
  ids: string[],
  offset: { x: number; y: number },
): { els: (NewNode | NewEdge)[]; idMap: Map<string, string> } {
  const wanted = new Set<string>();
  for (const id of ids) {
    const e = scene.elements[id];
    if (!e || isEdge(e)) continue;
    wanted.add(id);
    for (const d of descendants(scene, id)) wanted.add(d);
  }
  const idMap = new Map<string, string>();
  for (const id of wanted) idMap.set(id, newId("n"));
  const els: (NewNode | NewEdge)[] = [];
  for (const id of scene.order) {
    const e = scene.elements[id];
    if (!e) continue;
    if (isNode(e) && wanted.has(id)) {
      const rest = withoutVersion(e);
      const parentIn = e.parentId && wanted.has(e.parentId);
      const copy = {
        ...rest,
        id: idMap.get(id)!,
        parentId: parentIn ? idMap.get(e.parentId!) : e.parentId,
        x: parentIn ? e.x : e.x + offset.x,
        y: parentIn ? e.y : e.y + offset.y,
      } as NewNode;
      if (copy.kind === "stroke")
        copy.pts = e.kind === "stroke" ? e.pts.slice() : [];
      els.push(copy);
    }
  }
  for (const id of scene.order) {
    const e = scene.elements[id];
    if (e && isEdge(e) && wanted.has(e.from.id) && wanted.has(e.to.id)) {
      const rest = withoutVersion(e);
      els.push({
        ...rest,
        id: newId("ed"),
        from: { ...e.from, id: idMap.get(e.from.id)! },
        to: { ...e.to, id: idMap.get(e.to.id)! },
      });
    }
  }
  return { els, idMap };
}
