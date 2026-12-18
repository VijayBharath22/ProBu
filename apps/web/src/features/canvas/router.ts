import type { Cardinality } from "./scene";
import type { Pt, Seg } from "./sketch";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Side = "l" | "r" | "t" | "b";

export const TABLE_HEAD = 38;
export const TABLE_ROW = 30;

export interface Anchor {
  p: Pt;
  side: Side;
}

const sideDir: Record<Side, Pt> = {
  l: [-1, 0],
  r: [1, 0],
  t: [0, -1],
  b: [0, 1],
};

function sideAnchor(r: Rect, side: Side): Pt {
  switch (side) {
    case "l":
      return [r.x, r.y + r.h / 2];
    case "r":
      return [r.x + r.w, r.y + r.h / 2];
    case "t":
      return [r.x + r.w / 2, r.y];
    default:
      return [r.x + r.w / 2, r.y + r.h];
  }
}

export function pickSides(a: Rect, b: Rect): [Side, Side] {
  const gap = 18;
  if (a.x + a.w + gap <= b.x) return ["r", "l"];
  if (b.x + b.w + gap <= a.x) return ["l", "r"];
  if (a.y + a.h + gap <= b.y) return ["b", "t"];
  if (b.y + b.h + gap <= a.y) return ["t", "b"];
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  return dx >= 0 ? ["r", "r"] : ["l", "l"];
}

/** Anchor for a table column port: the row's mid-height on the table's left or right edge. */
export function portAnchor(table: Rect, index: number, towards: Rect): Anchor {
  const y = table.y + TABLE_HEAD + index * TABLE_ROW + TABLE_ROW / 2;
  const tc = towards.x + towards.w / 2;
  const left = tc < table.x + table.w / 2;
  return { p: [left ? table.x : table.x + table.w, y], side: left ? "l" : "r" };
}

export interface Routed {
  pts: Pt[];
  /** Smooth curve samples when route is "curved". */
  curve?: Seg;
  start: Anchor;
  end: Anchor;
  label: Pt;
}

const GAP = 26;

function elbow(a: Anchor, b: Anchor): Pt[] {
  const [ax, ay] = a.p;
  const [bx, by] = b.p;
  const horizA = a.side === "l" || a.side === "r";
  const horizB = b.side === "l" || b.side === "r";
  if (horizA && horizB) {
    if (a.side !== b.side) {
      if (Math.abs(ay - by) < 2) return [a.p, b.p];
      const mid = (ax + bx) / 2;
      return [a.p, [mid, ay], [mid, by], b.p];
    }
    const out =
      a.side === "r" ? Math.max(ax, bx) + GAP : Math.min(ax, bx) - GAP;
    return [a.p, [out, ay], [out, by], b.p];
  }
  if (!horizA && !horizB) {
    if (a.side !== b.side) {
      if (Math.abs(ax - bx) < 2) return [a.p, b.p];
      const mid = (ay + by) / 2;
      return [a.p, [ax, mid], [bx, mid], b.p];
    }
    const out =
      a.side === "b" ? Math.max(ay, by) + GAP : Math.min(ay, by) - GAP;
    return [a.p, [ax, out], [bx, out], b.p];
  }
  return horizA ? [a.p, [bx, ay], b.p] : [a.p, [ax, by], b.p];
}

function cleanup(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (
      last &&
      Math.abs(last[0] - p[0]) < 0.5 &&
      Math.abs(last[1] - p[1]) < 0.5
    )
      continue;
    out.push(p);
  }
  // drop collinear middle points
  for (let i = out.length - 2; i > 0; i--) {
    const a = out[i - 1]!;
    const b = out[i]!;
    const c = out[i + 1]!;
    if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]))
      out.splice(i, 1);
  }
  return out;
}

function labelPoint(pts: Pt[]): Pt {
  let best = 0;
  let bestLen = -1;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(
      pts[i + 1]![0] - pts[i]![0],
      pts[i + 1]![1] - pts[i]![1],
    );
    const weight = i === pts.length - 2 ? l - 24 : l;
    if (weight > bestLen) {
      bestLen = weight;
      best = i;
    }
  }
  const a = pts[best]!;
  const b = pts[best + 1]!;
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

export function route(
  kind: "elbow" | "curved" | "straight",
  a: Rect,
  b: Rect,
  pa?: Anchor,
  pb?: Anchor,
): Routed {
  const [sa, sb] = pickSides(a, b);
  const start: Anchor = pa ?? { p: sideAnchor(a, sa), side: sa };
  const end: Anchor = pb ?? { p: sideAnchor(b, sb), side: sb };
  if (kind === "straight") {
    const pts: Pt[] = [start.p, end.p];
    return { pts, start, end, label: labelPoint(pts) };
  }
  if (kind === "curved") {
    const d = Math.max(
      40,
      Math.hypot(end.p[0] - start.p[0], end.p[1] - start.p[1]) * 0.4,
    );
    const c1: Pt = [
      start.p[0] + sideDir[start.side][0] * d,
      start.p[1] + sideDir[start.side][1] * d,
    ];
    const c2: Pt = [
      end.p[0] + sideDir[end.side][0] * d,
      end.p[1] + sideDir[end.side][1] * d,
    ];
    const curve: Seg = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const u = 1 - t;
      curve.push([
        u * u * u * start.p[0] +
          3 * u * u * t * c1[0] +
          3 * u * t * t * c2[0] +
          t * t * t * end.p[0],
        u * u * u * start.p[1] +
          3 * u * u * t * c1[1] +
          3 * u * t * t * c2[1] +
          t * t * t * end.p[1],
      ]);
    }
    return { pts: [start.p, end.p], curve, start, end, label: curve[9]! };
  }
  const pts = cleanup(elbow(start, end));
  return { pts, start, end, label: labelPoint(pts) };
}

/** Crow's-foot style cardinality marker drawn at an anchor, pointing out of the table. */
export function cardinalitySegs(c: Cardinality, at: Pt, side: Side): Seg[] {
  const [dx, dy] = sideDir[side];
  const nx = -dy;
  const ny = dx;
  const out: Seg[] = [];
  const along = (d: number, w = 0): Pt => [
    at[0] + dx * d + nx * w,
    at[1] + dy * d + ny * w,
  ];
  const many = c === "N" || c === "0..N" || c === "1..N";
  const optional = c === "0..1" || c === "0..N";
  if (many) {
    out.push([along(11, 0), along(0, -7)]);
    out.push([along(11, 0), along(0, 7)]);
    out.push([along(11, 0), along(0, 0)]);
    if (c === "1..N") out.push([along(16, -6), along(16, 6)]);
  } else {
    out.push([along(12, -6), along(12, 6)]);
    if (!optional) out.push([along(17, -6), along(17, 6)]);
  }
  if (optional) {
    const cx = along(many ? 20 : 20, 0);
    const ring: Seg = [];
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ring.push([cx[0] + Math.cos(a) * 4, cx[1] + Math.sin(a) * 4]);
    }
    out.push(ring);
  }
  return out;
}

export const sideNormal = (s: Side) => sideDir[s];
