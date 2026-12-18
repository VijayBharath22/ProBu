import type ELK from "elkjs/lib/elk.bundled.js";
import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk.bundled.js";
import {
  absPos,
  descendants,
  isEdge,
  isNode,
  type NodeEl,
  type Op,
  type Scene,
} from "./scene";

/**
 * Tidy up: ELK layered auto-layout over the scene model (groups become compound nodes).
 * Loaded lazily, so the ~1.4 MB bundle only costs anything when the user asks for a layout.
 * Only structural nodes take part; stickies, text, strokes and frames keep their positions.
 */
const PARTICIPANTS = new Set<NodeEl["kind"]>([
  "box",
  "icon",
  "table",
  "group",
  "screen",
]);

type Participant = NodeEl;

export interface LayoutResult {
  ops: Op[];
  ms: number;
  nodes: number;
  edges: number;
}

let elkPromise: Promise<ELK> | null = null;
async function getElk() {
  elkPromise ??= import("elkjs/lib/elk.bundled.js").then(
    (m) => new m.default(),
  );
  return elkPromise;
}

export async function tidyUp(
  scene: Scene,
  only?: string[],
): Promise<LayoutResult> {
  const t0 = performance.now();
  const all = scene.order.map((id) => scene.elements[id]).filter(isNode);
  let allowed: Set<string> | null = null;
  if (only && only.length > 1) {
    allowed = new Set(only);
    for (const id of only)
      for (const d of descendants(scene, id)) allowed.add(d);
  }
  const parts = new Map<string, Participant>();
  for (const n of all) {
    if (!PARTICIPANTS.has(n.kind)) continue;
    if (allowed && !allowed.has(n.id)) continue;
    // Wireframe widgets live inside their screen; they never take part themselves.
    parts.set(n.id, n);
  }
  const childrenOf = new Map<string | undefined, Participant[]>();
  for (const n of parts.values()) {
    const key = n.parentId && parts.has(n.parentId) ? n.parentId : undefined;
    const list = childrenOf.get(key) ?? [];
    list.push(n);
    childrenOf.set(key, list);
  }
  const roots = childrenOf.get(undefined) ?? [];
  if (!roots.length) return { ops: [], ms: 0, nodes: 0, edges: 0 };

  const build = (n: Participant): ElkNode => {
    const kids = n.kind === "group" ? (childrenOf.get(n.id) ?? []) : [];
    if (kids.length) {
      return {
        id: n.id,
        children: kids.map(build),
        layoutOptions: { "elk.padding": "[top=54,left=26,bottom=26,right=26]" },
      };
    }
    return { id: n.id, width: n.w, height: n.h };
  };

  const edges: ElkExtendedEdge[] = [];
  for (const id of scene.order) {
    const e = scene.elements[id];
    if (!isEdge(e)) continue;
    if (!parts.has(e.from.id) || !parts.has(e.to.id) || e.from.id === e.to.id)
      continue;
    edges.push({ id: e.id, sources: [e.from.id], targets: [e.to.id] });
  }

  const graph: ElkNode = {
    id: "root",
    children: roots.map(build),
    edges,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.layered.spacing.nodeNodeBetweenLayers": "90",
      "elk.spacing.nodeNode": "44",
      "elk.spacing.edgeNode": "24",
      "elk.spacing.componentComponent": "60",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    },
  };

  const elk = await getElk();
  const out = await elk.layout(graph);

  // Keep the layout anchored where the content already was.
  let ox = Infinity;
  let oy = Infinity;
  for (const r of roots) {
    const p = absPos(scene, r.id);
    ox = Math.min(ox, p.x);
    oy = Math.min(oy, p.y);
  }
  let lx = Infinity;
  let ly = Infinity;
  for (const c of out.children ?? []) {
    lx = Math.min(lx, c.x ?? 0);
    ly = Math.min(ly, c.y ?? 0);
  }
  const dx = ox - lx;
  const dy = oy - ly;

  const ops: Op[] = [];
  const walk = (node: ElkNode, isRoot: boolean) => {
    for (const c of node.children ?? []) {
      const el = scene.elements[c.id];
      if (isNode(el)) {
        const patch: Record<string, number> = {
          x: Math.round((c.x ?? 0) + (isRoot ? dx : 0)),
          y: Math.round((c.y ?? 0) + (isRoot ? dy : 0)),
        };
        if (c.children?.length) {
          patch.w = Math.round(c.width ?? el.w);
          patch.h = Math.round(c.height ?? el.h);
        }
        ops.push({ op: "update", id: c.id, patch });
      }
      walk(c, false);
    }
  };
  walk(out, true);
  return {
    ops,
    ms: performance.now() - t0,
    nodes: parts.size,
    edges: edges.length,
  };
}
