import * as c from "@probu/contracts/canvas";
import type { ElkNode } from "elkjs";
import { z } from "zod";
import { agentText } from "../agents/text.js";
import { ProjectError } from "../http/project-error.js";
import { layoutCanvas } from "./agent-layout.js";

const id = z
  .string()
  .regex(/^[\w-]{1,100}$/)
  .refine((value) => !(value in Object.prototype));
const text = z.string().max(240);
const coordinate = z.number().finite().min(-8000000).max(8000000);
const role = z.enum(c.roles);
const shape = z.enum([
  "rectangle",
  "rounded",
  "ellipse",
  "diamond",
  "cylinder",
  "pill",
]);
const device = z.enum(["mobile", "tablet", "desktop"]);
const widget = z.enum([
  "button",
  "input",
  "nav",
  "card",
  "image",
  "lines",
  "avatar",
  "tabs",
]);
const column = z.strictObject({
  id,
  name: text,
  type: text,
  pk: z.boolean().optional(),
  fk: z.boolean().optional(),
  nullable: z.boolean().optional(),
  unique: z.boolean().optional(),
});
const base = {
  id,
  parent: id.optional(),
  x: coordinate.optional(),
  y: coordinate.optional(),
};
const node = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...base,
      kind: z.literal("box"),
      label: text.optional(),
      role: role.optional(),
      shape: shape.optional(),
      icon: id.optional(),
    }),
    z.strictObject({
      ...base,
      kind: z.literal("group"),
      label: text.optional(),
      role: role.optional(),
    }),
    z.strictObject({
      ...base,
      kind: z.literal("table"),
      name: text.optional(),
      role: role.optional(),
      columns: z.array(column).max(50).optional(),
    }),
    z.strictObject({
      ...base,
      kind: z.literal("screen"),
      title: text.optional(),
      device: device.optional(),
    }),
    z.strictObject({
      ...base,
      kind: z.literal("wire"),
      label: text.optional(),
      widget: widget.optional(),
    }),
  ])
  .refine(({ x, y }) => (x === undefined) === (y === undefined));
const style = z.enum(["solid", "dashed", "dotted"]);
const route = z.enum(["elbow", "curved", "straight"]);
const head = z.enum(["end", "both", "none"]);
const cardinality = z.enum(["1", "0..1", "N", "0..N", "1..N"]);
const card = z.strictObject({
  from: cardinality.optional(),
  to: cardinality.optional(),
});
const edge = z.strictObject({
  id: id.optional(),
  from: id,
  to: id,
  fromColumn: id.optional(),
  toColumn: id.optional(),
  label: text.optional(),
  style: style.optional(),
  head: head.optional(),
  route: route.optional(),
  card: card.optional(),
});
export const agentGraph = z.strictObject({
  nodes: z.array(node).max(80).default([]),
  edges: z.array(edge).max(120).default([]),
});
const patch = z.strictObject({
  label: text.optional(),
  name: text.optional(),
  title: text.optional(),
  text: text.optional(),
  shape: shape.optional(),
  role: role.optional(),
  icon: id.optional(),
  columns: z.array(column).max(50).optional(),
  widget: widget.optional(),
  device: device.optional(),
  style: style.optional(),
  route: route.optional(),
  head: head.optional(),
  card: card.optional(),
});
export const agentCanvasOps = z
  .array(
    z.discriminatedUnion("op", [
      z.strictObject({ op: z.literal("add_node"), node }),
      z.strictObject({ op: z.literal("add_edge"), edge }),
      z.strictObject({ op: z.literal("update"), id, patch }),
      z.strictObject({ op: z.literal("remove"), id }),
    ]),
  )
  .max(200);
type InputNode = z.infer<typeof node>;
type InputEdge = z.infer<typeof edge>;
type SemanticOps = z.infer<typeof agentCanvasOps>;

const invalid = () => new ProjectError(400, "INVALID_CANVAS_OP");
const missing = () => new ProjectError(404, "CANVAS_UNAVAILABLE");

function nodeOp(input: InputNode): c.Op {
  const base = {
    id: input.id,
    x: input.x ?? 0,
    y: input.y ?? 0,
    ...(input.parent && { parentId: input.parent }),
  };
  const size = { w: 160, h: 64 };
  const baseRole = "role" in input ? (input.role ?? "neutral") : "neutral";
  switch (input.kind) {
    case "box":
      return {
        op: "add",
        el: {
          ...base,
          ...size,
          kind: "box",
          role: baseRole,
          label: input.label ?? input.id,
          shape: input.shape ?? "rounded",
          ...(input.icon && { icon: input.icon }),
        },
      };
    case "group":
      return {
        op: "add",
        el: {
          ...base,
          w: 320,
          h: 220,
          kind: "group",
          role: baseRole,
          label: input.label ?? input.id,
        },
      };
    case "table":
      return {
        op: "add",
        el: {
          ...base,
          w: 240,
          h: 48 + 24 * (input.columns?.length ?? 0),
          kind: "table",
          role: baseRole,
          name: input.name ?? input.id,
          columns: input.columns ?? [],
        },
      };
    case "screen": {
      const device = input.device ?? "desktop";
      return {
        op: "add",
        el: {
          ...base,
          w: device === "mobile" ? 280 : device === "tablet" ? 480 : 720,
          h: device === "desktop" ? 480 : 560,
          kind: "screen",
          device,
          title: input.title ?? input.id,
        },
      };
    }
    case "wire":
      return {
        op: "add",
        el: {
          ...base,
          w: input.widget === "button" ? 120 : 240,
          h: 40,
          kind: "wire",
          widget: input.widget ?? "card",
          label: input.label ?? "",
        },
      };
  }
}

function edgeOp(input: InputEdge, edgeId: string): c.Op {
  return {
    op: "add",
    el: {
      id: edgeId,
      kind: "edge",
      route: input.route ?? "elbow",
      style: input.style ?? "solid",
      head: input.head ?? "end",
      from: {
        id: input.from,
        ...(input.fromColumn && { port: input.fromColumn }),
      },
      to: { id: input.to, ...(input.toColumn && { port: input.toColumn }) },
      ...(input.label !== undefined && { label: input.label }),
      ...(input.card && { card: input.card }),
    },
  };
}

function batch(scene: c.Scene, operationId: string, ops: c.Op[]) {
  try {
    const input = c.batch.parse({
      operationId,
      baseRevision: scene.revision,
      ops,
    });
    return c.checkedBatch(scene, input).scene;
  } catch {
    throw invalid();
  }
}

function hidden(scene: c.Scene, element: c.El | undefined) {
  return (
    element?.kind === "image" ||
    (element?.kind === "edge" &&
      (scene.elements[element.from.id]?.kind === "image" ||
        scene.elements[element.to.id]?.kind === "image"))
  );
}

export function canvasGraph(
  scene: c.Scene,
  positions: boolean,
  offset: number,
  limit: number,
) {
  return scene.order
    .map((key) => scene.elements[key]!)
    .filter((item) => !hidden(scene, item))
    .slice(offset, offset + limit + 1)
    .map((item) => {
      if (c.isEdge(item))
        return { ...item, ...(item.label && { label: agentText(item.label) }) };
      const summary = {
        id: item.id,
        kind: item.kind,
        parentId: item.parentId,
        version: item.version,
        ...(positions && {
          x: item.x,
          y: item.y,
          width: item.w,
          height: item.h,
        }),
      };
      if (item.kind === "table")
        return {
          ...summary,
          name: agentText(item.name),
          columns: item.columns.map((value) => ({
            ...value,
            name: agentText(value.name),
            type: agentText(value.type),
          })),
        };
      if ("label" in item)
        return { ...summary, label: agentText(item.label ?? "") };
      if ("title" in item) return { ...summary, title: agentText(item.title) };
      if ("text" in item) return { ...summary, text: agentText(item.text) };
      return summary;
    });
}

export function createGraphOps(input: z.infer<typeof agentGraph>): SemanticOps {
  // Parent nodes must exist before their children. Invalid or cyclic parents
  // still reach the compiler, where the same native validation rejects them.
  const byId = new Map(input.nodes.map((entry) => [entry.id, entry]));
  if (byId.size !== input.nodes.length) throw invalid();
  const nodes: InputNode[] = [];
  const added = new Set<string>();
  for (const entry of input.nodes) {
    const chain = [];
    let next: InputNode | undefined = entry;
    while (next && !added.has(next.id)) {
      if (chain.length > 32) throw invalid();
      chain.push(next);
      next = next.parent ? byId.get(next.parent) : undefined;
    }
    for (const item of chain.reverse()) {
      added.add(item.id);
      nodes.push(item);
    }
  }
  return [
    ...nodes.map((node) => ({ op: "add_node" as const, node })),
    ...input.edges.map((edge) => ({ op: "add_edge" as const, edge })),
  ];
}

function layeredFallback(nodes: c.NodeEl[], edges: c.EdgeEl[]) {
  const indegree = new Map(nodes.map(({ id }) => [id, 0]));
  const outgoing = new Map<string, string[]>();
  const ranks = new Map(nodes.map(({ id }) => [id, 0]));
  for (const { from, to } of edges) {
    if (from.id === to.id || !indegree.has(from.id) || !indegree.has(to.id))
      continue;
    indegree.set(to.id, indegree.get(to.id)! + 1);
    const goals = outgoing.get(from.id) ?? [];
    goals.push(to.id);
    outgoing.set(from.id, goals);
  }
  const ready = nodes
    .filter(({ id }) => indegree.get(id) === 0)
    .map(({ id }) => id);
  for (let index = 0; index < ready.length; index++) {
    const id = ready[index]!;
    for (const next of outgoing.get(id) ?? []) {
      ranks.set(next, Math.max(ranks.get(next)!, ranks.get(id)! + 1));
      indegree.set(next, indegree.get(next)! - 1);
      if (indegree.get(next) === 0) ready.push(next);
    }
  }
  const layers = new Map<number, c.NodeEl[]>();
  for (const node of nodes) {
    const rank = ranks.get(node.id)!;
    const layer = layers.get(rank) ?? [];
    layer.push(node);
    layers.set(rank, layer);
  }
  const positions = new Map<string, { x: number; y: number }>();
  let x = 0;
  for (const [, layer] of [...layers].sort(([a], [b]) => a - b)) {
    let y = 0;
    let width = 0;
    for (const node of layer) {
      positions.set(node.id, { x, y });
      width = Math.max(width, node.w);
      y += node.h + 48;
    }
    x += width + 80;
  }
  return positions;
}

export async function compileAgentGraph(
  scene: c.Scene,
  operationId: string,
  ops: SemanticOps,
  relayout: "new" | "all",
) {
  const operations: c.Op[] = [];
  const placed = new Set<string>();
  const added = new Set<string>();
  const known = new Map<string, c.El>(
    Object.values(scene.elements).map((item) => [item.id, item]),
  );
  for (const [index, edit] of ops.entries()) {
    if (edit.op === "add_node") {
      if (known.has(edit.node.id)) throw invalid();
      if (edit.node.parent && !c.isNode(known.get(edit.node.parent)))
        throw missing();
      if (
        edit.node.kind === "wire" &&
        (!edit.node.parent || known.get(edit.node.parent)?.kind !== "screen")
      )
        throw invalid();
      const operation = nodeOp(edit.node);
      if (operation.op !== "add") throw invalid();
      known.set(edit.node.id, {
        ...operation.el,
        id: edit.node.id,
        version: 1,
      });
      operations.push(operation);
      added.add(edit.node.id);
      if (edit.node.x === undefined) placed.add(edit.node.id);
    } else if (edit.op === "add_edge") {
      const { edge } = edit;
      const from = known.get(edge.from),
        to = known.get(edge.to);
      if (
        !c.isNode(from) ||
        !c.isNode(to) ||
        from.kind === "image" ||
        to.kind === "image"
      )
        throw missing();
      const edgeId = edge.id ?? `edge_${operationId}_${index}`;
      if (known.has(edgeId)) throw invalid();
      const operation = edgeOp(edge, edgeId);
      if (operation.op !== "add") throw invalid();
      known.set(edgeId, { ...operation.el, id: edgeId, version: 1 });
      operations.push(operation);
    } else {
      const target = known.get(edit.id);
      if (!target || hidden(scene, target)) throw missing();
      if (edit.op === "remove") {
        // Keep container removal in the human editor. This rule applies
        // equally whether a container has hidden attachments or no children.
        if (["group", "frame", "screen"].includes(target.kind))
          throw new ProjectError(422, "CANVAS_CONTAINER_REMOVE_UNAVAILABLE");
        operations.push({ op: "delete", id: target.id });
        known.delete(target.id);
      } else {
        operations.push({ op: "update", id: target.id, patch: edit.patch });
      }
    }
  }

  const working = operations.length
    ? batch(scene, operationId, operations)
    : scene;
  const nodes = Object.values(working.elements).filter(
    (item): item is c.NodeEl => c.isNode(item) && !hidden(working, item),
  );
  const edges = Object.values(working.elements).filter(
    (item): item is c.EdgeEl => c.isEdge(item) && !hidden(working, item),
  );
  const fixed = new Set(
    nodes
      .filter(
        (item) =>
          item.locked ||
          (!added.has(item.id) &&
            ["group", "frame", "screen"].includes(item.kind)),
      )
      .map((item) => item.id),
  );
  for (const id of [...fixed]) {
    let item = working.elements[id];
    while (c.isNode(item) && item.parentId) {
      fixed.add(item.parentId);
      item = working.elements[item.parentId];
    }
  }
  const moves = nodes.filter((item) =>
    relayout === "all"
      ? !fixed.has(item.id) && !item.locked
      : placed.has(item.id),
  );
  if (moves.length + operations.length > 2048)
    throw new ProjectError(422, "CANVAS_LAYOUT_LIMIT");
  const moveIds = new Set(moves.map((item) => item.id));
  const groups = new Map<string, c.NodeEl[]>();
  for (const item of moves) {
    const parent = item.parentId ?? "";
    const group = groups.get(parent) ?? [];
    group.push(item);
    groups.set(parent, group);
  }
  const pinned = new Map<string, number>();
  for (const item of nodes.filter((item) => !moveIds.has(item.id))) {
    // Root placement uses fixed absolute bounds. Child placement uses fixed siblings.
    const abs = c.absPos(working, item.id);
    pinned.set("", Math.max(pinned.get("") ?? 0, abs.x + item.w + 96));
    if (item.parentId)
      pinned.set(
        item.parentId,
        Math.max(pinned.get(item.parentId) ?? 0, item.y + item.h + 20),
      );
  }

  const geometry = new Map(nodes.map((item) => [item.id, { ...item }]));
  const patches = new Map<
    string,
    { x?: number; y?: number; w?: number; h?: number }
  >();
  function patchNode(
    id: string,
    patch: { x?: number; y?: number; w?: number; h?: number },
  ) {
    patches.set(id, { ...patches.get(id), ...patch });
    Object.assign(geometry.get(id)!, patch);
  }
  function depth(id: string) {
    let steps = 0;
    for (
      let node = geometry.get(id);
      node?.parentId;
      node = geometry.get(node.parentId)
    )
      steps++;
    return steps;
  }
  const nested = [...groups.keys()]
    .filter(Boolean)
    .sort((a, b) => depth(b) - depth(a));
  for (const parent of nested) {
    let y = Math.max(48, pinned.get(parent) ?? 0);
    let width = 0;
    for (const child of groups.get(parent)!) {
      const item = geometry.get(child.id)!;
      patchNode(item.id, { x: 16, y });
      width = Math.max(width, item.w);
      y += item.h + 16;
    }
    const container = geometry.get(parent)!;
    if (
      added.has(parent) &&
      (container.kind === "group" || container.kind === "screen")
    )
      patchNode(parent, {
        w: Math.max(container.w, width + 32),
        h: Math.max(container.h, y),
      });
  }

  const rootMoves = (groups.get("") ?? []).map(({ id }) => geometry.get(id)!);
  const candidates = edges.filter(
    (item) => moveIds.has(item.from.id) && moveIds.has(item.to.id),
  );
  const rootIds = new Set(rootMoves.map((item) => item.id));
  const rootEdges = candidates.filter(
    (item) => rootIds.has(item.from.id) && rootIds.has(item.to.id),
  );
  const rootGraph: ElkNode = {
    id: "root",
    children: rootMoves.map((item) => ({
      id: item.id,
      width: item.w,
      height: item.h,
    })),
    edges: rootEdges.map((item) => ({
      id: item.id,
      sources: [item.from.id],
      targets: [item.to.id],
    })),
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": "48",
      "elk.layered.spacing.nodeNodeBetweenLayers": "80",
    },
  };
  const laid = rootMoves.length
    ? await layoutCanvas(
        rootGraph,
        moves.length,
        relayout === "all" ? edges.length : candidates.length,
      )
    : undefined;
  const fromElk = new Map(
    (laid?.children ?? []).map((item) => [item.id, item]),
  );
  const fallback =
    fromElk.size === rootMoves.length
      ? undefined
      : layeredFallback(rootMoves, rootEdges);
  for (const item of rootMoves) {
    const position = (fallback ?? fromElk).get(item.id);
    patchNode(item.id, {
      x: (pinned.get("") ?? 0) + Math.round(position?.x ?? 0),
      y: Math.round(position?.y ?? 0),
    });
  }
  for (const [id, patch] of patches)
    operations.push({ op: "update", id, patch });
  if (operations.length > 2048)
    throw new ProjectError(422, "CANVAS_LAYOUT_LIMIT");
  if (!operations.length) return [];
  batch(scene, operationId, operations);
  return operations;
}
