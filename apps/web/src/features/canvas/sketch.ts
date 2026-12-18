/**
 * Sketch geometry + the lightweight seeded two-pass renderer.
 *
 * Shapes are described as "segments" (polylines: 2 points = straight edge, more = a curve).
 * A renderer turns segments into strokes. The lite renderer draws each segment twice with small
 * seeded offsets and bow (the technique visible in JojoPen's exported SVG); the ink renderer
 * (ink-render.ts) feeds the same segments to lib/ink. The fill is always a clean smooth path.
 */
export type Pt = [number, number];
export type Seg = Pt[];

// ---- seeded randomness --------------------------------------------------------------------------
export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export interface Rng {
  next(): number;
  range(a: number, b: number): number;
  g(): number;
}
export function rng(seed: number | string): Rng {
  let s = typeof seed === "string" ? hash(seed) : seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    g: () => next() + next() + next() - 1.5, // ~[-1.5,1.5] bell-ish
  };
}

const f = (n: number) => {
  const s = n.toFixed(1);
  return s.endsWith(".0") ? s.slice(0, -2) : s;
};
const P = (p: Pt) => `${f(p[0])} ${f(p[1])}`;

// ---- geometry -----------------------------------------------------------------------------------
/** Closed polygon with rounded corners → alternating straight and arc segments. */
export function roundedPolygon(verts: Pt[], radius: number): Seg[] {
  const n = verts.length;
  const segs: Seg[] = [];
  const corner = verts.map((v, i) => {
    const prev = verts[(i + n - 1) % n]!;
    const next = verts[(i + 1) % n]!;
    const d1 = Math.hypot(v[0] - prev[0], v[1] - prev[1]);
    const d2 = Math.hypot(next[0] - v[0], next[1] - v[1]);
    const r = Math.min(radius, d1 / 2.05, d2 / 2.05);
    const u1: Pt = [(prev[0] - v[0]) / d1, (prev[1] - v[1]) / d1];
    const u2: Pt = [(next[0] - v[0]) / d2, (next[1] - v[1]) / d2];
    const a: Pt = [v[0] + u1[0] * r, v[1] + u1[1] * r];
    const b: Pt = [v[0] + u2[0] * r, v[1] + u2[1] * r];
    return { a, b, v, r };
  });
  for (let i = 0; i < n; i++) {
    const c = corner[i]!;
    const nx = corner[(i + 1) % n]!;
    // arc at this corner (quadratic through the vertex)
    const arc: Seg = [];
    const steps = Math.max(3, Math.min(10, Math.ceil(c.r / 4)));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x =
        (1 - t) * (1 - t) * c.a[0] + 2 * (1 - t) * t * c.v[0] + t * t * c.b[0];
      const y =
        (1 - t) * (1 - t) * c.a[1] + 2 * (1 - t) * t * c.v[1] + t * t * c.b[1];
      arc.push([x, y]);
    }
    if (c.r > 0.5) segs.push(arc);
    segs.push([c.b, nx.a]);
  }
  return segs;
}

export const rectSegs = (w: number, h: number, r: number): Seg[] =>
  roundedPolygon(
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    r,
  );

export const diamondSegs = (w: number, h: number): Seg[] =>
  roundedPolygon(
    [
      [w / 2, 0],
      [w, h / 2],
      [w / 2, h],
      [0, h / 2],
    ],
    Math.min(14, h * 0.22),
  );

export function ellipseSeg(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0 = 0,
  a1 = Math.PI * 2,
): Seg {
  const n = Math.max(
    10,
    Math.min(36, Math.ceil(((rx + ry) * Math.abs(a1 - a0)) / 14)),
  );
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

export function cylinderSegs(w: number, h: number): Seg[] {
  const ry = Math.min(h * 0.17, 20);
  return [
    ellipseSeg(w / 2, ry, w / 2, ry),
    [
      [0, ry],
      [0, h - ry],
    ],
    ellipseSeg(w / 2, h - ry, w / 2, ry, 0, Math.PI),
    [
      [w, h - ry],
      [w, ry],
    ],
  ];
}

export interface ShapeGeom {
  /** Clean closed path for the tinted fill. */
  fill: string;
  /** Segments to stroke. */
  segs: Seg[];
}

export function fillPath(segs: Seg[], closed = true): string {
  let d = "";
  let cur: Pt | undefined;
  for (const s of segs) {
    for (let i = 0; i < s.length; i++) {
      const p = s[i]!;
      if (!cur) d += `M${P(p)}`;
      else if (i > 0 || Math.hypot(p[0] - cur[0], p[1] - cur[1]) > 0.6)
        d += `L${P(p)}`;
      cur = p;
    }
  }
  return closed ? d + "Z" : d;
}

export function shapeGeom(shape: string, w: number, h: number): ShapeGeom {
  switch (shape) {
    case "ellipse": {
      const s = ellipseSeg(w / 2, h / 2, w / 2, h / 2);
      return { fill: fillPath([s]), segs: [s] };
    }
    case "diamond": {
      const segs = diamondSegs(w, h);
      return { fill: fillPath(segs), segs };
    }
    case "cylinder": {
      const ry = Math.min(h * 0.17, 20);
      const body = `M0 ${f(ry)}A${f(w / 2)} ${f(ry)} 0 0 1 ${f(w)} ${f(ry)}V${f(h - ry)}A${f(w / 2)} ${f(ry)} 0 0 1 0 ${f(h - ry)}Z`;
      const top = `M0 ${f(ry)}A${f(w / 2)} ${f(ry)} 0 0 0 ${f(w)} ${f(ry)}`;
      return { fill: body + top, segs: cylinderSegs(w, h) };
    }
    case "pill": {
      const segs = rectSegs(w, h, h / 2);
      return { fill: fillPath(segs), segs };
    }
    case "rectangle": {
      const segs = rectSegs(w, h, 3);
      return { fill: fillPath(segs), segs };
    }
    default: {
      const segs = rectSegs(w, h, Math.min(12, h * 0.24));
      return { fill: fillPath(segs), segs };
    }
  }
}

/** Orthogonal polyline with rounded corners as segments (open path). */
export function roundedPolyline(pts: Pt[], radius: number): Seg[] {
  if (pts.length < 2) return [];
  const segs: Seg[] = [];
  let start = pts[0]!;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!;
    const v = pts[i]!;
    const b = pts[i + 1]!;
    const d1 = Math.hypot(v[0] - a[0], v[1] - a[1]);
    const d2 = Math.hypot(b[0] - v[0], b[1] - v[1]);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 0.5 || d1 < 0.01 || d2 < 0.01) {
      segs.push([start, v]);
      start = v;
      continue;
    }
    const pa: Pt = [
      v[0] + ((a[0] - v[0]) / d1) * r,
      v[1] + ((a[1] - v[1]) / d1) * r,
    ];
    const pb: Pt = [
      v[0] + ((b[0] - v[0]) / d2) * r,
      v[1] + ((b[1] - v[1]) / d2) * r,
    ];
    if (Math.hypot(pa[0] - start[0], pa[1] - start[1]) > 0.5)
      segs.push([start, pa]);
    const arc: Seg = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      arc.push([
        (1 - t) * (1 - t) * pa[0] + 2 * (1 - t) * t * v[0] + t * t * pb[0],
        (1 - t) * (1 - t) * pa[1] + 2 * (1 - t) * t * v[1] + t * t * pb[1],
      ]);
    }
    segs.push(arc);
    start = pb;
  }
  segs.push([start, pts[pts.length - 1]!]);
  return segs;
}

export function arrowHeadSegs(tip: Pt, from: Pt, size = 11): Seg[] {
  const dx = tip[0] - from[0];
  const dy = tip[1] - from[1];
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  const ang = 0.5;
  const rot = (s: number): Pt => [
    tip[0] - size * (ux * Math.cos(s * ang) - uy * Math.sin(s * ang)),
    tip[1] - size * (uy * Math.cos(s * ang) + ux * Math.sin(s * ang)),
  ];
  return [
    [rot(1), tip],
    [rot(-1), tip],
  ];
}

// ---- lite two-pass renderer ---------------------------------------------------------------------
function jitter(p: Pt, r: Rng, o: number): Pt {
  return [p[0] + r.g() * o, p[1] + r.g() * o];
}

function curvePass(
  seg: Seg,
  r: Rng,
  off: number,
  bow: number,
  overshoot: boolean,
): string {
  if (seg.length === 2) {
    const a = seg[0]!;
    const b = seg[1]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const o = Math.min(off, len * 0.04 + 0.25);
    const over = overshoot ? r.range(0, Math.min(1.4, len * 0.05)) : 0;
    const s = jitter(
      [a[0] - ux * r.range(0, 0.6), a[1] - uy * r.range(0, 0.6)],
      r,
      o,
    );
    const e = jitter([b[0] + ux * over, b[1] + uy * over], r, o);
    const bw = r.g() * bow * Math.min(1, len / 90);
    const nx = -uy;
    const ny = ux;
    const t1 = r.range(0.25, 0.4);
    const t2 = r.range(0.62, 0.78);
    const c1: Pt = [
      s[0] + (e[0] - s[0]) * t1 + nx * bw + r.g() * o * 0.4,
      s[1] + (e[1] - s[1]) * t1 + ny * bw + r.g() * o * 0.4,
    ];
    const c2: Pt = [
      s[0] + (e[0] - s[0]) * t2 + nx * bw * 0.7 + r.g() * o * 0.4,
      s[1] + (e[1] - s[1]) * t2 + ny * bw * 0.7 + r.g() * o * 0.4,
    ];
    return `M${P(s)}C${P(c1)} ${P(c2)} ${P(e)}`;
  }
  const pts = seg.map((p) => jitter(p, r, off * 0.45));
  let d = `M${P(pts[0]!)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${P(c1)} ${P(c2)} ${P(p2)}`;
  }
  return d;
}

/** Two overlapping, slightly different passes over every segment. `rough` ≈ 1 matches JojoPen. */
export function liteStrokes(
  segs: Seg[],
  seed: string,
  rough = 1,
  passes = 2,
): string {
  const r = rng(seed);
  const off = 0.85 * rough;
  const bow = 1.3 * rough;
  let d = "";
  for (let pass = 0; pass < passes; pass++) {
    const start = Math.floor(r.next() * segs.length);
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[(start + i) % segs.length]!;
      d += curvePass(
        seg,
        r,
        off * (pass === 0 ? 1 : 1.25),
        bow * (pass === 0 ? 1 : 0.8),
        true,
      );
    }
  }
  return d;
}

// ---- cache -------------------------------------------------------------------------------------
export class LruCache<T> {
  private map = new Map<string, T>();
  hits = 0;
  misses = 0;
  constructor(private max = 4000) {}
  get(key: string): T | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.hits++;
      this.map.delete(key);
      this.map.set(key, v);
    } else this.misses++;
    return v;
  }
  set(key: string, v: T) {
    this.map.set(key, v);
    if (this.map.size > this.max)
      this.map.delete(this.map.keys().next().value as string);
  }
  clear() {
    this.map.clear();
    this.hits = 0;
    this.misses = 0;
  }
  get size() {
    return this.map.size;
  }
}
