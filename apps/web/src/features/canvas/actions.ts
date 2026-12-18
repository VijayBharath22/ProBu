import { tidyUp } from "./layout";
import { newBoxFromPicker } from "./registry";
import { absPos, isEdge, isNode, type NewNode } from "./scene";
import type { IconDef } from "./icons";
import { addNodes, bounds, commit, getState, setState, toast } from "./store";

/** Imperative view API, filled in by the editor once React Flow is mounted. */
export interface ViewApi {
  zoomIn(): void;
  zoomOut(): void;
  zoomTo(z: number): void;
  fitAll(): void;
  fitSelection(): void;
  /** Viewport centre in flow coordinates. */
  center(): { x: number; y: number };
  zoom(): number;
  screenToFlow(p: { x: number; y: number }): { x: number; y: number };
  flowToScreen(p: { x: number; y: number }): { x: number; y: number };
  setViewport(v: { x: number; y: number; zoom: number }): void;
  getViewport(): { x: number; y: number; zoom: number };
  root(): HTMLElement | null;
}

const noop = () => {};
export const view: ViewApi = {
  zoomIn: noop,
  zoomOut: noop,
  zoomTo: noop,
  fitAll: noop,
  fitSelection: noop,
  center: () => ({ x: 0, y: 0 }),
  zoom: () => 1,
  screenToFlow: (p) => p,
  flowToScreen: (p) => p,
  setViewport: noop,
  getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
  root: () => null,
};

/** Enter on a selection edits its label, like JojoPen. Tables edit their name. */
export function startEdit() {
  const { selection, scene } = getState();
  if (selection.length !== 1) return;
  const el = scene.elements[selection[0]!];
  if (!el) return;
  if (el.kind === "stroke") return;
  if (
    el.kind === "wire" &&
    !["button", "input", "nav", "tabs", "card"].includes(el.widget)
  )
    return;
  if (isNode(el) && el.locked) {
    toast("Locked. Unlock to edit (Ctrl+Shift+L)");
    return;
  }
  setState({ editing: el.kind === "table" ? `${el.id}#name` : el.id });
}

export function openPicker(mode: "box" | "icon" = "box") {
  setState({ picker: { open: true, mode }, editing: null });
}
export function closePicker() {
  setState({ picker: { ...getState().picker, open: false } });
}

/** Insert the picked icon at the viewport centre and select it (Enter again edits the label). */
export function insertPick(
  icon: IconDef | null,
  query: string,
  mode: "box" | "icon",
) {
  const c = view.center();
  const { font } = getState();
  let el: NewNode;
  if (mode === "icon" && icon) {
    const s = 88;
    el = {
      kind: "icon",
      icon: icon.id,
      x: c.x - s / 2,
      y: c.y - s / 2,
      w: s,
      h: s,
    };
  } else {
    const label = icon ? icon.label : query.trim() || "Box";
    el = newBoxFromPicker(label, icon?.id, c, font) as NewNode;
  }
  addNodes([el]);
  setState({ picker: { open: false, mode }, tool: "select" });
}

let tidying = false;
export async function runTidy() {
  if (tidying) return;
  const { scene, selection } = getState();
  const nodeIds = selection.filter((id) => isNode(scene.elements[id]));
  tidying = true;
  try {
    const t0 = performance.now();
    const res = await tidyUp(scene, nodeIds.length > 1 ? nodeIds : undefined);
    if (!res.ops.length) {
      toast("Nothing to tidy");
      return;
    }
    if (getState().scene !== scene) {
      toast("Canvas changed while arranging. Run Tidy up again.");
      return;
    }
    const r = commit(res.ops);
    if (r.ok) {
      toast(
        `Tidied ${res.nodes} nodes · ${Math.round(performance.now() - t0)} ms`,
      );
      setTimeout(() => view.fitAll(), 30);
    }
  } finally {
    tidying = false;
  }
}

/** Bounds of the current selection, including the endpoints of selected connectors. */
export function selectionBounds() {
  const { scene, selection } = getState();
  const ids = new Set<string>();
  for (const id of selection) {
    const e = scene.elements[id];
    if (isEdge(e)) {
      ids.add(e.from.id);
      ids.add(e.to.id);
    } else if (e) ids.add(id);
  }
  return bounds(scene, [...ids]);
}

/** True when a node sits fully inside the container (used by drop-to-group). */
export function centerInside(
  scene: ReturnType<typeof getState>["scene"],
  id: string,
  containerId: string,
) {
  const n = scene.elements[id];
  const c = scene.elements[containerId];
  if (!isNode(n) || !isNode(c)) return false;
  const p = absPos(scene, id);
  const q = absPos(scene, containerId);
  const cx = p.x + n.w / 2;
  const cy = p.y + n.h / 2;
  return cx >= q.x && cx <= q.x + c.w && cy >= q.y && cy <= q.y + c.h;
}
