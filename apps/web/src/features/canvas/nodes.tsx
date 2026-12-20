import { memo, useMemo, useState, type CSSProperties } from "react";
import {
  Handle,
  NodeResizer,
  Position,
  useConnection,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { getStroke } from "perfect-freehand";
import {
  type BoxEl,
  type FrameEl,
  type GroupEl,
  type IconEl,
  type ImageEl,
  type NodeEl,
  type ScreenEl,
  type StickyEl,
  type StrokeEl,
  type TableEl,
  type TextEl,
  type WireEl,
} from "./scene";
import {
  IconGlyph,
  InlineEdit,
  SketchShape,
  commitText,
  roleVars,
  stopEditing,
} from "./parts";
import { TABLE_HEAD, TABLE_ROW } from "./router";
import { FONT_SIZE, measure } from "./registry";
import { ellipseSeg, rectSegs, shapeGeom, type Seg } from "./sketch";
import {
  beginGesture,
  commit,
  endGesture,
  getState,
  setState,
  useCanvas,
} from "./store";

export type CData = { el: NodeEl };
export type CNode = Node<CData>;

export const tableHeight = (n: number) =>
  TABLE_HEAD + Math.max(1, n) * TABLE_ROW + 8;

/**
 * Scenes written by agents estimate table height with a shorter row pitch than
 * the editor draws. Show every row inside the box without rewriting the scene.
 */
export const tableDisplayHeight = (el: TableEl) =>
  Math.max(el.h, tableHeight(el.columns.length));

function Resizer({
  id,
  selected,
  el,
  keepAspect,
  minW = 40,
  minH = 28,
}: {
  id: string;
  selected: boolean;
  el: NodeEl;
  keepAspect?: boolean;
  minW?: number;
  minH?: number;
}) {
  if (el.locked) return null;
  return (
    <NodeResizer
      nodeId={id}
      isVisible={selected}
      minWidth={minW}
      minHeight={minH}
      keepAspectRatio={keepAspect}
      handleClassName="cpoc-resize-handle"
      lineClassName="cpoc-resize-line"
      onResizeStart={() => beginGesture()}
      onResize={(_, p) => {
        commit(
          [
            {
              op: "update",
              id,
              patch: {
                x: p.x,
                y: p.y,
                w: Math.round(p.width),
                h: Math.round(p.height),
              },
            },
          ],
          { history: false },
        );
      }}
      onResizeEnd={() => endGesture()}
    />
  );
}

/** One full-size connection target; only receives pointer events while the arrow tool is active. */
function BodyHandle() {
  return (
    <Handle
      id="body"
      type="source"
      position={Position.Right}
      className="cpoc-handle-body"
      isConnectableStart
      isConnectableEnd
    />
  );
}

function useSnapTarget(id: string) {
  return useConnection(
    (c) => c.inProgress && c.toNode?.id === id && c.fromNode?.id !== id,
  );
}

/** Font sizes go through --fscale so the font switch can rescale each face to a comparable size. */
const fs = (px: number) => `calc(${px}px * var(--fscale, 1))`;
function labelStyle(scale = 1): CSSProperties {
  return { fontSize: fs(FONT_SIZE * scale) };
}

// ---- box ----------------------------------------------------------------------------------------
export const BoxNode = memo(function BoxNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as BoxEl;
  const editing = useCanvas((s) => s.editing === id);
  const snap = useSnapTarget(id);
  const geom = useMemo(
    () => shapeGeom(el.shape, el.w, el.h),
    [el.shape, el.w, el.h],
  );
  const hasLabel = el.label.trim().length > 0;
  return (
    <div
      className="cpoc-node cpoc-box"
      style={roleVars(el.role)}
      data-snap={snap || undefined}
      data-shape={el.shape}
    >
      <SketchShape
        id={id}
        geomKey={`${el.shape}:${el.w}x${el.h}`}
        fill={geom.fill}
        segs={() => geom.segs}
        w={el.w}
        h={el.h}
      />
      <div
        className="cpoc-box-content"
        style={
          el.shape === "cylinder"
            ? { paddingTop: Math.min(el.h * 0.17, 20) }
            : undefined
        }
      >
        {el.icon && hasLabel ? (
          <IconGlyph id={el.icon} size={26} className="cpoc-box-icon" />
        ) : null}
        {editing ? (
          <InlineEdit
            value={el.label}
            className="cpoc-label-edit"
            style={labelStyle(el.fontScale)}
            onDone={(v) => commitText(id, "label", v)}
          />
        ) : (
          <span className="cpoc-label" style={labelStyle(el.fontScale)}>
            {el.label}
          </span>
        )}
      </div>
      {el.icon && !hasLabel && !editing ? (
        <span className="cpoc-icon-badge">
          <IconGlyph id={el.icon} size={22} />
        </span>
      ) : null}
      <BodyHandle />
      <Resizer id={id} selected={selected} el={el} />
    </div>
  );
});

// ---- standalone icon ----------------------------------------------------------------------------
export const IconNode = memo(function IconNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as IconEl;
  const editing = useCanvas((s) => s.editing === id);
  const snap = useSnapTarget(id);
  const size = Math.min(el.w, el.h - (el.label || editing ? 22 : 0));
  return (
    <div className="cpoc-node cpoc-icon" data-snap={snap || undefined}>
      <div className="cpoc-icon-art">
        <IconGlyph id={el.icon} size={Math.max(16, size)} />
      </div>
      {editing ? (
        <InlineEdit
          value={el.label ?? ""}
          className="cpoc-caption-edit"
          onDone={(v) => commitText(id, "label", v)}
        />
      ) : el.label ? (
        <span className="cpoc-caption">{el.label}</span>
      ) : null}
      <BodyHandle />
      <Resizer
        id={id}
        selected={selected}
        el={el}
        keepAspect
        minW={24}
        minH={24}
      />
    </div>
  );
});

// ---- sticky -------------------------------------------------------------------------------------
export const StickyNode = memo(function StickyNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as StickyEl;
  const editing = useCanvas((s) => s.editing === id);
  return (
    <div
      className="cpoc-node cpoc-sticky"
      data-tone={el.tone}
      style={{ transform: `rotate(${el.rotate ?? -1.5}deg)` }}
    >
      <div className="cpoc-sticky-body">
        {editing ? (
          <InlineEdit
            value={el.text}
            className="cpoc-sticky-edit"
            onDone={(v) => commitText(id, "text", v)}
          />
        ) : (
          <span className="cpoc-sticky-text">{el.text}</span>
        )}
      </div>
      <Resizer id={id} selected={selected} el={el} minW={90} minH={70} />
    </div>
  );
});

// ---- free text ----------------------------------------------------------------------------------
export const TextNode = memo(function TextNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as TextEl;
  const editing = useCanvas((s) => s.editing === id);
  const font = useCanvas((s) => s.font);
  return (
    <div
      className="cpoc-node cpoc-text"
      style={el.role ? roleVars(el.role) : undefined}
    >
      {editing ? (
        <InlineEdit
          value={el.text}
          className="cpoc-text-edit"
          style={{ fontSize: fs(el.size) }}
          onDone={(v) => {
            if (v !== null && v.trim()) {
              const w = Math.ceil(measure(v, el.size, font)) + 12;
              const lines = v.split("\n").length;
              commit([
                {
                  op: "update",
                  id,
                  patch: {
                    text: v,
                    w: Math.max(40, w),
                    h: Math.ceil(lines * el.size * 1.35) + 6,
                  },
                },
              ]);
              stopEditing();
            } else if (v !== null) {
              commit([{ op: "delete", id }]);
              stopEditing();
            } else stopEditing();
          }}
        />
      ) : (
        <span className="cpoc-text-body" style={{ fontSize: fs(el.size) }}>
          {el.text}
        </span>
      )}
      <Resizer id={id} selected={selected} el={el} minW={30} minH={20} />
    </div>
  );
});

// ---- group / frame ------------------------------------------------------------------------------
export const GroupNode = memo(function GroupNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as GroupEl;
  const editing = useCanvas((s) => s.editing === id);
  const geom = useMemo(() => shapeGeom("rounded", el.w, el.h), [el.w, el.h]);
  return (
    <div className="cpoc-node cpoc-group" style={roleVars(el.role)}>
      <SketchShape
        id={id}
        geomKey={`g:${el.w}x${el.h}`}
        fill={geom.fill}
        segs={() => geom.segs}
        w={el.w}
        h={el.h}
        width={1.5}
        fillClass="cpoc-fill cpoc-group-fill"
        strokeClass="cpoc-stroke cpoc-group-stroke"
      />
      <div className="cpoc-group-title">
        {editing ? (
          <InlineEdit
            value={el.label}
            className="cpoc-title-edit"
            multiline={false}
            onDone={(v) => commitText(id, "label", v)}
          />
        ) : (
          <span className="cpoc-group-label">{el.label}</span>
        )}
      </div>
      <Resizer id={id} selected={selected} el={el} minW={120} minH={80} />
    </div>
  );
});

export const FrameNode = memo(function FrameNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as FrameEl;
  const editing = useCanvas((s) => s.editing === id);
  const segs = useMemo(() => rectSegs(el.w, el.h, 3), [el.w, el.h]);
  return (
    <div className="cpoc-node cpoc-frame">
      <SketchShape
        id={id}
        geomKey={`f:${el.w}x${el.h}`}
        segs={() => segs}
        w={el.w}
        h={el.h}
        width={1.25}
        strokeClass="cpoc-stroke cpoc-frame-stroke"
      />
      <div className="cpoc-frame-title">
        {editing ? (
          <InlineEdit
            value={el.title}
            className="cpoc-title-edit"
            multiline={false}
            onDone={(v) => commitText(id, "title", v)}
          />
        ) : (
          <span># {el.title}</span>
        )}
      </div>
      <Resizer id={id} selected={selected} el={el} minW={160} minH={100} />
    </div>
  );
});

// ---- structured database table ------------------------------------------------------------------
function KeyGlyph({ col }: { col: TableEl["columns"][number] }) {
  if (col.pk)
    return (
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        className="cpoc-key cpoc-key-pk"
        aria-label="Primary key"
      >
        <circle
          cx="8"
          cy="15"
          r="4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          d="m11 12 8-8M16 7l2.5 2.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    );
  if (col.fk)
    return (
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        className="cpoc-key cpoc-key-fk"
        aria-label="Foreign key"
      >
        <path
          d="M4 12h12m-4-5 5 5-5 5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
    );
  return <span className="cpoc-key cpoc-key-none" />;
}

export const TableNode = memo(function TableNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as TableEl;
  const editing = useCanvas((s) => s.editing);
  const snap = useSnapTarget(id);
  const height = tableDisplayHeight(el);
  const geom = useMemo(
    () => shapeGeom("rounded", el.w, height),
    [el.w, height],
  );
  const lines = useMemo<Seg[]>(() => {
    const out: Seg[] = [
      [
        [0, TABLE_HEAD],
        [el.w, TABLE_HEAD],
      ],
    ];
    for (let i = 1; i < el.columns.length; i++)
      out.push([
        [0, TABLE_HEAD + i * TABLE_ROW],
        [el.w, TABLE_HEAD + i * TABLE_ROW],
      ]);
    return out;
  }, [el.w, el.columns.length]);
  const patchCol = (colId: string, patch: Record<string, unknown>) =>
    commit([
      {
        op: "update",
        id,
        patch: {
          columns: el.columns.map((c) =>
            c.id === colId ? { ...c, ...patch } : c,
          ),
        },
      },
    ]);
  const cycleKey = (c: TableEl["columns"][number]) =>
    patchCol(
      c.id,
      c.pk ? { pk: false, fk: true } : c.fk ? { fk: false } : { pk: true },
    );
  const removeCol = (colId: string) => {
    if (el.columns.length <= 1) return;
    const columns = el.columns.filter((c) => c.id !== colId);
    commit([
      { op: "update", id, patch: { columns, h: tableHeight(columns.length) } },
    ]);
  };
  return (
    <div
      className="cpoc-node cpoc-table"
      style={roleVars(el.role)}
      data-snap={snap || undefined}
    >
      <SketchShape
        id={id}
        geomKey={`t:${el.w}x${height}:${el.columns.length}`}
        fill={geom.fill}
        segs={() => [...geom.segs, ...lines]}
        w={el.w}
        h={height}
      />
      <div
        className="cpoc-table-head"
        style={{ height: TABLE_HEAD }}
        onDoubleClick={() => setState({ editing: `${id}#name` })}
      >
        {editing === `${id}#name` ? (
          <InlineEdit
            value={el.name}
            className="cpoc-table-edit"
            multiline={false}
            onDone={(v) => commitText(id, "name", v)}
          />
        ) : (
          <>
            <span className="cpoc-table-name" title={el.name}>
              {el.name}
            </span>
            {el.schema ? (
              <span className="cpoc-table-schema" title={el.schema}>
                {el.schema}
              </span>
            ) : null}
          </>
        )}
      </div>
      {el.columns.map((c, i) => {
        const nameKey = `${id}#${c.id}#name`;
        const typeKey = `${id}#${c.id}#type`;
        return (
          <div
            key={c.id}
            className="cpoc-col"
            style={{ top: TABLE_HEAD + i * TABLE_ROW, height: TABLE_ROW }}
            data-pk={c.pk || undefined}
            data-fk={c.fk || undefined}
          >
            <button
              type="button"
              className="cpoc-col-key nodrag"
              title="Toggle key: PK → FK → none"
              onClick={() => cycleKey(c)}
            >
              <KeyGlyph col={c} />
            </button>
            <span
              className="cpoc-col-name"
              title={c.name}
              onDoubleClick={() => setState({ editing: nameKey })}
            >
              {editing === nameKey ? (
                <InlineEdit
                  value={c.name}
                  className="cpoc-col-edit"
                  multiline={false}
                  onDone={(v) => {
                    if (v !== null && v.trim())
                      patchCol(c.id, { name: v.trim() });
                    stopEditing();
                  }}
                />
              ) : (
                c.name
              )}
            </span>
            <span
              className="cpoc-col-type"
              title={c.type}
              onDoubleClick={() => setState({ editing: typeKey })}
            >
              {editing === typeKey ? (
                <InlineEdit
                  value={c.type}
                  className="cpoc-col-edit"
                  multiline={false}
                  onDone={(v) => {
                    if (v !== null && v.trim())
                      patchCol(c.id, { type: v.trim() });
                    stopEditing();
                  }}
                />
              ) : (
                <>
                  {c.type}
                  {c.nullable ? <i className="cpoc-null">?</i> : null}
                </>
              )}
            </span>
            {selected ? (
              <button
                type="button"
                className="cpoc-col-del nodrag"
                title="Remove column"
                onClick={() => removeCol(c.id)}
              >
                ×
              </button>
            ) : null}
            <Handle
              id={`col:${c.id}`}
              type="source"
              position={Position.Right}
              className="cpoc-handle-col"
              isConnectableStart
              isConnectableEnd
              style={{ top: 0, height: TABLE_ROW }}
            />
          </div>
        );
      })}
      <BodyHandle />
      <Resizer id={id} selected={selected} el={el} minW={190} minH={el.h} />
    </div>
  );
});

// ---- screens and wireframe widgets --------------------------------------------------------------
export const ScreenNode = memo(function ScreenNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as ScreenEl;
  const editing = useCanvas((s) => s.editing === id);
  const snap = useSnapTarget(id);
  const r = el.device === "mobile" ? 26 : el.device === "tablet" ? 20 : 8;
  const segs = useMemo<Seg[]>(() => {
    const out = rectSegs(el.w, el.h, r);
    if (el.device === "desktop") {
      out.push([
        [0, 30],
        [el.w, 30],
      ]);
    } else {
      out.push([
        [el.w / 2 - 28, 14],
        [el.w / 2 + 28, 14],
      ]);
      out.push([
        [el.w / 2 - 34, el.h - 12],
        [el.w / 2 + 34, el.h - 12],
      ]);
    }
    return out;
  }, [el.w, el.h, el.device, r]);
  const fill = useMemo(
    () => shapeGeom("rounded", el.w, el.h).fill,
    [el.w, el.h],
  );
  return (
    <div
      className="cpoc-node cpoc-screen"
      data-device={el.device}
      data-snap={snap || undefined}
    >
      <SketchShape
        id={id}
        geomKey={`s:${el.device}:${el.w}x${el.h}`}
        fill={fill}
        segs={() => segs}
        w={el.w}
        h={el.h}
        width={2}
        fillClass="cpoc-fill cpoc-screen-fill"
        strokeClass="cpoc-stroke cpoc-screen-stroke"
      />
      {el.device === "desktop" ? (
        <div className="cpoc-screen-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      ) : null}
      <div className="cpoc-screen-title">
        {editing ? (
          <InlineEdit
            value={el.title}
            className="cpoc-title-edit"
            multiline={false}
            onDone={(v) => commitText(id, "title", v)}
          />
        ) : (
          el.title
        )}
      </div>
      <BodyHandle />
      <Resizer id={id} selected={selected} el={el} minW={160} minH={200} />
    </div>
  );
});

export const WireNode = memo(function WireNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as WireEl;
  const editing = useCanvas((s) => s.editing === id);
  const snap = useSnapTarget(id);
  const { fill, segs, extra } = useMemo(() => {
    const w = el.w;
    const h = el.h;
    switch (el.widget) {
      case "button": {
        const g = shapeGeom("rounded", w, h);
        return { fill: g.fill, segs: g.segs, extra: [] as Seg[] };
      }
      case "input": {
        const g = shapeGeom("rectangle", w, h);
        return { fill: g.fill, segs: g.segs, extra: [] as Seg[] };
      }
      case "nav": {
        const segs = rectSegs(w, h, 6);
        const n = Math.max(2, el.label.split(/\s{2,}/).filter(Boolean).length);
        for (let i = 1; i < n; i++)
          segs.push([
            [(i * w) / n, 6],
            [(i * w) / n, h - 6],
          ]);
        return {
          fill: shapeGeom("rectangle", w, h).fill,
          segs,
          extra: [] as Seg[],
        };
      }
      case "card": {
        const segs = rectSegs(w, h, 8);
        const ih = h * 0.5;
        segs.push(
          ...rectSegs(w - 24, ih, 4).map((s) =>
            s.map(([x, y]) => [x + 12, y + 12] as [number, number]),
          ),
        );
        segs.push([
          [12, 12],
          [w - 12, 12 + ih],
        ]);
        segs.push([
          [w - 12, 12],
          [12, 12 + ih],
        ]);
        segs.push([
          [14, h - 16],
          [w * 0.5, h - 16],
        ]);
        return {
          fill: shapeGeom("rounded", w, h).fill,
          segs,
          extra: [] as Seg[],
        };
      }
      case "image": {
        const segs = rectSegs(w, h, 4);
        segs.push([
          [0, 0],
          [w, h],
        ]);
        segs.push([
          [w, 0],
          [0, h],
        ]);
        return {
          fill: shapeGeom("rectangle", w, h).fill,
          segs,
          extra: [] as Seg[],
        };
      }
      case "avatar": {
        const e = ellipseSeg(w / 2, h / 2, w / 2, h / 2);
        return {
          fill: shapeGeom("ellipse", w, h).fill,
          segs: [e],
          extra: [] as Seg[],
        };
      }
      case "tabs": {
        const segs = rectSegs(w, h, 6);
        const n = Math.max(2, el.label.split(/\s{2,}/).filter(Boolean).length);
        for (let i = 1; i < n; i++)
          segs.push([
            [(i * w) / n, 0],
            [(i * w) / n, h],
          ]);
        return {
          fill: shapeGeom("rectangle", w, h).fill,
          segs,
          extra: [] as Seg[],
        };
      }
      default: {
        const lines: Seg[] = [];
        const n = Math.max(2, Math.floor(h / 14));
        for (let i = 0; i < n; i++) {
          const len = i === n - 1 ? w * 0.55 : w;
          lines.push([
            [0, 6 + i * 14],
            [len, 6 + i * 14],
          ]);
        }
        return { fill: undefined, segs: lines, extra: [] as Seg[] };
      }
    }
  }, [el.widget, el.w, el.h, el.label]);
  const text =
    el.widget === "button" ||
    el.widget === "input" ||
    el.widget === "nav" ||
    el.widget === "tabs" ||
    el.widget === "card";
  return (
    <div
      className="cpoc-node cpoc-wire"
      data-widget={el.widget}
      data-snap={snap || undefined}
    >
      <SketchShape
        id={id}
        geomKey={`w:${el.widget}:${el.w}x${el.h}:${el.widget === "nav" || el.widget === "tabs" ? el.label.split(/\s{2,}/).filter(Boolean).length : 0}`}
        fill={fill}
        segs={() => [...segs, ...extra]}
        w={el.w}
        h={el.h}
        width={1.6}
        fillClass="cpoc-fill cpoc-wire-fill"
        strokeClass="cpoc-stroke cpoc-wire-stroke"
      />
      {text ? (
        <div className="cpoc-wire-label" data-widget={el.widget}>
          {editing ? (
            <InlineEdit
              value={el.label}
              className="cpoc-label-edit"
              multiline={false}
              onDone={(v) => commitText(id, "label", v)}
            />
          ) : el.widget === "nav" || el.widget === "tabs" ? (
            el.label
              .split(/\s{2,}/)
              .filter(Boolean)
              .map((t, i) => <span key={i}>{t}</span>)
          ) : (
            el.label
          )}
        </div>
      ) : null}
      <BodyHandle />
      <Resizer id={id} selected={selected} el={el} minW={24} minH={16} />
    </div>
  );
});

// ---- freehand -----------------------------------------------------------------------------------
const strokePathCache = new Map<string, string>();
export function strokeOutline(
  pts: number[],
  size: number,
  live = false,
): string {
  const key = `${size}|${pts.length}|${pts[0]}|${pts[pts.length - 1]}|${pts[Math.floor(pts.length / 2)]}`;
  if (!live) {
    const hit = strokePathCache.get(key);
    if (hit) return hit;
  }
  const input: number[][] = [];
  for (let i = 0; i + 1 < pts.length; i += 2)
    input.push([pts[i]!, pts[i + 1]!]);
  const o = getStroke(input, {
    size,
    thinning: 0.35,
    smoothing: 0.6,
    streamline: 0.5,
    simulatePressure: true,
    last: !live,
  });
  if (!o.length) return "";
  let d = `M${o[0]![0]!.toFixed(1)} ${o[0]![1]!.toFixed(1)}`;
  for (let i = 1; i < o.length; i++) {
    const [x0, y0] = o[i]!;
    const [x1, y1] = o[(i + 1) % o.length]!;
    d += `Q${x0!.toFixed(1)} ${y0!.toFixed(1)} ${((x0! + x1!) / 2).toFixed(1)} ${((y0! + y1!) / 2).toFixed(1)}`;
  }
  d += "Z";
  if (!live) {
    if (strokePathCache.size > 4000) strokePathCache.clear();
    strokePathCache.set(key, d);
  }
  return d;
}

export const StrokeNode = memo(function StrokeNode({ data }: NodeProps<CNode>) {
  const el = data.el as StrokeEl;
  const d = useMemo(() => strokeOutline(el.pts, el.size), [el.pts, el.size]);
  return (
    <div className="cpoc-node cpoc-stroke-node" style={roleVars(el.role)}>
      <svg
        width={el.w}
        height={el.h}
        viewBox={`0 0 ${el.w} ${el.h}`}
        style={{ overflow: "visible" }}
        aria-hidden="true"
      >
        <path d={d} className="cpoc-ink-stroke" />
      </svg>
    </div>
  );
});

const ImageNode = memo(function ImageNode({
  id,
  data,
  selected,
}: NodeProps<CNode>) {
  const el = data.el as ImageEl;
  const base = useCanvas((state) => state.imageBase);
  const url = base ? base + "/" + el.fileId + "/preview" : undefined;
  return (
    <div className="cpoc-image-node">
      {url && <CanvasImage key={url} url={url} />}
      <Resizer id={id} el={el} selected={selected} keepAspect />
      <BodyHandle />
    </div>
  );
});
function CanvasImage({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span>Image unavailable</span>
  ) : (
    <img
      src={url}
      alt="Canvas image"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

export const nodeTypes = {
  image: ImageNode,
  box: BoxNode,
  icon: IconNode,
  sticky: StickyNode,
  text: TextNode,
  group: GroupNode,
  frame: FrameNode,
  table: TableNode,
  screen: ScreenNode,
  wire: WireNode,
  stroke: StrokeNode,
};

export { getState };
