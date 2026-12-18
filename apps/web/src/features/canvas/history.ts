import { isNode, type Op, type Scene } from "./scene";

const canonical = (value: unknown) =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
const equal = (a: unknown, b: unknown) => canonical(a) === canonical(b);

export function rebaseHistory(
  expected: Scene,
  restored: Scene,
  previous: Scene,
): Scene {
  const elements = { ...previous.elements };
  for (const id of expected.order) {
    const original = expected.elements[id];
    const fresh = restored.elements[id];
    if (original && fresh && equal(elements[id], original)) {
      if (equal({ ...original, version: 0 }, { ...fresh, version: 0 }))
        elements[id] = fresh;
    }
  }
  const same =
    equal(elements, restored.elements) && equal(previous.order, restored.order);
  return {
    ...previous,
    elements,
    revision: same ? restored.revision : previous.revision,
  };
}
export function sceneChanges(from: Scene, to: Scene): Op[] {
  const ops: Op[] = [];
  const added = to.order.filter((id) => !from.elements[id]);
  const addOrder = [
    ...added.filter((id) => to.elements[id]?.kind !== "edge"),
    ...added.filter((id) => to.elements[id]?.kind === "edge"),
  ];
  for (const id of addOrder) {
    const { version: _version, ...target } = to.elements[id]!;
    void _version;
    ops.push({ op: "add", el: target });
  }
  for (const id of to.order) {
    const { version: discarded, ...target } = to.elements[id]!;
    void discarded;
    const original = from.elements[id];
    if (!original) continue;
    if (original === to.elements[id]) continue;
    const fields = Object.entries(target).filter(
      ([key, val]) =>
        key !== "kind" &&
        key !== "id" &&
        !equal(val, Reflect.get(original, key)),
    );
    const unset = Object.keys(original).filter(
      (key) => key !== "version" && !(key in target),
    );
    if (fields.length || unset.length)
      ops.push({
        op: "update",
        id,
        patch: Object.fromEntries(fields),
        unset: unset.length ? unset : undefined,
      });
  }
  const removed = [...from.order].reverse().filter((id) => !to.elements[id]);
  for (const id of removed.filter((id) => from.elements[id]?.kind === "edge"))
    ops.push({ op: "delete", id });
  for (const id of removed.filter((id) => from.elements[id]?.kind !== "edge"))
    ops.push({ op: "delete", id });
  const natural = from.order.filter((id) => to.elements[id]).concat(addOrder);
  if (to.order.length && !equal(natural, to.order))
    ops.push({ op: "reorder", ids: to.order, to: "front" });
  return ops;
}

export function canCompensate(
  from: Scene,
  to: Scene,
  current: Scene,
  ops: Op[],
) {
  const changed = new Set(
    ops.flatMap((op) =>
      op.op === "update" || op.op === "delete" ? [op.id] : [],
    ),
  );
  // Structural changes can affect stacking, nested geometry or incident connectors.
  const structural = ops.some(
    (op) =>
      op.op !== "update" ||
      ["parentId", "columns", "from", "to"].some(
        (key) => key in op.patch || op.unset?.includes(key),
      ),
  );
  if (structural) return current.revision === from.revision;
  for (const id of changed) {
    if (!equal(current.elements[id], from.elements[id])) return false;
    let parent = to.elements[id];
    while (isNode(parent) && parent.parentId) {
      const key = parent.parentId;
      if (!equal(current.elements[key], from.elements[key])) return false;
      parent = to.elements[key];
    }
  }
  return true;
}
