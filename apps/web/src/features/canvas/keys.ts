import { useEffect } from "react";
import { openPicker, startEdit, view } from "./actions";
import {
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  getState,
  groupSelection,
  nudge,
  paste,
  redo,
  reorder,
  select,
  selectAll,
  setState,
  setTool,
  toast,
  toggleLock,
  undo,
  ungroupSelection,
  type Tool,
} from "./store";

export const GRID = 16;

const toolKeys: Record<string, Tool> = {
  v: "select",
  "1": "select",
  h: "hand",
  r: "rectangle",
  o: "ellipse",
  d: "diamond",
  c: "cylinder",
  a: "arrow",
  l: "line",
  t: "text",
  p: "pen",
  s: "sticky",
  i: "image",
  f: "frame",
  e: "eraser",
};

/** True when the key event came from something the user is typing into. */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function handle(e: KeyboardEvent) {
  // Never act while typing: label editor, picker search, any input.
  if (isTypingTarget(e.target) || e.isComposing) return;
  const s = getState();
  if (s.picker.open) return; // the picker owns the keyboard
  if (s.editing) return; // an inline editor owns the keyboard
  if (s.shortcuts) {
    if (e.key === "Escape" || e.key === "?") {
      e.preventDefault();
      setState({ shortcuts: false });
    }
    return;
  }

  const mod = e.ctrlKey || e.metaKey;
  const k = e.key;
  const lk = k.length === 1 ? k.toLowerCase() : k;

  if (e.altKey && e.code === "KeyZ") {
    e.preventDefault();
    const zen = !s.zen;
    setState({ zen });
    toast(zen ? "Zen mode · Alt+Z to exit" : "UI restored");
    return;
  }

  if (mod) {
    switch (true) {
      case lk === "z":
        e.preventDefault();
        return e.shiftKey ? redo() : undo();
      case lk === "y":
        e.preventDefault();
        return redo();
      case lk === "c":
        return void (e.preventDefault(), copySelection());
      case lk === "x":
        return void (e.preventDefault(), cutSelection());
      case lk === "v":
        if (s.imageBase) return;
        return void (e.preventDefault(), paste());
      case lk === "d":
        return void (e.preventDefault(), duplicateSelection());
      case lk === "a":
        return void (e.preventDefault(), selectAll());
      case lk === "g":
        e.preventDefault();
        return e.shiftKey ? ungroupSelection() : groupSelection();
      case e.code === "BracketRight":
        e.preventDefault();
        return reorder(e.shiftKey ? "front" : "forward");
      case e.code === "BracketLeft":
        e.preventDefault();
        return reorder(e.shiftKey ? "back" : "backward");
      case lk === "l" && e.shiftKey:
        return void (e.preventDefault(), toggleLock());
      case lk === "=" || lk === "+":
        return void (e.preventDefault(), view.zoomIn());
      case lk === "-" || lk === "_":
        return void (e.preventDefault(), view.zoomOut());
      case e.code === "Quote" && e.shiftKey: {
        e.preventDefault();
        const dots = !s.dots;
        setState({ dots });
        return toast(dots ? "Dots on" : "Dots off");
      }
      case e.code === "Quote": {
        e.preventDefault();
        const snap = !s.snap;
        setState({ snap });
        return toast(snap ? "Snap on" : "Snap off");
      }
      case lk === "k" || lk === "e" || lk === "i" || k === "Enter":
        e.preventDefault();
        return toast(
          "Panels (palette, diagram code, export) are deferred in this POC",
        );
      default:
        return;
    }
  }
  if (e.altKey) return;

  if (e.shiftKey && e.code === "Digit0")
    return void (e.preventDefault(), view.zoomTo(1));
  if (e.shiftKey && e.code === "Digit1")
    return void (e.preventDefault(), view.fitAll());
  if (e.shiftKey && e.code === "Digit2")
    return void (e.preventDefault(), view.fitSelection());

  switch (k) {
    case "/":
      e.preventDefault();
      return openPicker("box");
    case "?":
      e.preventDefault();
      return setState({ shortcuts: true });
    case "Enter":
      e.preventDefault();
      return startEdit();
    case "Delete":
    case "Backspace":
      e.preventDefault();
      return deleteSelection();
    case "Escape":
      if (s.tool !== "select") setTool("select");
      else if (s.selection.length) select([]);
      return;
    case "ArrowLeft":
    case "ArrowRight":
    case "ArrowUp":
    case "ArrowDown": {
      if (!s.selection.length) return;
      e.preventDefault();
      const d = e.shiftKey ? 1 : GRID;
      return nudge(
        k === "ArrowLeft" ? -d : k === "ArrowRight" ? d : 0,
        k === "ArrowUp" ? -d : k === "ArrowDown" ? d : 0,
      );
    }
  }

  if (e.shiftKey || e.repeat) return;
  if (lk === "k") return toast("Laser pointer is deferred in this POC");
  const tool = toolKeys[lk];
  if (tool) setTool(tool);
}

export function useShortcuts() {
  useEffect(() => {
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
}
