import { makeRng } from "@/lib/ink/rng";
import type { OverviewCard } from "./overview-model";

const noteFills = [
  "var(--note-mint)",
  "var(--note-yellow)",
  "var(--note-lilac)",
  "var(--note-peach)",
];

/** A tiny pen-wobbled rectangle path so the real diagram keeps the sketch look. */
function sketchRect(id: string, x: number, y: number, w: number, h: number) {
  const rng = makeRng(`overview-${id}`);
  const j = () => rng.range(-0.9, 0.9);
  const r = 3;
  return (
    `M${x + r + j()} ${y + j()} L${x + w - r + j()} ${y + j()} ` +
    `Q${x + w + j()} ${y + j()} ${x + w + j()} ${y + r + j()} ` +
    `L${x + w + j()} ${y + h - r + j()} ` +
    `Q${x + w + j()} ${y + h + j()} ${x + w - r + j()} ${y + h + j()} ` +
    `L${x + r + j()} ${y + h + j()} ` +
    `Q${x + j()} ${y + h + j()} ${x + j()} ${y + h - r + j()} ` +
    `L${x + j()} ${y + r + j()} Q${x + j()} ${y + j()} ${x + r + j()} ${y + j()} Z`
  );
}

export function SceneSketch({
  scene,
}: {
  scene: NonNullable<OverviewCard["scene"]>;
}) {
  if (!scene.nodes.length) return null;
  const width = 300;
  const height = 128;
  const pad = 14;
  const minX = Math.min(...scene.nodes.map((node) => node.x));
  const minY = Math.min(...scene.nodes.map((node) => node.y));
  const maxX = Math.max(...scene.nodes.map((node) => node.x + node.w));
  const maxY = Math.max(...scene.nodes.map((node) => node.y + node.h));
  const scale = Math.min(
    (width - pad * 2) / Math.max(1, maxX - minX),
    (height - pad * 2) / Math.max(1, maxY - minY),
    0.5,
  );
  const offsetX = (width - (maxX - minX) * scale) / 2;
  const offsetY = (height - (maxY - minY) * scale) / 2;
  const placed = scene.nodes.map((node, index) => {
    const w = Math.max(16, node.w * scale);
    const h = Math.max(12, node.h * scale);
    return {
      ...node,
      index,
      px: offsetX + (node.x - minX) * scale,
      py: offsetY + (node.y - minY) * scale,
      w,
      h,
    };
  });
  const byId = new Map(placed.map((node) => [node.id, node]));

  return (
    <svg
      className="overview-scene"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Diagram of ${scene.nodes.map((node) => node.label).join(", ")}`}
    >
      <g className="overview-scene-links">
        {scene.edges.map(({ from, to }, index) => {
          const a = byId.get(from);
          const b = byId.get(to);
          if (!a || !b) return null;
          const ax = a.px + a.w / 2;
          const ay = a.py + a.h / 2;
          const bx = b.px + b.w / 2;
          const by = b.py + b.h / 2;
          return (
            <path
              key={`${from}-${to}-${index}`}
              d={`M${ax} ${ay} Q${(ax + bx) / 2 + 4} ${(ay + by) / 2 - 5} ${bx} ${by}`}
            />
          );
        })}
      </g>
      {placed.map((node) => (
        <g key={node.id}>
          <path
            className="overview-scene-node"
            d={sketchRect(node.id, node.px, node.py, node.w, node.h)}
            style={{ fill: noteFills[node.index % noteFills.length] }}
          />
          <text
            x={node.px + node.w / 2}
            y={node.py + node.h / 2}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {node.label.length > Math.floor(node.w / 5.2)
              ? `${node.label.slice(0, Math.max(3, Math.floor(node.w / 5.2) - 1))}…`
              : node.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
