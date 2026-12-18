import { Ink } from "@/lib/ink/builder";
import { pen } from "@/lib/ink/pens";
import type { PenSpec } from "@/lib/ink/types";
import type { Seg } from "./sketch";

/**
 * Adapter that draws sketch segments with the existing lib/ink felt-pen engine.
 * - "lean": the cheapest mode we could build from ink's own pen parameters (no halo, bleed,
 *   feathering, skipping or smear; no grain masks; low-detail tier).
 * - "full": ink's stock fine felt pen, still without grain masks.
 */
const lean = (width: number): PenSpec =>
  pen("ink", {
    color: "current",
    W: width,
    alpha: 1,
    halo: 0,
    bleed: 0,
    feather: 0,
    skip: 0,
    smear: 0,
    pool: 0,
    swell: 0,
    core: 0,
    dryAmt: 0,
    gaps: 0,
    wob: { amp: 0.7, wl: 60, tr: 0.1 },
    step: 3,
  });
const full = (width: number): PenSpec =>
  pen("ink.fine", { color: "current", W: width });

export interface InkOut {
  html: string;
  pathCount: number;
  chars: number;
}

export function inkStrokes(
  segs: Seg[],
  seed: string,
  width: number,
  mode: "lean" | "full",
  box: { w: number; h: number },
): InkOut {
  const ink = new Ink(seed, { tier: "lo", grain: false });
  const spec = mode === "lean" ? lean(width) : full(width);
  for (const s of segs) {
    if (s.length < 2) continue;
    ink.stroke(s, spec, { poly: s.length === 2, raw: false });
  }
  const res = ink.toSvg({ w: box.w, h: box.h, pad: 6 });
  const html = res.svg;
  return {
    html,
    pathCount: (html.match(/<path/g) ?? []).length,
    chars: html.length,
  };
}
