export const palette = [
  ["Desk", "--desk"],
  ["Paper", "--paper"],
  ["Paper alt", "--paper-alt"],
  ["Card", "--paper-card"],
  ["Ink", "--ink"],
  ["Muted", "--ink-muted"],
  ["Rule", "--rule"],
  ["Orange", "--action-swatch"],
  ["Action", "--action"],
  ["Highlight", "--highlight"],
  ["AI", "--ai"],
  ["Success", "--success"],
  ["Info", "--info"],
  ["Warning", "--warning"],
  ["Danger", "--danger"],
] as const;

export const notes = [
  {
    title: "Yellow",
    description: "Pinned info and quick actions",
    color: "yellow",
  },
  {
    title: "Mint",
    description: "Documents and successful changes",
    color: "green",
  },
  { title: "Lilac", description: "AI and canvas suggestions", color: "pink" },
  {
    title: "Peach",
    description: "Sensitive items and warnings",
    color: "orange",
  },
  { title: "Blue", description: "Files and resources", color: "blue" },
] as const;

export const task = {
  id: "HS-107",
  summary: "Build WebSocket stream parser",
  description: "Handle incremental events from the telemetry stream.",
  date: "Dec 16",
};

export const people = [
  { initials: "VB", name: "Vijay Bharath", color: "mint" },
  { initials: "RK", name: "Rae Kim", color: "yellow" },
  { initials: "MP", name: "Maya Patel", color: "blue" },
] as const;

export const sizes = [4, 8, 12, 16, 24, 32, 48] as const;
