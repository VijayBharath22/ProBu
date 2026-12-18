import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
} from "react";
import { view } from "./actions";
import { strokeOutline } from "./nodes";
import { absPos, newId, type NewNode, type Op, type StrokeEl } from "./scene";
import {
  beginGesture,
  commit,
  endGesture,
  getState,
  setState,
  setTool,
  useCanvas,
  type Tool,
} from "./store";
import { roleVars } from "./parts";

const CREATE = new Set<Tool>([
  "rectangle",
  "ellipse",
  "diamond",
  "cylinder",
  "frame",
  "text",
  "sticky",
  "image",
  "pen",
  "eraser",
]);

export function ToolLayer({
  uploadImage,
}: {
  uploadImage?: (file: File) => void;
}) {
  const tool = useCanvas((s) => s.tool);
  if (tool === "image" && uploadImage)
    return <ImagePicker uploadImage={uploadImage} />;
  if (!CREATE.has(tool)) return null;
  if (tool === "pen") return <PenLayer />;
  if (tool === "eraser") return <EraserLayer />;
  return <ShapeLayer tool={tool} />;
}

function ImagePicker({ uploadImage }: { uploadImage: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const picker = input.current;
    if (!picker) return;
    const cancel = () => setTool("select");
    picker.addEventListener("cancel", cancel);
    picker.click();
    return () => picker.removeEventListener("cancel", cancel);
  }, []);
  return (
    <input
      ref={input}
      type="file"
      aria-label="Choose a Canvas image"
      accept="image/png,image/jpeg,image/webp"
      className="sr-only"
      onChange={(e) => {
        const file = e.target.files?.[0];
        setTool("select");
        if (file) uploadImage(file);
      }}
    />
  );
}

// ---- shape, frame, text, sticky, image placeholder -------------------------------------------------
const DEFAULT_SIZE: Partial<Record<Tool, [number, number]>> = {
  rectangle: [160, 64],
  ellipse: [170, 90],
  diamond: [160, 104],
  cylinder: [132, 96],
  frame: [480, 320],
  text: [40, 30],
  sticky: [210, 150],
  image: [200, 140],
};

const tones = ["yellow", "green", "pink", "blue"] as const;
let stickyCount = 0;

function createFor(tool: Tool, x: number, y: number, w: number, h: number) {
  const base = { x, y, w, h };
  let el: NewNode;
  const ops: Op[] = [];
  let id: string | undefined;
  switch (tool) {
    case "rectangle":
    case "ellipse":
    case "diamond":
    case "cylinder":
      el = { kind: "box", shape: tool, role: "neutral", label: "", ...base };
      break;
    case "frame":
      id = newId("frame");
      el = { id, kind: "frame", title: "Diagram", ...base };
      break;
    case "text":
      el = { kind: "text", text: "", size: 22, ...base };
      break;
    case "sticky":
      el = {
        kind: "sticky",
        text: "",
        tone: tones[stickyCount++ % tones.length]!,
        rotate: -1.5,
        ...base,
      };
      break;
    case "image":
      el = { kind: "wire", widget: "image", label: "", ...base };
      break;
    default:
      return;
  }
  ops.push({ op: "add", el });
  if (id) ops.push({ op: "reorder", ids: [id], to: "back" });
  const r = commit(ops, { select: "created" });
  if (r.ok) {
    const created = r.created[0]!;
    setTool("select");
    // Text, sticky and shapes start in label editing; frames and images do not need text.
    if (tool !== "image") setState({ editing: created });
  }
}

function ShapeLayer({ tool }: { tool: Tool }) {
  const [rect, setRect] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const el = useRef<HTMLDivElement>(null);
  const local = (e: RPointerEvent) => {
    const r = el.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  return (
    <div
      ref={el}
      className="cpoc-tool-layer"
      data-tool={tool}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = local(e);
        start.current = { x: e.clientX, y: e.clientY };
        setRect({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      }}
      onPointerMove={(e) => {
        if (!start.current || !rect) return;
        const p = local(e);
        setRect({ ...rect, x1: p.x, y1: p.y });
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        setRect(null);
        if (!s) return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        const a = view.screenToFlow(s);
        if (Math.hypot(dx, dy) < 6 || tool === "text") {
          const [w, h] = DEFAULT_SIZE[tool] ?? [160, 64];
          createFor(
            tool,
            Math.round(a.x - w / 2),
            Math.round(a.y - h / 2),
            w,
            h,
          );
          return;
        }
        const b = view.screenToFlow({ x: e.clientX, y: e.clientY });
        const x = Math.round(Math.min(a.x, b.x));
        const y = Math.round(Math.min(a.y, b.y));
        createFor(
          tool,
          x,
          y,
          Math.max(40, Math.round(Math.abs(b.x - a.x))),
          Math.max(28, Math.round(Math.abs(b.y - a.y))),
        );
      }}
    >
      {rect ? (
        <svg aria-hidden="true">
          <rect
            className="cpoc-rubber"
            x={Math.min(rect.x0, rect.x1)}
            y={Math.min(rect.y0, rect.y1)}
            width={Math.abs(rect.x1 - rect.x0)}
            height={Math.abs(rect.y1 - rect.y0)}
            rx={tool === "ellipse" ? Math.abs(rect.x1 - rect.x0) / 2 : 4}
          />
        </svg>
      ) : null}
    </div>
  );
}

// ---- pen -------------------------------------------------------------------------------------------
export const PEN_SIZE = 5;

function PenLayer() {
  const role = useCanvas((s) => s.penColor);
  const path = useRef<SVGPathElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const pts = useRef<number[]>([]);
  const raf = useRef(0);
  const drawing = useRef(false);

  const paint = () => {
    raf.current = 0;
    const p = path.current;
    if (!p) return;
    p.setAttribute(
      "d",
      strokeOutline(pts.current, PEN_SIZE * view.zoom(), true),
    );
  };
  const push = (x: number, y: number) => {
    const a = pts.current;
    const n = a.length;
    if (
      n >= 2 &&
      Math.abs(a[n - 2]! - x) < 0.5 &&
      Math.abs(a[n - 1]! - y) < 0.5
    )
      return;
    a.push(x, y);
  };

  return (
    <div
      ref={layer}
      className="cpoc-tool-layer"
      data-tool="pen"
      style={roleVars(role)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = layer.current!.getBoundingClientRect();
        pts.current = [];
        push(e.clientX - r.left, e.clientY - r.top);
        drawing.current = true;
        raf.current ||= requestAnimationFrame(paint);
      }}
      onPointerMove={(e) => {
        if (!drawing.current) return;
        const r = layer.current!.getBoundingClientRect();
        const evs = e.nativeEvent.getCoalescedEvents?.() ?? [];
        if (evs.length)
          for (const c of evs) push(c.clientX - r.left, c.clientY - r.top);
        else push(e.clientX - r.left, e.clientY - r.top);
        raf.current ||= requestAnimationFrame(paint);
      }}
      onPointerUp={(e) => {
        if (!drawing.current) return;
        drawing.current = false;
        const r = layer.current!.getBoundingClientRect();
        push(e.clientX - r.left, e.clientY - r.top);
        const screen = pts.current;
        pts.current = [];
        if (raf.current) cancelAnimationFrame(raf.current);
        raf.current = 0;
        path.current?.setAttribute("d", "");
        if (screen.length < 4) return;
        // Convert to flow space and drop points closer than ~1.2 flow units.
        const flow: number[] = [];
        for (let i = 0; i < screen.length; i += 2) {
          const f = view.screenToFlow({
            x: screen[i]! + r.left,
            y: screen[i + 1]! + r.top,
          });
          const n = flow.length;
          if (
            n >= 2 &&
            Math.hypot(flow[n - 2]! - f.x, flow[n - 1]! - f.y) < 1.2
          )
            continue;
          flow.push(f.x, f.y);
        }
        if (flow.length < 4) return;
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (let i = 0; i < flow.length; i += 2) {
          x0 = Math.min(x0, flow[i]!);
          y0 = Math.min(y0, flow[i + 1]!);
          x1 = Math.max(x1, flow[i]!);
          y1 = Math.max(y1, flow[i + 1]!);
        }
        const rel: number[] = [];
        for (let i = 0; i < flow.length; i += 2)
          rel.push(
            Math.round((flow[i]! - x0) * 10) / 10,
            Math.round((flow[i + 1]! - y0) * 10) / 10,
          );
        const el: NewNode = {
          kind: "stroke",
          pts: rel,
          role,
          size: PEN_SIZE,
          x: x0,
          y: y0,
          w: Math.max(1, x1 - x0),
          h: Math.max(1, y1 - y0),
        } satisfies Omit<StrokeEl, "id" | "version">;
        commit([{ op: "add", el }], { select: "keep" });
      }}
    >
      <svg aria-hidden="true">
        <path ref={path} className="cpoc-live-stroke" />
      </svg>
    </div>
  );
}

// ---- eraser ----------------------------------------------------------------------------------------
const ERASER_R = 12;

function segDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2
    ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2))
    : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Pen strokes under the eraser ring. Cheap bounding-box reject, then point/segment distance. */
export function strokesAt(fx: number, fy: number, r: number): string[] {
  const { scene } = getState();
  const hit: string[] = [];
  for (const id of scene.order) {
    const e = scene.elements[id];
    if (!e || e.kind !== "stroke") continue;
    const p = absPos(scene, id);
    const m = r + e.size;
    if (
      fx < p.x - m ||
      fx > p.x + e.w + m ||
      fy < p.y - m ||
      fy > p.y + e.h + m
    )
      continue;
    const a = e.pts;
    const reach = r + e.size / 2;
    for (let i = 0; i + 3 < a.length; i += 2) {
      if (
        segDist(fx - p.x, fy - p.y, a[i]!, a[i + 1]!, a[i + 2]!, a[i + 3]!) <=
        reach
      ) {
        hit.push(id);
        break;
      }
    }
  }
  return hit;
}

function EraserLayer() {
  const ring = useRef<SVGCircleElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const down = useRef(false);
  const erase = (cx: number, cy: number) => {
    const f = view.screenToFlow({ x: cx, y: cy });
    const ids = strokesAt(f.x, f.y, ERASER_R / view.zoom());
    if (ids.length) commit(ids.map((id): Op => ({ op: "delete", id })));
  };
  const move = (cx: number, cy: number) => {
    const r = layer.current!.getBoundingClientRect();
    ring.current?.setAttribute("cx", String(cx - r.left));
    ring.current?.setAttribute("cy", String(cy - r.top));
  };
  return (
    <div
      ref={layer}
      className="cpoc-tool-layer"
      data-tool="eraser"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        down.current = true;
        beginGesture();
        erase(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        move(e.clientX, e.clientY);
        if (down.current) erase(e.clientX, e.clientY);
      }}
      onPointerUp={() => {
        if (!down.current) return;
        down.current = false;
        endGesture();
      }}
    >
      <svg aria-hidden="true">
        <circle
          ref={ring}
          className="cpoc-eraser-ring"
          r={ERASER_R}
          cx={-50}
          cy={-50}
        />
      </svg>
    </div>
  );
}
