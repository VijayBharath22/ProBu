import { view } from "./actions";
import { renderStats, strokeCache } from "./parts";
import { sceneList } from "./scenes";
import { isNode } from "./scene";
import {
  commit,
  getState,
  loadScene,
  setState,
  toast,
  type CanvasState,
} from "./store";

export interface FrameStats {
  frames: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
  fps: number;
}

export function summarise(ts: number[]): FrameStats {
  const a = ts.slice().sort((x, y) => x - y);
  const q = (p: number) =>
    a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;
  const median = q(0.5);
  return {
    frames: a.length,
    medianMs: round(median),
    p95Ms: round(q(0.95)),
    maxMs: round(a[a.length - 1] ?? 0),
    fps: median ? round(1000 / median) : 0,
  };
}
const round = (n: number) => Math.round(n * 100) / 100;

/** Runs `step` once per animation frame and returns the interval between frames. */
function frames(n: number, step: (i: number) => void): Promise<number[]> {
  return new Promise((resolve) => {
    const out: number[] = [];
    let i = 0;
    let last = 0;
    const tick = (now: number) => {
      if (last) out.push(now - last);
      last = now;
      if (i >= n) return resolve(out);
      step(i++);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

export interface BenchResult {
  scene: string;
  nodes: number;
  edges: number;
  renderer: string;
  pan: FrameStats;
  zoom: FrameStats;
  dragStore: FrameStats;
}

/** Scripted pan, zoom and store-driven drag of one node. Real-pointer timing lives in the harness. */
export async function runBench(): Promise<BenchResult> {
  const s = getState();
  const v0 = view.getViewport();
  const pan = summarise(
    await frames(120, (i) =>
      view.setViewport({ x: v0.x + i * 5, y: v0.y + i * 2, zoom: v0.zoom }),
    ),
  );
  view.setViewport(v0);
  const zoom = summarise(
    await frames(90, (i) => {
      const z = v0.zoom * (1 + 0.35 * Math.sin((i / 90) * Math.PI * 2));
      view.setViewport({ x: v0.x, y: v0.y, zoom: z });
    }),
  );
  view.setViewport(v0);
  const target = s.scene.order
    .map((id) => s.scene.elements[id])
    .find((e) => isNode(e) && e.kind === "box" && !e.parentId);
  let dragStore = summarise([]);
  if (target && isNode(target)) {
    dragStore = summarise(
      await frames(90, (i) => {
        commit(
          [
            {
              op: "update",
              id: target.id,
              patch: { x: target.x + i * 3, y: target.y + i * 1.5 },
            },
          ],
          { history: false },
        );
      }),
    );
    commit(
      [{ op: "update", id: target.id, patch: { x: target.x, y: target.y } }],
      { history: false },
    );
  }
  return {
    scene: s.sceneName,
    nodes: s.stats.nodes,
    edges: s.stats.edges,
    renderer: s.renderer,
    pan,
    zoom,
    dragStore,
  };
}

export async function runQuickBench() {
  toast("Perf run: hands off for a few seconds…");
  setState({ hud: true });
  await new Promise((r) => setTimeout(r, 300));
  const r = await runBench();
  (window as unknown as { __cpocBench?: BenchResult }).__cpocBench = r;
  console.table({ pan: r.pan, zoom: r.zoom, "drag (store)": r.dragStore });
  toast(
    `${r.nodes}n/${r.edges}e · pan ${r.pan.fps} fps p95 ${r.pan.p95Ms} ms · zoom ${r.zoom.fps} fps p95 ${r.zoom.p95Ms} ms · drag ${r.dragStore.fps} fps p95 ${r.dragStore.p95Ms} ms`,
  );
}

// ---- debug API for the external browser harness ---------------------------------------------------
async function ready(timeoutMs = 30_000): Promise<number> {
  const t0 = performance.now();
  const expect = getState().stats;
  let stable = 0;
  let lastKey = "";
  while (performance.now() - t0 < timeoutMs) {
    await new Promise((r) => requestAnimationFrame(r));
    const root = view.root();
    if (!root) continue;
    const n = root.querySelectorAll(".react-flow__node").length;
    const e = root.querySelectorAll(".react-flow__edge").length;
    const key = `${n}|${e}`;
    const done = getState().cull
      ? n > 0 && key === lastKey
      : n >= expect.nodes && e >= expect.edges;
    stable = done && key === lastKey ? stable + 1 : 0;
    lastKey = key;
    if (stable >= 3) break;
  }
  return performance.now() - t0;
}

export interface CpocApi {
  scenes: { id: string; label: string }[];
  /** Replace the scene, then resolve with the ms until nodes and edges are in the DOM. */
  loadTimed(id: string): Promise<number>;
  ready: typeof ready;
  set(patch: Partial<CanvasState>): void;
  state(): CanvasState;
  bench: typeof runBench;
  stats(): {
    misses: number;
    missMs: number;
    paths: number;
    chars: number;
    cache: number;
  };
  resetStats(): void;
  dom(): { nodes: number; edges: number; paths: number; elements: number };
  viewport(): { x: number; y: number; zoom: number };
  setViewport(v: { x: number; y: number; zoom: number }): void;
  fit(): void;
}

export function installDebugApi() {
  const api: CpocApi = {
    scenes: sceneList.map((s) => ({ id: s.id, label: s.label })),
    async loadTimed(id) {
      const def = sceneList.find((s) => s.id === id);
      if (!def) throw new Error(`Unknown scene ${id}`);
      const scene = def.make();
      const t0 = performance.now();
      loadScene(scene, def.label);
      await ready();
      return performance.now() - t0;
    },
    ready,
    set: (patch) => setState(patch),
    state: getState,
    bench: runBench,
    stats: () => ({
      misses: renderStats.misses,
      missMs: renderStats.missMs,
      paths: renderStats.paths,
      chars: renderStats.chars,
      cache: strokeCache.size,
    }),
    resetStats: () => renderStats.reset(),
    dom() {
      const root = view.root();
      return {
        nodes: root?.querySelectorAll(".react-flow__node").length ?? 0,
        edges: root?.querySelectorAll(".react-flow__edge").length ?? 0,
        paths: root?.querySelectorAll("path").length ?? 0,
        elements: root?.getElementsByTagName("*").length ?? 0,
      };
    },
    viewport: () => view.getViewport(),
    setViewport: (v) => view.setViewport(v),
    fit: () => view.fitAll(),
  };
  (window as unknown as { __cpoc?: CpocApi }).__cpoc = api;
  return () => {
    delete (window as unknown as { __cpoc?: CpocApi }).__cpoc;
  };
}
