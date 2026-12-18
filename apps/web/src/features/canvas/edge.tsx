import { memo, useMemo } from "react";
import {
  type ConnectionLineComponentProps,
  type EdgeProps,
} from "@xyflow/react";
import { absPos, isNode, type EdgeEl, type Scene, type TableEl } from "./scene";
import { InlineEdit, commitText, strokeFor } from "./parts";
import {
  cardinalitySegs,
  portAnchor,
  route,
  type Anchor,
  type Rect,
  type Routed,
} from "./router";
import { arrowHeadSegs, roundedPolyline, type Seg } from "./sketch";
import { getState, useCanvas } from "./store";
import { fontScale } from "./registry";
import { measure } from "./registry";

export function rectOf(scene: Scene, id: string): Rect | null {
  const e = scene.elements[id];
  if (!isNode(e)) return null;
  const p = absPos(scene, id);
  return { x: p.x, y: p.y, w: e.w, h: e.h };
}

function portOf(
  scene: Scene,
  nodeId: string,
  port: string | undefined,
  towards: Rect,
): Anchor | undefined {
  if (!port) return undefined;
  const n = scene.elements[nodeId];
  if (n?.kind !== "table") return undefined;
  const i = (n as TableEl).columns.findIndex((c) => c.id === port);
  const r = rectOf(scene, nodeId);
  if (i < 0 || !r) return undefined;
  return portAnchor(r, i, towards);
}

export function edgeRoute(scene: Scene, e: EdgeEl): Routed | null {
  const a = rectOf(scene, e.from.id);
  const b = rectOf(scene, e.to.id);
  if (!a || !b) return null;
  return route(
    e.route,
    a,
    b,
    portOf(scene, e.from.id, e.from.port, b),
    portOf(scene, e.to.id, e.to.port, a),
  );
}

/** Cheap change key: the edge only re-renders when its own geometry or version changes. */
function edgeKey(scene: Scene, id: string): string {
  const e = scene.elements[id];
  if (!e || e.kind !== "edge") return "";
  const a = rectOf(scene, e.from.id);
  const b = rectOf(scene, e.to.id);
  if (!a || !b) return "";
  const ta = scene.elements[e.from.id];
  const tb = scene.elements[e.to.id];
  const cols = `${ta?.kind === "table" ? ta.columns.length : ""}${tb?.kind === "table" ? tb.columns.length : ""}`;
  return `${e.version}|${a.x},${a.y},${a.w},${a.h}|${b.x},${b.y},${b.w},${b.h}|${cols}`;
}

export function edgeSegs(
  r: Routed,
  e: Pick<EdgeEl, "route" | "head" | "card">,
): { line: Seg[]; head: Seg[]; marks: Seg[] } {
  const line: Seg[] = r.curve
    ? [r.curve]
    : e.route === "straight"
      ? [r.pts]
      : roundedPolyline(r.pts, 12);
  const head: Seg[] = [];
  const last = r.curve
    ? r.curve[r.curve.length - 2]!
    : r.pts[r.pts.length - 2]!;
  const end = r.curve ? r.curve[r.curve.length - 1]! : r.pts[r.pts.length - 1]!;
  const first = r.curve ? r.curve[1]! : r.pts[1]!;
  const start = r.curve ? r.curve[0]! : r.pts[0]!;
  const marks: Seg[] = [];
  if (e.card?.to) marks.push(...cardinalitySegs(e.card.to, end, r.end.side));
  else if (e.head !== "none") head.push(...arrowHeadSegs(end, last));
  if (e.card?.from)
    marks.push(...cardinalitySegs(e.card.from, start, r.start.side));
  else if (e.head === "both") head.push(...arrowHeadSegs(start, first));
  return { line, head, marks };
}

const SketchEdge = memo(function SketchEdge({ id, selected }: EdgeProps) {
  const key = useCanvas((s) => edgeKey(s.scene, id));
  const editing = useCanvas((s) => s.editing === id);
  const renderer = useCanvas((s) => s.renderer);
  const rough = useCanvas((s) => s.rough);
  const font = useCanvas((s) => s.font);
  const scene = getState().scene;
  const e = scene.elements[id];
  const built = useMemo(() => {
    if (!e || e.kind !== "edge") return null;
    const r = edgeRoute(getState().scene, e);
    if (!r) return null;
    const segs = edgeSegs(r, e);
    const rk =
      r.pts.map((p) => `${Math.round(p[0])},${Math.round(p[1])}`).join(";") +
      e.route;
    const box = { w: 600, h: 400 };
    const dashed = e.style !== "solid";
    const line = strokeFor(
      dashed && renderer === "lite" ? "lite" : renderer,
      dashed ? rough : rough,
      `l:${rk}:${dashed}`,
      id,
      1.7,
      box,
      () => segs.line,
    );
    const head = strokeFor(
      renderer,
      rough,
      `h:${rk}`,
      `${id}h`,
      1.7,
      box,
      () => [...segs.head, ...segs.marks],
    );
    const d = r.curve
      ? "M" +
        r.curve.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")
      : "M" +
        r.pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L");
    return { r, line, head, hit: d, edge: e };
  }, [key, renderer, rough, id]);
  if (!built || !e || e.kind !== "edge") return null;
  const { r, line, head, hit } = built;
  const label = e.label ?? "";
  const lw = label ? measure(label, 15, font) * 1 + 16 : 0;
  const fs = 15 * fontScale[font];
  return (
    <g
      className="cpoc-edge"
      data-selected={selected || undefined}
      data-style={e.style}
    >
      <path
        d={hit}
        className="react-flow__edge-interaction cpoc-edge-hit"
        fill="none"
        strokeWidth={18}
      />
      {line.d ? (
        <path
          d={line.d}
          className="cpoc-edge-line"
          strokeDasharray={
            e.style === "dashed"
              ? "7 7"
              : e.style === "dotted"
                ? "2 6"
                : undefined
          }
        />
      ) : (
        <g
          className="cpoc-edge-line-ink"
          dangerouslySetInnerHTML={{ __html: line.html ?? "" }}
        />
      )}
      {head.d ? (
        <path d={head.d} className="cpoc-edge-head" />
      ) : (
        <g
          className="cpoc-edge-line-ink"
          dangerouslySetInnerHTML={{ __html: head.html ?? "" }}
        />
      )}
      {selected ? (
        <>
          <circle
            cx={r.start.p[0]}
            cy={r.start.p[1]}
            r={4.5}
            className="cpoc-edge-dot"
          />
          <circle
            cx={r.end.p[0]}
            cy={r.end.p[1]}
            r={4.5}
            className="cpoc-edge-dot"
          />
        </>
      ) : null}
      {editing ? (
        <foreignObject
          x={r.label[0] - 70}
          y={r.label[1] - 14}
          width={140}
          height={32}
        >
          <InlineEdit
            value={label}
            className="cpoc-edge-edit"
            multiline={false}
            onDone={(v) =>
              commitText(
                id,
                "label",
                v === null
                  ? null
                  : v.trim() || (undefined as unknown as string),
              )
            }
          />
        </foreignObject>
      ) : label ? (
        <g
          className="cpoc-edge-label"
          transform={`translate(${r.label[0]} ${r.label[1]})`}
        >
          <rect
            x={-lw / 2}
            y={-11}
            width={lw}
            height={22}
            rx={6}
            className="cpoc-edge-plate"
          />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            y={1}
            fontSize={fs}
          >
            {label}
          </text>
        </g>
      ) : null}
    </g>
  );
});

export const edgeTypes = { sketch: SketchEdge };

/** Live preview while dragging out a connector: same router, same sketch strokes. */
export function ConnectionLine({
  fromNode,
  fromHandle,
  toNode,
  toX,
  toY,
}: ConnectionLineComponentProps) {
  const scene = getState().scene;
  const a = rectOf(scene, fromNode.id);
  if (!a) return null;
  const target = toNode ? rectOf(scene, toNode.id) : null;
  const b: Rect = target ?? { x: toX, y: toY, w: 0, h: 0 };
  const fh = fromHandle?.id ?? "";
  const pa = fh.startsWith("col:")
    ? portOf(scene, fromNode.id, fh.slice(4), b)
    : undefined;
  const r = route("elbow", a, b, pa, undefined);
  const segs = roundedPolyline(r.pts, 12);
  const head = arrowHeadSegs(
    r.pts[r.pts.length - 1]!,
    r.pts[r.pts.length - 2]!,
  );
  const st = strokeFor(
    "lite",
    1,
    `cl:${r.pts.map((p) => `${Math.round(p[0])},${Math.round(p[1])}`).join(";")}`,
    "preview",
    1.8,
    { w: 10, h: 10 },
    () => [...segs, ...head],
  );
  return (
    <g className="cpoc-connection-preview">
      <path d={st.d} className="cpoc-edge-line" />
      <circle
        cx={r.pts[0]![0]}
        cy={r.pts[0]![1]}
        r={4.5}
        className="cpoc-edge-dot"
      />
      {toNode ? (
        <circle
          cx={r.end.p[0]}
          cy={r.end.p[1]}
          r={5}
          className="cpoc-edge-dot cpoc-edge-dot-snap"
        />
      ) : null}
    </g>
  );
}
