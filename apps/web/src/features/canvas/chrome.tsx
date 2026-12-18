import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useViewport } from "@xyflow/react";
import {
  closePicker,
  insertPick,
  openPicker,
  runTidy,
  selectionBounds,
  view,
} from "./actions";
import { IconGlyph, renderStats, roleVars } from "./parts";
import { searchIcons } from "./icons";
import { boxSize, roleLabels, type FontKey } from "./registry";
import {
  roles,
  isEdge,
  isNode,
  type BoxEl,
  type EdgeEl,
  type Op,
  type Role,
  type ShapeKind,
  type StickyEl,
} from "./scene";
import { sceneList } from "./scenes";
import {
  commit,
  deleteSelection,
  getState,
  groupSelection,
  loadScene,
  patchElements,
  persistLocal,
  redo,
  reorder,
  restoreLocal,
  setBoxShape,
  setState,
  setTool,
  toast,
  toggleLock,
  undo,
  ungroupSelection,
  useCanvas,
  type RendererKey,
  type Tool,
} from "./store";
import { runAgentBatch, takeLease, releaseLease, agentRead } from "./collab";
import { runQuickBench } from "./bench";

// ---- icons ---------------------------------------------------------------------------------------
const glyphs: Record<string, ReactNode> = {
  select: <path d="M5 3.5l13 6.5-5.5 1.8L10 17.5z" />,
  hand: (
    <path d="M8 13V6.5a1.5 1.5 0 013 0V11m0-5a1.5 1.5 0 013 0v5m0-3.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-.5a6 6 0 01-5-2.7L4 14.5l1.4-1.2a1.5 1.5 0 012.3.4L8 14" />
  ),
  rectangle: <rect x="4" y="6" width="16" height="12" rx="2" />,
  ellipse: <ellipse cx="12" cy="12" rx="8" ry="6" />,
  diamond: <path d="M12 3.5l8 8.5-8 8.5-8-8.5z" />,
  cylinder: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.8" />
      <path d="M5 6v12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V6" />
    </>
  ),
  arrow: <path d="M5 19L19 5m-8 0h8v8" />,
  line: <path d="M5 19L19 5" />,
  text: <path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6" />,
  pen: <path d="M4 20l1-4.2L16 4.8l3.2 3.2L8.2 19zM14 7l3 3" />,
  sticky: <path d="M5 4h14v11l-5 5H5zM14 20v-5h5" />,
  image: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4 18l5-5 4 4 3-3 4 4" />
    </>
  ),
  frame: <path d="M7 3v18M17 3v18M3 7h18M3 17h18" />,
  eraser: <path d="M5 15l8-9 6 5-7 8H8zM9 19h11" />,
  laser: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 017.4-2" />
    </>
  ),
  trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" />,
  layers: <path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5" />,
  tidy: <path d="M4 6h9M4 12h16M4 18h9" />,
  group: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" strokeDasharray="3 3" />
      <rect x="7.5" y="8" width="9" height="8" rx="1.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  fit: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  undo: <path d="M9 7L4 12l5 5M4 12h9a6 6 0 010 8h-3" />,
  redo: <path d="M15 7l5 5-5 5M20 12h-9a6 6 0 000 8h3" />,
  help: <path d="M9.5 9a2.5 2.5 0 114 2c-.8.6-1.5 1-1.5 2.2M12 17v.5" />,
  elbow: <path d="M4 18h6V6h10" />,
  curved: <path d="M4 18c8 0 4-12 16-12" />,
  straight: <path d="M4 18L20 6" />,
  solid: <path d="M4 12h16" />,
  dashed: <path d="M3 12h4M10 12h4M17 12h4" />,
  dotted: (
    <path d="M4 12h.5M8 12h.5M12 12h.5M16 12h.5M20 12h.5" strokeWidth="2.6" />
  ),
  headEnd: <path d="M4 12h15m-5-4.5l5 4.5-5 4.5" />,
  headBoth: <path d="M5 12h14M9 7.5L4.5 12 9 16.5m6-9l4.5 4.5-4.5 4.5" />,
  headNone: <path d="M4 12h16" />,
};

export function Ico({ n, size = 20 }: { n: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {glyphs[n]}
    </svg>
  );
}

function useOutside(
  ref: React.RefObject<HTMLElement | null>,
  onOut: () => void,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const h = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOut();
    };
    window.addEventListener("pointerdown", h, true);
    return () => window.removeEventListener("pointerdown", h, true);
  }, [ref, onOut, active]);
}

function Menu({
  trigger,
  children,
  title,
}: {
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false), open);
  return (
    <div className="cpoc-menu-wrap" ref={ref}>
      <button
        type="button"
        className="cpoc-btn"
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {trigger}
      </button>
      {open ? (
        <div className="cpoc-menu cpoc-panel" role="menu">
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="cpoc-seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          className="cpoc-btn"
          data-active={value === v}
          aria-pressed={value === v}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

// ---- top bar -------------------------------------------------------------------------------------
export function TopBar({ live = false }: { live?: boolean }) {
  const theme = useCanvas((s) => s.theme);
  const font = useCanvas((s) => s.font);
  const renderer = useCanvas((s) => s.renderer);
  const rough = useCanvas((s) => s.rough);
  const dots = useCanvas((s) => s.dots);
  const snap = useCanvas((s) => s.snap);
  const hud = useCanvas((s) => s.hud);
  const cull = useCanvas((s) => s.cull);
  const name = useCanvas((s) => s.sceneName);
  const lease = useCanvas((s) => s.lease);
  const canUndo = useCanvas((s) => s.past.length > 0);
  const canRedo = useCanvas((s) => s.future.length > 0);
  const current = import.meta.env.DEV
    ? (sceneList.find((s) => s.label === name)?.id ?? "")
    : "";
  return (
    <div className="cpoc-chrome cpoc-topbar">
      <div className="cpoc-panel">
        {import.meta.env.DEV && !live && (
          <>
            <span className="cpoc-brand">Canvas POC</span>
            <select
              className="cpoc-select"
              aria-label="Scene"
              value={current}
              onChange={(e) => {
                const s = sceneList.find((x) => x.id === e.target.value);
                if (s) loadScene(s.make(), s.label);
              }}
            >
              {sceneList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </>
        )}
        <button
          type="button"
          className="cpoc-btn"
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Ico n="undo" size={18} />
        </button>
        <button
          type="button"
          className="cpoc-btn"
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          <Ico n="redo" size={18} />
        </button>
      </div>
      <div className="cpoc-panel">
        <Seg
          label="Theme"
          value={theme}
          onChange={(v) => setState({ theme: v })}
          options={[
            ["dark", "Dark"],
            ["light", "Light"],
          ]}
        />
        <Seg<FontKey>
          label="Font"
          value={font}
          onChange={(v) => setState({ font: v })}
          options={[
            ["excalifont", "Excalifont"],
            ["caveat", "Caveat"],
            ["kalam", "Kalam"],
          ]}
        />
        <Seg<RendererKey>
          label="Stroke renderer"
          value={renderer}
          onChange={(v) => setState({ renderer: v })}
          options={[
            ["lite", "Lite"],
            ["ink-lean", "Ink lean"],
            ["ink-full", "Ink full"],
          ]}
        />
        <label
          className="cpoc-label-sm"
          title="Hand-drawn wobble. 0 = ruler straight"
        >
          Rough
          <input
            className="cpoc-range"
            type="range"
            min={0}
            max={2}
            step={0.25}
            value={rough}
            onChange={(e) => setState({ rough: Number(e.target.value) })}
            aria-label="Roughness"
          />
        </label>
      </div>
      <div className="cpoc-panel">
        <button
          type="button"
          className="cpoc-btn"
          data-active={dots}
          onClick={() => setState({ dots: !dots })}
          title="Dots (Ctrl+Shift+')"
        >
          Dots
        </button>
        <button
          type="button"
          className="cpoc-btn"
          data-active={snap}
          onClick={() => setState({ snap: !snap })}
          title="Snap (Ctrl+')"
        >
          Snap
        </button>
      </div>
      <div className="cpoc-spacer" />
      <div className="cpoc-panel">
        <button
          type="button"
          className="cpoc-btn"
          onClick={() => void runTidy()}
          title="ELK layered auto-layout"
        >
          <Ico n="tidy" size={18} />
          Tidy up
        </button>
        {import.meta.env.DEV && !live && (
          <Menu
            trigger={<>Dev{lease ? " · leased" : ""}</>}
            title="Development tools: performance, mock collaboration, local save"
          >
            {(close) => (
              <div className="cpoc-menu-right">
                <button
                  type="button"
                  className="cpoc-btn"
                  data-active={hud}
                  onClick={() => {
                    setState({ hud: !hud });
                    close();
                  }}
                >
                  Performance HUD
                </button>
                <button
                  type="button"
                  className="cpoc-btn"
                  data-active={cull}
                  onClick={() => {
                    setState({ cull: !cull });
                    close();
                  }}
                  title="Only render nodes and edges inside the viewport"
                >
                  Viewport culling
                </button>
                <button
                  type="button"
                  className="cpoc-btn"
                  onClick={() => {
                    close();
                    void runQuickBench();
                  }}
                >
                  Run scripted perf test
                </button>
                <span className="cpoc-menu-rule" />
                <button
                  type="button"
                  className="cpoc-btn"
                  onClick={() => {
                    if (lease) releaseLease();
                    else takeLease();
                    close();
                  }}
                >
                  {lease
                    ? "Mock: release my edit lease"
                    : "Mock: take edit lease (45 s)"}
                </button>
                <button
                  type="button"
                  className="cpoc-btn"
                  onClick={() => {
                    agentRead();
                    close();
                  }}
                >
                  Mock agent: read scene (capture revision)
                </button>
                <button
                  type="button"
                  className="cpoc-btn"
                  onClick={() => {
                    runAgentBatch();
                    close();
                  }}
                >
                  Mock agent: apply 3-node batch
                </button>
                <span className="cpoc-menu-rule" />
                <button
                  type="button"
                  className="cpoc-btn"
                  onClick={() => {
                    persistLocal();
                    toast("Saved to this browser");
                    close();
                  }}
                >
                  Save to this browser
                </button>
                <button
                  type="button"
                  className="cpoc-btn"
                  onClick={() => {
                    restoreLocal();
                    close();
                  }}
                >
                  Restore from this browser
                </button>
              </div>
            )}
          </Menu>
        )}
      </div>
    </div>
  );
}

// ---- bottom tool bar -----------------------------------------------------------------------------
const toolDefs: { tool: Tool | "laser"; key: string; label: string }[] = [
  { tool: "select", key: "V", label: "Select" },
  { tool: "hand", key: "H", label: "Hand (hold Space)" },
  { tool: "rectangle", key: "R", label: "Rectangle" },
  { tool: "ellipse", key: "O", label: "Ellipse" },
  { tool: "diamond", key: "D", label: "Diamond" },
  { tool: "cylinder", key: "C", label: "Cylinder" },
  { tool: "arrow", key: "A", label: "Arrow" },
  { tool: "line", key: "L", label: "Line" },
  { tool: "text", key: "T", label: "Text" },
  { tool: "pen", key: "P", label: "Pen" },
  { tool: "sticky", key: "S", label: "Sticky note" },
  { tool: "image", key: "I", label: "Image placeholder" },
  { tool: "frame", key: "F", label: "Frame" },
  { tool: "eraser", key: "E", label: "Eraser" },
];

export function ToolBar({ live = false }: { live?: boolean }) {
  const tool = useCanvas((s) => s.tool);
  const picker = useCanvas((s) => s.picker.open);
  return (
    <div
      className="cpoc-chrome cpoc-tools cpoc-panel"
      role="toolbar"
      aria-label="Tools"
    >
      {toolDefs.map((t, i) => (
        <span key={t.tool} style={{ display: "contents" }}>
          {i === 2 || i === 6 || i === 9 ? (
            <span className="cpoc-tool-sep" />
          ) : null}
          <button
            type="button"
            className="cpoc-btn cpoc-tool"
            data-active={tool === t.tool}
            aria-pressed={tool === t.tool}
            title={`${t.label} (${t.key})`}
            aria-label={live && t.tool === "image" ? "Insert image" : t.label}
            onClick={() => setTool(t.tool as Tool)}
          >
            <Ico n={t.tool} />
            <kbd>{t.key}</kbd>
          </button>
        </span>
      ))}
      <span className="cpoc-tool-sep" />
      <button
        type="button"
        className="cpoc-btn cpoc-tool"
        title="Laser pointer (K): deferred in POC"
        aria-label="Laser pointer, deferred"
        onClick={() => toast("Laser pointer is deferred in this POC")}
      >
        <Ico n="laser" />
        <kbd>K</kbd>
      </button>
      <button
        type="button"
        className="cpoc-btn cpoc-tool"
        data-active={picker}
        title="Insert icon or box ( / )"
        aria-label="Insert icon or box"
        onClick={() => openPicker("box")}
      >
        <span style={{ fontWeight: 700, fontSize: 18 }}>/</span>
      </button>
    </div>
  );
}

export function PenPalette() {
  const tool = useCanvas((s) => s.tool);
  const pen = useCanvas((s) => s.penColor);
  if (tool !== "pen") return null;
  return (
    <div
      className="cpoc-chrome cpoc-panel cpoc-ctx"
      style={{
        left: "50%",
        bottom: 70,
        top: "auto",
        transform: "translateX(-50%)",
      }}
    >
      <span className="cpoc-label-sm" style={{ padding: "0 6px" }}>
        Pen colour
      </span>
      {roles.map((r) => (
        <button
          key={r}
          type="button"
          className="cpoc-btn cpoc-swatch-btn"
          data-active={pen === r}
          title={roleLabels[r]}
          aria-label={roleLabels[r]}
          onClick={() => setState({ penColor: r })}
        >
          <span className="cpoc-swatch" style={roleVars(r)} />
        </button>
      ))}
    </div>
  );
}

// ---- contextual toolbar --------------------------------------------------------------------------
const shapeChoices: [ShapeKind, string][] = [
  ["rounded", "Rounded"],
  ["rectangle", "Rectangle"],
  ["pill", "Pill"],
  ["ellipse", "Ellipse"],
  ["diamond", "Diamond"],
  ["cylinder", "Cylinder"],
];

function RoleMenu({ ids, value }: { ids: string[]; value: Role | "mixed" }) {
  return (
    <Menu
      title="Role colour"
      trigger={
        <>
          {value === "mixed" ? (
            <span
              className="cpoc-swatch"
              style={{ borderColor: "var(--ui-muted)" }}
            />
          ) : (
            <span className="cpoc-swatch" style={roleVars(value)} />
          )}
          {value === "mixed" ? "Mixed" : roleLabels[value]}
        </>
      }
    >
      {(close) =>
        roles.map((r) => (
          <button
            key={r}
            type="button"
            className="cpoc-btn"
            data-active={value === r}
            onClick={() => {
              patchElements(ids, { role: r });
              close();
            }}
          >
            <span className="cpoc-swatch" style={roleVars(r)} />
            {roleLabels[r]}
          </button>
        ))
      }
    </Menu>
  );
}

function LayersMenu() {
  return (
    <Menu title="Layers" trigger={<Ico n="layers" size={18} />}>
      {(close) => (
        <>
          {(
            [
              ["front", "Bring to front", "Ctrl+Shift+]"],
              ["forward", "Bring forward", "Ctrl+]"],
              ["backward", "Send backward", "Ctrl+["],
              ["back", "Send to back", "Ctrl+Shift+["],
            ] as const
          ).map(([to, text, key]) => (
            <button
              key={to}
              type="button"
              className="cpoc-btn"
              onClick={() => {
                reorder(to);
                close();
              }}
            >
              {text}
              <span className="cpoc-picker-role">{key}</span>
            </button>
          ))}
        </>
      )}
    </Menu>
  );
}

function SizeMenu({ ids }: { ids: string[] }) {
  return (
    <Menu title="Size" trigger={<>Size</>}>
      {(close) =>
        [0.75, 1, 1.25, 1.5, 2].map((f) => (
          <button
            key={f}
            type="button"
            className="cpoc-btn"
            onClick={() => {
              const { scene, font } = getState();
              const ops: Op[] = [];
              for (const id of ids) {
                const el = scene.elements[id];
                if (!isNode(el)) continue;
                if (el.kind === "box") {
                  const base = boxSize(el.label, el.shape, el.icon, font);
                  ops.push({
                    op: "update",
                    id,
                    patch: {
                      w: Math.round(base.w * f),
                      h: Math.round(base.h * f),
                      fontScale: f,
                    },
                  });
                } else if (el.kind === "icon") {
                  const s = Math.round(88 * f);
                  ops.push({
                    op: "update",
                    id,
                    patch: { w: s, h: s + (el.label ? 24 : 0) },
                  });
                }
              }
              if (ops.length) commit(ops);
              close();
            }}
          >
            {f}×
          </button>
        ))
      }
    </Menu>
  );
}

const sep = <span className="cpoc-ctx-sep" />;

export function ContextBar() {
  const selection = useCanvas((s) => s.selection);
  const scene = useCanvas((s) => s.scene);
  const tool = useCanvas((s) => s.tool);
  const editing = useCanvas((s) => s.editing);
  const picker = useCanvas((s) => s.picker.open);
  const vp = useViewport();
  const els = useMemo(
    () =>
      selection.map((id) => scene.elements[id]).filter((e) => e !== undefined),
    [selection, scene],
  );
  if (tool !== "select" || editing || picker || !els.length) return null;
  const b = selectionBounds();
  if (!b) return null;

  const nodes = els.filter(isNode);
  const edges = els.filter(isEdge) as EdgeEl[];
  const boxes = nodes.filter((n): n is BoxEl => n.kind === "box");
  const ids = selection;
  const nodeIds = nodes.map((n) => n.id);
  const single = els.length === 1 ? els[0]! : null;

  const sx = b.x * vp.zoom + vp.x + (b.w * vp.zoom) / 2;
  const top = b.y * vp.zoom + vp.y;
  const bottom = top + b.h * vp.zoom;
  const flip = top < 130;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  const left = Math.max(260, Math.min(vw - 260, sx));
  const y = flip ? bottom + 14 : top - 12;

  const roleValue: Role | "mixed" | null = boxes.length
    ? boxes.every((x) => x.role === boxes[0]!.role)
      ? boxes[0]!.role
      : "mixed"
    : nodes.length &&
        nodes.every((n) => n.kind === "group" || n.kind === "table") &&
        nodes.every((n) => "role" in n)
      ? (nodes[0] as { role: Role }).role
      : null;
  const locked = nodes.length > 0 && nodes.every((n) => n.locked);
  const allBoxes = nodes.length > 0 && nodes.length === boxes.length;

  const body = (() => {
    if (!nodes.length && edges.length) {
      const e0 = edges[0]!;
      const eids = edges.map((e) => e.id);
      const fromTable = scene.elements[e0.from.id]?.kind === "table";
      return (
        <>
          {(["elbow", "curved", "straight"] as const).map((r) => (
            <button
              key={r}
              type="button"
              className="cpoc-btn"
              data-active={edges.every((e) => e.route === r)}
              title={`Route: ${r}`}
              aria-label={`Route ${r}`}
              onClick={() => patchElements(eids, { route: r })}
            >
              <Ico n={r} size={18} />
            </button>
          ))}
          {sep}
          {(["solid", "dashed", "dotted"] as const).map((r) => (
            <button
              key={r}
              type="button"
              className="cpoc-btn"
              data-active={edges.every((e) => e.style === r)}
              title={`Line: ${r}`}
              aria-label={`Line ${r}`}
              onClick={() => patchElements(eids, { style: r })}
            >
              <Ico n={r} size={18} />
            </button>
          ))}
          {sep}
          <Menu
            title="Arrowhead"
            trigger={
              <Ico
                n={
                  e0.head === "both"
                    ? "headBoth"
                    : e0.head === "none"
                      ? "headNone"
                      : "headEnd"
                }
                size={18}
              />
            }
          >
            {(close) =>
              (
                [
                  ["end", "headEnd", "Arrow"],
                  ["both", "headBoth", "Both ends"],
                  ["none", "headNone", "No head"],
                ] as const
              ).map(([h, g, t]) => (
                <button
                  key={h}
                  type="button"
                  className="cpoc-btn"
                  data-active={e0.head === h}
                  onClick={() => {
                    patchElements(eids, { head: h });
                    close();
                  }}
                >
                  <Ico n={g} size={18} />
                  {t}
                </button>
              ))
            }
          </Menu>
          {fromTable || scene.elements[e0.to.id]?.kind === "table" ? (
            <>
              {sep}
              {(["from", "to"] as const).map((side) => (
                <label
                  key={side}
                  className="cpoc-label-sm"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {side === "from" ? "From" : "To"}
                  <select
                    className="cpoc-select"
                    aria-label={`Cardinality ${side}`}
                    value={e0.card?.[side] ?? ""}
                    onChange={(ev) =>
                      patchElements(eids, {
                        card: {
                          ...e0.card,
                          [side]: ev.target.value || undefined,
                        },
                      })
                    }
                  >
                    <option value="">–</option>
                    {["1", "0..1", "N", "0..N", "1..N"].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </>
          ) : null}
          {sep}
          <button
            type="button"
            className="cpoc-btn"
            title="Edit label (Enter)"
            onClick={() => setState({ editing: e0.id })}
          >
            Label
          </button>
          <button
            type="button"
            className="cpoc-btn"
            title="Delete"
            aria-label="Delete"
            onClick={deleteSelection}
          >
            <Ico n="trash" size={18} />
          </button>
        </>
      );
    }
    const sticky =
      single && single.kind === "sticky" ? (single as StickyEl) : null;
    const table = single && single.kind === "table" ? single : null;
    const text = single && single.kind === "text" ? single : null;
    return (
      <>
        {roleValue ? <RoleMenu ids={nodeIds} value={roleValue} /> : null}
        {allBoxes ? (
          <>
            {sep}
            <Menu title="Shape" trigger={<>Shape</>}>
              {(close) =>
                shapeChoices.map(([sh, text]) => (
                  <button
                    key={sh}
                    type="button"
                    className="cpoc-btn"
                    data-active={boxes.every((x) => x.shape === sh)}
                    onClick={() => {
                      setBoxShape(nodeIds, sh);
                      close();
                    }}
                  >
                    {text}
                  </button>
                ))
              }
            </Menu>
            <button
              type="button"
              className="cpoc-btn"
              title="Smaller text"
              onClick={() =>
                commit(
                  boxes.map((x): Op => ({
                    op: "update",
                    id: x.id,
                    patch: {
                      fontScale: Math.max(
                        0.6,
                        Math.round(((x.fontScale ?? 1) - 0.1) * 10) / 10,
                      ),
                    },
                  })),
                )
              }
            >
              A−
            </button>
            <button
              type="button"
              className="cpoc-btn"
              title="Larger text"
              onClick={() =>
                commit(
                  boxes.map((x): Op => ({
                    op: "update",
                    id: x.id,
                    patch: {
                      fontScale: Math.min(
                        1.8,
                        Math.round(((x.fontScale ?? 1) + 0.1) * 10) / 10,
                      ),
                    },
                  })),
                )
              }
            >
              A+
            </button>
          </>
        ) : null}
        {allBoxes || nodes.every((n) => n.kind === "icon") ? (
          <SizeMenu ids={nodeIds} />
        ) : null}
        {sticky ? (
          <>
            {(["yellow", "green", "pink", "blue"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className="cpoc-btn cpoc-swatch-btn"
                data-active={sticky.tone === t}
                title={t}
                aria-label={`Sticky ${t}`}
                onClick={() => patchElements(nodeIds, { tone: t })}
              >
                <span
                  className="cpoc-swatch"
                  style={{
                    background: `var(--tone-${t})`,
                    borderColor: `var(--tone-${t}-t)`,
                  }}
                />
              </button>
            ))}
          </>
        ) : null}
        {text ? (
          <>
            <button
              type="button"
              className="cpoc-btn"
              onClick={() =>
                patchElements(nodeIds, { size: Math.max(12, text.size - 2) })
              }
            >
              A−
            </button>
            <button
              type="button"
              className="cpoc-btn"
              onClick={() =>
                patchElements(nodeIds, { size: Math.min(72, text.size + 2) })
              }
            >
              A+
            </button>
          </>
        ) : null}
        {table ? (
          <button
            type="button"
            className="cpoc-btn"
            onClick={() => {
              const n = table.columns.length + 1;
              const cid = `c${Date.now().toString(36)}`;
              commit([
                {
                  op: "update",
                  id: table.id,
                  patch: {
                    columns: [
                      ...table.columns,
                      { id: cid, name: `column_${n}`, type: "text" },
                    ],
                    h: 38 + n * 30 + 8,
                  },
                },
              ]);
            }}
          >
            + column
          </button>
        ) : null}
        {nodes.length > 1 ? (
          <>
            {sep}
            <button
              type="button"
              className="cpoc-btn"
              title="Group (Ctrl+G)"
              onClick={groupSelection}
            >
              <Ico n="group" size={18} />
              Group
            </button>
            <button
              type="button"
              className="cpoc-btn"
              onClick={() => void runTidy()}
              title="Tidy up the selection"
            >
              <Ico n="tidy" size={18} />
              Tidy up
            </button>
          </>
        ) : null}
        {single && (single.kind === "group" || single.kind === "frame") ? (
          <>
            {sep}
            <button
              type="button"
              className="cpoc-btn"
              onClick={() => void runTidy()}
            >
              <Ico n="tidy" size={18} />
              Tidy up
            </button>
            <button
              type="button"
              className="cpoc-btn"
              title="Ungroup (Ctrl+Shift+G)"
              onClick={ungroupSelection}
            >
              Ungroup
            </button>
          </>
        ) : null}
        {sep}
        <LayersMenu />
        <button
          type="button"
          className="cpoc-btn"
          data-active={locked}
          title="Lock (Ctrl+Shift+L)"
          aria-label={locked ? "Unlock" : "Lock"}
          onClick={toggleLock}
        >
          <Ico n={locked ? "lock" : "unlock"} size={18} />
        </button>
        <button
          type="button"
          className="cpoc-btn"
          title="Delete"
          aria-label="Delete"
          onClick={deleteSelection}
        >
          <Ico n="trash" size={18} />
        </button>
      </>
    );
  })();

  void ids;
  return (
    <div
      className="cpoc-chrome cpoc-panel cpoc-ctx"
      style={{
        left,
        top: y,
        transform: flip ? "translate(-50%, 0)" : "translate(-50%, -100%)",
      }}
      role="toolbar"
      aria-label="Selection"
    >
      {body}
    </div>
  );
}

// ---- zoom + status -------------------------------------------------------------------------------
export function ZoomBar() {
  const { zoom } = useViewport();
  return (
    <div className="cpoc-chrome cpoc-zoom cpoc-panel">
      <button
        type="button"
        className="cpoc-btn"
        aria-label="Zoom out"
        title="Zoom out (Ctrl+-)"
        onClick={() => view.zoomOut()}
      >
        <Ico n="minus" size={16} />
      </button>
      <button
        type="button"
        className="cpoc-btn"
        title="Reset to 100% (Shift+0)"
        onClick={() => view.zoomTo(1)}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        className="cpoc-btn"
        aria-label="Zoom in"
        title="Zoom in (Ctrl+=)"
        onClick={() => view.zoomIn()}
      >
        <Ico n="plus" size={16} />
      </button>
      <button
        type="button"
        className="cpoc-btn"
        aria-label="Fit all"
        title="Fit all (Shift+1)"
        onClick={() => view.fitAll()}
      >
        <Ico n="fit" size={16} />
      </button>
      <button
        type="button"
        className="cpoc-btn"
        aria-label="Keyboard shortcuts"
        title="Shortcuts (?)"
        onClick={() => setState({ shortcuts: true })}
      >
        <Ico n="help" size={16} />
      </button>
    </div>
  );
}

export function ToastView() {
  const t = useCanvas((s) => s.toast);
  return (
    <div className="cpoc-chrome cpoc-toast-wrap" aria-live="polite">
      {t ? (
        <div className="cpoc-toast" key={t.id}>
          {t.text}
        </div>
      ) : null}
    </div>
  );
}

export function Hud() {
  const on = useCanvas((s) => s.hud);
  const stats = useCanvas((s) => s.stats);
  const name = useCanvas((s) => s.sceneName);
  const renderer = useCanvas((s) => s.renderer);
  const { zoom } = useViewport();
  const [fps, setFps] = useState(0);
  const [dom, setDom] = useState({ nodes: 0, svgPaths: 0, all: 0 });
  useEffect(() => {
    if (!on) return;
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const loop = () => {
      frames++;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const iv = setInterval(() => {
      const now = performance.now();
      setFps(Math.round((frames * 1000) / (now - last)));
      frames = 0;
      last = now;
      const root = view.root();
      if (root)
        setDom({
          nodes: root.querySelectorAll(".react-flow__node").length,
          svgPaths: root.querySelectorAll("path").length,
          all: root.getElementsByTagName("*").length,
        });
    }, 700);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(iv);
    };
  }, [on]);
  if (!on) return null;
  const rs = renderStats;
  return (
    <div className="cpoc-chrome cpoc-panel cpoc-hud">
      {`${name}\nelements   ${stats.nodes} nodes · ${stats.edges} edges\nfps (idle)  ${fps}\nzoom       ${(zoom * 100).toFixed(0)}%\nrenderer   ${renderer}\nDOM        ${dom.nodes} nodes · ${dom.svgPaths} paths · ${dom.all} elements\nstroke builds  ${rs.misses} · ${rs.missMs.toFixed(0)} ms\nbuilt paths   ${rs.paths} · ${(rs.chars / 1024).toFixed(0)} KB`}
    </div>
  );
}

// ---- insert picker ---------------------------------------------------------------------------------
export function Picker() {
  const open = useCanvas((s) => s.picker.open);
  return open ? <PickerInner /> : null;
}

function PickerInner() {
  const mode = useCanvas((s) => s.picker.mode);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const results = useMemo(() => searchIcons(q, 30), [q]);
  const hasPlain = q.trim().length > 0;
  const total = results.length + (hasPlain ? 1 : 0);
  const active = Math.min(idx, Math.max(0, total - 1));

  useEffect(() => {
    listRef.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (i: number) => {
    const icon = results[i] ?? null;
    insertPick(icon, q, mode);
  };
  const setMode = (m: "box" | "icon") =>
    setState({ picker: { ...getState().picker, mode: m } });

  return (
    <div
      className="cpoc-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && closePicker()}
    >
      <div
        className="cpoc-picker cpoc-panel"
        role="dialog"
        aria-label="Insert icon or box"
      >
        <input
          className="cpoc-picker-input"
          autoFocus
          placeholder="Search icons: redis, queue, auth, database…"
          aria-label="Search icons"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setIdx(0);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIdx((active + 1) % Math.max(1, total));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIdx((active - 1 + total) % Math.max(1, total));
            } else if (e.key === "Tab") {
              e.preventDefault();
              setMode(mode === "box" ? "icon" : "box");
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (total) choose(active);
            } else if (e.key === "Escape") {
              e.preventDefault();
              closePicker();
            }
          }}
        />
        <div className="cpoc-picker-list" ref={listRef} role="listbox">
          {results.map((icon, i) => (
            <div
              key={icon.id}
              className="cpoc-picker-item"
              role="option"
              aria-selected={i === active}
              data-active={i === active}
              onPointerMove={() => i !== active && setIdx(i)}
              onClick={() => choose(i)}
            >
              <IconGlyph id={icon.id} size={22} />
              <span>{icon.label}</span>
              <span className="cpoc-picker-role">
                {icon.family === "brand"
                  ? `logo · ${roleLabels[icon.role]}`
                  : roleLabels[icon.role]}
              </span>
            </div>
          ))}
          {hasPlain ? (
            <div
              className="cpoc-picker-item"
              role="option"
              aria-selected={active === results.length}
              data-active={active === results.length}
              onPointerMove={() => setIdx(results.length)}
              onClick={() => insertPick(null, q, "box")}
            >
              <Ico n="rectangle" size={22} />
              <span>Box “{q.trim()}”</span>
              <span className="cpoc-picker-role">plain label</span>
            </div>
          ) : null}
          {!total ? (
            <div className="cpoc-picker-empty">No matching icons</div>
          ) : null}
        </div>
        <div className="cpoc-picker-foot">
          <span>
            <span className="cpoc-kbd">Tab</span>{" "}
            {mode === "box" ? "Box + icon" : "Icon only"}
          </span>
          <span>
            <span className="cpoc-kbd">↑</span>{" "}
            <span className="cpoc-kbd">↓</span> move
          </span>
          <span>
            <span className="cpoc-kbd">↵</span> add
            {mode === "box" ? ", then ↵ to type" : ""}
          </span>
          <span style={{ marginLeft: "auto" }}>
            <span className="cpoc-kbd">Esc</span> close
          </span>
        </div>
      </div>
    </div>
  );
}

// ---- shortcuts ---------------------------------------------------------------------------------------
const shortcutSections: [string, [string, string][]][] = [
  [
    "Tools",
    [
      ["V / 1", "Select"],
      ["H (hold Space)", "Hand"],
      ["R", "Rectangle"],
      ["O", "Ellipse"],
      ["D", "Diamond"],
      ["C", "Cylinder"],
      ["A", "Arrow"],
      ["L", "Line"],
      ["T", "Text"],
      ["P", "Pen"],
      ["S", "Sticky"],
      ["I", "Image placeholder"],
      ["F", "Frame"],
      ["E", "Eraser"],
      ["K", "Laser (deferred)"],
      ["/", "Insert icon or box"],
    ],
  ],
  [
    "Edit",
    [
      ["Ctrl+Z", "Undo"],
      ["Ctrl+Shift+Z / Ctrl+Y", "Redo"],
      ["Ctrl+C / X / V", "Copy / cut / paste"],
      ["Ctrl+D", "Duplicate"],
      ["Del / Backspace", "Delete"],
      ["Ctrl+A", "Select all"],
      ["Esc", "Deselect / leave tool"],
      ["Enter", "Edit label"],
    ],
  ],
  [
    "Arrange",
    [
      ["Arrows", "Nudge one dot"],
      ["Shift+Arrows", "Nudge 1 px"],
      ["Ctrl+G", "Group"],
      ["Ctrl+Shift+G", "Ungroup"],
      ["Ctrl+] / [", "Forward / backward"],
      ["Ctrl+Shift+] / [", "To front / back"],
      ["Ctrl+Shift+L", "Lock"],
    ],
  ],
  [
    "View",
    [
      ["Ctrl+= / Ctrl+-", "Zoom in / out"],
      ["Shift+0", "100%"],
      ["Shift+1", "Fit all"],
      ["Shift+2", "Fit selection"],
      ["Ctrl+'", "Snap"],
      ["Ctrl+Shift+'", "Dots"],
      ["Alt+Z", "Zen mode"],
      ["?", "This list"],
    ],
  ],
  [
    "Mouse",
    [
      ["Hold Space + drag", "Pan"],
      ["Scroll", "Pan"],
      ["Ctrl + scroll / pinch", "Zoom"],
      ["Shift + click", "Add to selection"],
      ["Drag on empty canvas", "Marquee select"],
      ["Double-click", "Edit label"],
    ],
  ],
];

export function ShortcutsModal() {
  const open = useCanvas((s) => s.shortcuts);
  if (!open) return null;
  return (
    <div
      className="cpoc-backdrop"
      onPointerDown={(e) =>
        e.target === e.currentTarget && setState({ shortcuts: false })
      }
    >
      <div
        className="cpoc-modal cpoc-panel"
        role="dialog"
        aria-label="Keyboard shortcuts"
      >
        <h2>Keyboard shortcuts</h2>
        <p style={{ color: "var(--ui-muted)", margin: "0 0 4px" }}>
          Shortcuts never fire while you type in a label, the picker or any
          field. Panels (Ctrl+K, Ctrl+E, Ctrl+I, diagram code, present) are
          deferred in this POC.
        </p>
        {shortcutSections.map(([title, rows]) => (
          <section key={title}>
            <h3>{title}</h3>
            <div className="cpoc-keys">
              {rows.map(([k, d]) => (
                <div key={k + d}>
                  <span>{d}</span>
                  <span className="cpoc-kbd">{k}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
        <p style={{ marginTop: 16 }}>
          <button
            type="button"
            className="cpoc-btn"
            data-active="true"
            onClick={() => setState({ shortcuts: false })}
            autoFocus
          >
            Close (Esc)
          </button>
        </p>
      </div>
    </div>
  );
}
