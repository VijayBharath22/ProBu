export * from "./scene.js";
import { z } from "zod";
import {
  roles,
  type El,
  type Op,
  type Scene,
  isNode,
  applyOps,
} from "./scene.js";

const id = z
  .string()
  .regex(/^[\w-]{1,128}$/)
  .refine((value) => !(value in Object.prototype));
const n = z.number().finite().min(-1e7).max(1e7);
const size = n.positive();
const label = z.string().max(8192);
const role = z.enum(
  roles as [(typeof roles)[number], ...(typeof roles)[number][]],
);
const base = {
  id,
  version: z.int().positive(),
  x: n,
  y: n,
  w: size,
  h: size,
  parentId: id.optional(),
  locked: z.boolean().optional(),
};
const port = z.strictObject({ id, port: id.optional() });
const card = z.enum(["1", "0..1", "N", "0..N", "1..N"]);
const column = z.strictObject({
  id,
  name: label,
  type: label,
  pk: z.boolean().optional(),
  fk: z.boolean().optional(),
  nullable: z.boolean().optional(),
  unique: z.boolean().optional(),
});
const element = z.discriminatedUnion("kind", [
  z.strictObject({
    ...base,
    kind: z.literal("box"),
    shape: z.enum([
      "rectangle",
      "rounded",
      "ellipse",
      "diamond",
      "cylinder",
      "pill",
    ]),
    role,
    label,
    icon: id.optional(),
    fontScale: size.optional(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("icon"),
    icon: id,
    label: label.optional(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("sticky"),
    text: label,
    tone: z.enum(["yellow", "green", "pink", "blue"]),
    rotate: n.optional(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("text"),
    text: label,
    size,
    role: role.optional(),
  }),
  z.strictObject({ ...base, kind: z.literal("group"), label, role }),
  z.strictObject({ ...base, kind: z.literal("frame"), title: label }),
  z.strictObject({
    ...base,
    kind: z.literal("table"),
    name: label,
    schema: label.optional(),
    role,
    columns: z.array(column).max(512),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("screen"),
    device: z.enum(["mobile", "tablet", "desktop"]),
    title: label,
  }),
  z.strictObject({
    ...base,
    kind: z.literal("wire"),
    widget: z.enum([
      "button",
      "input",
      "nav",
      "card",
      "image",
      "lines",
      "avatar",
      "tabs",
    ]),
    label: label.optional(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("stroke"),
    pts: z
      .array(n)
      .min(2)
      .max(64000)
      .refine((p) => p.length % 2 === 0),
    role,
    size,
  }),
  z.strictObject({ ...base, kind: z.literal("image"), fileId: z.uuid() }),
  z.strictObject({
    kind: z.literal("edge"),
    id,
    version: z.int().positive(),
    from: port,
    to: port,
    route: z.enum(["elbow", "curved", "straight"]),
    style: z.enum(["solid", "dashed", "dotted"]),
    head: z.enum(["end", "both", "none"]),
    label: label.optional(),
    card: z
      .strictObject({ from: card.optional(), to: card.optional() })
      .optional(),
  }),
]);
const fields = z.record(id, z.unknown());
const operation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), el: fields }),
  z.strictObject({
    op: z.literal("update"),
    id,
    patch: fields,
    unset: z.array(id).max(16).optional(),
  }),
  z.strictObject({ op: z.literal("delete"), id }),
  z.strictObject({
    op: z.literal("reorder"),
    ids: z.array(id).min(1).max(8192),
    to: z.enum(["front", "back", "forward", "backward"]),
  }),
]);
export const batch = z.strictObject({
  operationId: z.uuid(),
  baseRevision: z.int().nonnegative(),
  ops: z.array(operation).min(1).max(2048),
});
export const title = z.string().trim().min(1).max(160);
export const visibility = z.enum(["ai_enabled", "human_only"]);
export const create = z.strictObject({
  operationId: z.uuid(),
  title,
  visibility: visibility.default("ai_enabled"),
});
export const remove = z.strictObject({
  operationId: z.uuid(),
  version: z.int().positive(),
});
export const update = remove
  .extend({ title: title.optional(), visibility: visibility.optional() })
  .refine((x) => x.title !== undefined || x.visibility !== undefined);
export function validateScene(scene: Scene) {
  const ids = new Set(scene.order);
  if (
    ids.size !== scene.order.length ||
    ids.size !== Object.keys(scene.elements).length ||
    ids.size > 8192
  )
    throw Error("Invalid scene order");
  for (const key of ids) {
    const el = scene.elements[key];
    if (!el || key !== el.id || !element.safeParse(el).success)
      throw Error("Invalid element");
    if (el.kind === "edge")
      for (const endpoint of [el.from, el.to]) {
        const target = scene.elements[endpoint.id];
        if (
          !isNode(target) ||
          (endpoint.port &&
            (target.kind !== "table" ||
              !target.columns.some((c) => c.id === endpoint.port)))
        )
          throw Error("Invalid endpoint");
      }
  }
}
export function checkedBatch(scene: Scene, input: z.infer<typeof batch>) {
  const ops: Op[] = [];
  for (const op of input.ops) {
    if (op.op === "add") {
      if ("version" in op.el || !id.safeParse(op.el.id).success)
        throw Error("Invalid add");
      const el = element.parse({ ...op.el, version: 1 }) as El;
      ops.push({ op: "add", el });
    } else {
      if (
        op.op === "update" &&
        ["id", "version", "kind"].some(
          (k) => k in op.patch || op.unset?.includes(k),
        )
      )
        throw Error("Immutable field");
      ops.push(op);
    }
  }
  const result = applyOps(scene, input.baseRevision, ops);
  if (!result.ok) throw Error(result.message);
  validateScene(result.scene);
  return result;
}
