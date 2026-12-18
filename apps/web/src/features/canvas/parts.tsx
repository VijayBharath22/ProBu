import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
} from "react";
import { brandFill, iconById } from "./icons";
import type { Role } from "./scene";
import { inkStrokes } from "./ink-render";
import { LruCache, liteStrokes, type Seg } from "./sketch";
import {
  commit,
  getState,
  setState,
  useCanvas,
  type RendererKey,
} from "./store";

// ---- render statistics (read by the HUD and the benchmark harness) --------------------------------
export const renderStats = {
  misses: 0,
  missMs: 0,
  paths: 0,
  chars: 0,
  reset() {
    this.misses = 0;
    this.missMs = 0;
    this.paths = 0;
    this.chars = 0;
  },
};

export interface Stroked {
  d?: string;
  html?: string;
}
const cache = new LruCache<Stroked>(6000);
export const strokeCache = cache;

export function strokeFor(
  renderer: RendererKey,
  rough: number,
  key: string,
  seed: string,
  width: number,
  box: { w: number; h: number },
  segs: () => Seg[],
): Stroked {
  const k = `${renderer}|${rough}|${width}|${seed}|${key}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const t0 = performance.now();
  let out: Stroked;
  if (renderer === "lite") {
    const d = liteStrokes(segs(), seed, rough);
    out = { d };
    renderStats.paths += 1;
    renderStats.chars += d.length;
  } else {
    const r = inkStrokes(
      segs(),
      seed,
      width,
      renderer === "ink-lean" ? "lean" : "full",
      box,
    );
    out = { html: r.html };
    renderStats.paths += r.pathCount;
    renderStats.chars += r.chars;
  }
  renderStats.misses++;
  renderStats.missMs += performance.now() - t0;
  cache.set(k, out);
  return out;
}

export const roleVars = (role: Role): CSSProperties =>
  ({
    "--s": `var(--r-${role}-s)`,
    "--f": `var(--r-${role}-f)`,
    "--t": `var(--r-${role}-t)`,
  }) as CSSProperties;

/** Smooth fill + two-pass wobbly stroke, positioned in the element's own coordinate space. */
export const SketchShape = memo(function SketchShape(props: {
  id: string;
  geomKey: string;
  fill?: string;
  segs: () => Seg[];
  w: number;
  h: number;
  width?: number;
  dashed?: boolean;
  fillClass?: string;
  strokeClass?: string;
}) {
  const renderer = useCanvas((s) => s.renderer);
  const rough = useCanvas((s) => s.rough);
  const width = props.width ?? 1.75;
  const st = strokeFor(
    renderer,
    rough,
    props.geomKey,
    props.id,
    width,
    { w: props.w, h: props.h },
    props.segs,
  );
  return (
    <svg
      className="cpoc-shape"
      width={props.w}
      height={props.h}
      viewBox={`0 0 ${props.w} ${props.h}`}
      aria-hidden="true"
    >
      {props.fill ? (
        <path d={props.fill} className={props.fillClass ?? "cpoc-fill"} />
      ) : null}
      {st.d ? (
        <path
          d={st.d}
          className={props.strokeClass ?? "cpoc-stroke"}
          strokeWidth={width}
          strokeDasharray={props.dashed ? "7 7" : undefined}
        />
      ) : (
        <g
          className={props.strokeClass ?? "cpoc-stroke-ink"}
          dangerouslySetInnerHTML={{ __html: st.html ?? "" }}
        />
      )}
    </svg>
  );
});

export const IconGlyph = memo(function IconGlyph({
  id,
  size,
  className,
}: {
  id: string;
  size: number;
  className?: string;
}) {
  const icon = iconById[id];
  const dark = useCanvas((s) => s.theme === "dark");
  if (!icon) return null;
  if (icon.family === "brand") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={className}
        aria-label={icon.label}
      >
        <path d={icon.path} fill={brandFill(icon, dark)} />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-label={icon.label}
      dangerouslySetInnerHTML={{ __html: icon.inner ?? "" }}
    />
  );
});

/** Inline text editor used for labels (Enter commits, Shift+Enter newline, Esc cancels). */
export function InlineEdit({
  value,
  onDone,
  className,
  style,
  multiline = true,
  placeholder,
}: {
  value: string;
  onDone: (v: string | null) => void;
  className?: string;
  style?: CSSProperties;
  multiline?: boolean;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  };
  useEffect(fit);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <textarea
      ref={ref}
      className={`cpoc-inline-edit nodrag nowheel nopan ${className ?? ""}`}
      style={style}
      defaultValue={value}
      rows={1}
      spellCheck={false}
      placeholder={placeholder}
      onInput={fit}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && (!multiline || !e.shiftKey)) {
          e.preventDefault();
          finish(e.currentTarget.value);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(null);
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

export function stopEditing() {
  if (getState().editing) setState({ editing: null });
}

/** Commit a text edit for a node field through the same operation path as every other change. */
export function commitText(id: string, field: string, value: string | null) {
  if (
    value !== null &&
    value !==
      (getState().scene.elements[id] as unknown as Record<string, unknown>)?.[
        field
      ]
  )
    commit([{ op: "update", id, patch: { [field]: value } }]);
  stopEditing();
}
