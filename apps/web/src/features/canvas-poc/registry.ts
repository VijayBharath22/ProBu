import type { BoxEl, Role, ShapeKind } from "./scene";
import { iconById, inferRole } from "./icons";

export type FontKey = "excalifont" | "caveat" | "kalam";
export const fontStacks: Record<FontKey, string> = {
  excalifont: '"Excalifont", "Kalam", cursive',
  caveat: '"Caveat Variable", "Caveat", cursive',
  kalam: '"Kalam", cursive',
};
/** Per-font size multiplier so the three faces read at a comparable size. */
export const fontScale: Record<FontKey, number> = {
  excalifont: 1,
  caveat: 1.18,
  kalam: 0.92,
};
export const fontLabels: Record<FontKey, string> = {
  excalifont: "Excalifont (OFL-1.1)",
  caveat: "Caveat (OFL)",
  kalam: "Kalam (OFL)",
};

let ctx: CanvasRenderingContext2D | null = null;
export function measure(
  text: string,
  size: number,
  font: FontKey = "excalifont",
): number {
  if (!ctx) ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * size * 0.55;
  ctx.font = `${size * fontScale[font]}px ${fontStacks[font]}`;
  return Math.max(...text.split("\n").map((l) => ctx!.measureText(l).width));
}

export const BOX_H = 64;
export const FONT_SIZE = 20;

export function boxSize(
  label: string,
  shape: ShapeKind,
  icon?: string,
  font: FontKey = "excalifont",
) {
  const tw = measure(label || " ", FONT_SIZE, font);
  const iconW = icon ? 34 : 0;
  let w = Math.max(
    shape === "cylinder" ? 124 : 112,
    Math.ceil(tw + 44 + iconW),
  );
  let h = BOX_H;
  if (shape === "ellipse") w += 24;
  if (shape === "diamond") {
    w = Math.max(150, w + 40);
    h = 84;
  }
  if (shape === "cylinder") h = 86;
  return { w: Math.round(w / 8) * 8, h };
}

export const shapeDefault = (role: Role, iconId?: string): ShapeKind => {
  if (
    role === "data" &&
    iconId &&
    [
      "database",
      "postgresql",
      "mysql",
      "mongodb",
      "sqlite",
      "redis",
      "cache",
      "key-value",
      "document-db",
    ].includes(iconId)
  )
    return "cylinder";
  if (role === "actor") return "pill";
  return "rounded";
};

export function newBoxFromPicker(
  label: string,
  iconId: string | undefined,
  pos: { x: number; y: number },
  font: FontKey,
): Omit<BoxEl, "id" | "version"> {
  const role = inferRole(label, iconId);
  const shape = shapeDefault(role, iconId);
  const { w, h } = boxSize(label, shape, iconId, font);
  return {
    kind: "box",
    shape,
    role,
    label,
    icon: iconId,
    x: pos.x - w / 2,
    y: pos.y - h / 2,
    w,
    h,
  };
}

export const roleLabels: Record<Role, string> = {
  actor: "Actor",
  network: "Network",
  compute: "Compute",
  data: "Data",
  cache: "Cache",
  messaging: "Messaging",
  security: "Security",
  external: "External",
  neutral: "Neutral",
};

export const iconLabel = (id?: string) =>
  id ? (iconById[id]?.label ?? id) : "";
