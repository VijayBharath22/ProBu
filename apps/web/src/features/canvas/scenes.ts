import {
  applyOps,
  emptyScene,
  type Cardinality,
  type Column,
  type NewEdge,
  type NewNode,
  type Op,
  type Role,
  type Scene,
  type ShapeKind,
} from "./scene";
import { boxSize } from "./registry";
import { inferRole } from "./icons";

/**
 * Synthetic scenes. No real project data. Every scene is built through the same operation
 * vocabulary (`applyOps`) that the editor and a future MCP tool would use.
 */
class B {
  ops: Op[] = [];
  private n = 0;
  add(el: NewNode | NewEdge) {
    this.ops.push({ op: "add", el });
  }
  id(p: string) {
    return `${p}${this.n++}`;
  }
  box(
    id: string,
    label: string,
    x: number,
    y: number,
    o: {
      w?: number;
      h?: number;
      role?: Role;
      shape?: ShapeKind;
      icon?: string;
      parent?: string;
    } = {},
  ) {
    const role = o.role ?? inferRole(label, o.icon);
    const shape = o.shape ?? (role === "actor" ? "pill" : "rounded");
    const size = boxSize(label, shape, o.icon);
    this.add({
      id,
      kind: "box",
      shape,
      role,
      label,
      icon: o.icon,
      x,
      y,
      // Never narrower than the label needs, so text does not wrap in any scene.
      w: Math.max(o.w ?? 0, size.w),
      h: Math.max(o.h ?? 0, size.h),
      parentId: o.parent,
    });
    return id;
  }
  group(
    id: string,
    label: string,
    x: number,
    y: number,
    w: number,
    h: number,
    role: Role,
    parent?: string,
  ) {
    this.add({ id, kind: "group", label, role, x, y, w, h, parentId: parent });
    return id;
  }
  edge(
    from: string,
    to: string,
    o: {
      label?: string;
      style?: "solid" | "dashed" | "dotted";
      route?: "elbow" | "curved" | "straight";
      fromPort?: string;
      toPort?: string;
      card?: { from?: Cardinality; to?: Cardinality };
      head?: "end" | "both" | "none";
    } = {},
  ) {
    this.add({
      kind: "edge",
      from: { id: from, port: o.fromPort },
      to: { id: to, port: o.toPort },
      route: o.route ?? "elbow",
      style: o.style ?? "solid",
      head: o.head ?? "end",
      label: o.label,
      card: o.card,
    });
  }
  sticky(
    id: string,
    text: string,
    x: number,
    y: number,
    w = 210,
    h = 150,
    tone: "yellow" | "green" | "pink" | "blue" = "yellow",
    rotate = -1.5,
  ) {
    this.add({ id, kind: "sticky", text, tone, rotate, x, y, w, h });
  }
  text(
    id: string,
    text: string,
    x: number,
    y: number,
    size = 20,
    w = 200,
    role?: Role,
  ) {
    this.add({
      id,
      kind: "text",
      text,
      size,
      x,
      y,
      w,
      h: Math.ceil(size * 1.4),
      role,
    });
  }
  icon(
    id: string,
    icon: string,
    x: number,
    y: number,
    size = 96,
    label?: string,
  ) {
    this.add({
      id,
      kind: "icon",
      icon,
      label,
      x,
      y,
      w: size,
      h: size + (label ? 24 : 0),
    });
  }
  stroke(
    id: string,
    pts: [number, number][],
    role: Role = "neutral",
    size = 5,
  ) {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const flat: number[] = [];
    for (const [px, py] of pts)
      flat.push(Math.round((px - x) * 10) / 10, Math.round((py - y) * 10) / 10);
    this.add({
      id,
      kind: "stroke",
      pts: flat,
      role,
      size,
      x,
      y,
      w: Math.max(...xs) - x || 1,
      h: Math.max(...ys) - y || 1,
    });
  }
  build(): Scene {
    const r = applyOps(emptyScene(), 0, this.ops);
    if (!r.ok) throw new Error(`Scene build failed: ${r.message}`);
    return r.scene;
  }
}

// ---- 1. URL shortener (direct comparison with the JojoPen sample) --------------------------------
export function urlShortener(): Scene {
  const b = new B();
  b.sticky(
    "note",
    "301s are cacheable — let the CDN absorb redirects",
    270,
    186,
    210,
    150,
    "yellow",
    -1.2,
  );
  b.box("user", "User", 256, 396, {
    w: 128,
    h: 68,
    role: "actor",
    shape: "pill",
  });
  b.box("cdn", "CDN", 432, 396, { w: 128, h: 68, role: "network" });
  b.box("gw", "API Gateway", 608, 396, { w: 160, h: 68, role: "network" });
  b.group("backend", "Backend", 848, 238, 256, 408, "compute");
  b.box("short", "Shortener service", 32, 64, {
    w: 192,
    h: 68,
    role: "compute",
    parent: "backend",
  });
  b.box("auth", "Auth service", 32, 176, {
    w: 192,
    h: 68,
    role: "neutral",
    parent: "backend",
  });
  b.box("worker", "Analytics worker", 32, 304, {
    w: 192,
    h: 68,
    role: "compute",
    parent: "backend",
  });
  b.box("pg", "Postgres", 1200, 240, {
    w: 144,
    h: 92,
    role: "data",
    shape: "cylinder",
  });
  b.box("redis", "Redis", 1200, 382, { w: 144, h: 68, role: "cache" });
  b.box("kafka", "Kafka", 1200, 542, { w: 144, h: 68, role: "messaging" });
  b.edge("user", "cdn");
  b.edge("cdn", "gw");
  b.edge("gw", "short");
  b.edge("gw", "auth", { label: "verify" });
  b.edge("short", "pg", { label: "write" });
  b.edge("short", "redis", { label: "cache" });
  b.edge("short", "kafka", { label: "click event", style: "dashed" });
  b.edge("kafka", "worker", { label: "consume" });
  b.stroke(
    "check",
    [
      [250, 560],
      [275, 600],
      [300, 585],
      [345, 530],
    ],
    "data",
    6,
  );
  b.icon("k8s", "kubernetes", 1240, 700, 84);
  b.icon("mongo", "mongodb", 1100, 740, 70);
  b.icon("redisLogo", "redis", 1150, 748, 64);
  return b.build();
}

// ---- 2. Complex architecture ---------------------------------------------------------------------
export function complexArchitecture(): Scene {
  const b = new B();
  b.sticky(
    "n1",
    "Rate-limit at the gateway. Needs a decision.",
    20,
    -40,
    220,
    120,
    "yellow",
    -2,
  );
  b.sticky(
    "n2",
    "Cache TTL 60s for catalog reads",
    1560,
    40,
    200,
    110,
    "green",
    1.5,
  );
  b.box("user", "Customer", 0, 190, {
    w: 150,
    h: 64,
    role: "actor",
    icon: "stick-figure",
    shape: "pill",
  });
  b.group("fe", "Frontend", 240, 90, 240, 300, "actor");
  b.box("web", "Web app", 24, 56, {
    w: 190,
    h: 64,
    role: "actor",
    icon: "react",
    parent: "fe",
  });
  b.box("mobile", "Mobile app", 24, 160, {
    w: 190,
    h: 64,
    role: "actor",
    icon: "mobile",
    parent: "fe",
  });
  b.group("edge", "Edge", 540, 90, 240, 300, "network");
  b.box("cdn", "CDN", 24, 56, {
    w: 190,
    h: 64,
    role: "network",
    icon: "cdn",
    parent: "edge",
  });
  b.box("gw", "API Gateway", 24, 160, {
    w: 190,
    h: 64,
    role: "network",
    icon: "gateway",
    parent: "edge",
  });
  b.group("k8s", "Kubernetes cluster", 850, -20, 560, 640, "compute");
  b.group("ns", "backend namespace", 24, 60, 512, 330, "compute", "k8s");
  b.box("auth", "Auth service", 24, 60, {
    w: 210,
    h: 64,
    role: "security",
    icon: "lock",
    parent: "ns",
  });
  b.box("orders", "Orders API", 24, 164, {
    w: 210,
    h: 64,
    role: "compute",
    icon: "nodedotjs",
    parent: "ns",
  });
  b.box("search", "Search service", 270, 60, {
    w: 210,
    h: 64,
    role: "compute",
    icon: "elasticsearch",
    parent: "ns",
  });
  b.box("worker", "Worker service", 270, 164, {
    w: 210,
    h: 64,
    role: "compute",
    icon: "worker",
    parent: "ns",
  });
  b.group("data", "Data", 24, 420, 512, 190, "data", "k8s");
  b.box("pg", "PostgreSQL", 24, 52, {
    w: 150,
    h: 100,
    role: "data",
    icon: "postgresql",
    shape: "cylinder",
    parent: "data",
  });
  b.box("redis", "Redis", 190, 52, {
    w: 140,
    h: 100,
    role: "cache",
    icon: "redis",
    shape: "cylinder",
    parent: "data",
  });
  b.box("queue", "Message queue", 346, 62, {
    w: 150,
    h: 76,
    role: "messaging",
    icon: "rabbitmq",
    parent: "data",
  });
  b.box("stripe", "Stripe", 1560, 250, {
    w: 150,
    h: 64,
    role: "external",
    icon: "stripe",
  });
  b.box("obs", "Metrics", 1560, 420, {
    w: 150,
    h: 64,
    role: "compute",
    icon: "grafana",
  });
  b.edge("user", "web", { label: "browses" });
  b.edge("web", "cdn");
  b.edge("cdn", "gw", { route: "straight" });
  b.edge("mobile", "gw", { label: "HTTPS" });
  b.edge("gw", "auth", { label: "verify" });
  b.edge("gw", "orders", { label: "route" });
  b.edge("orders", "pg", { label: "write" });
  b.edge("orders", "redis", { label: "lookup" });
  b.edge("search", "pg", { label: "index sync", style: "dashed" });
  b.edge("orders", "queue", { label: "order.created", style: "dashed" });
  b.edge("queue", "worker", { label: "consume", style: "dashed" });
  b.edge("worker", "stripe", { label: "charge", style: "dashed" });
  b.edge("worker", "obs", { label: "emit", style: "dotted" });
  b.text("t1", "Async path: events → worker → payments", 880, 650, 20, 420);
  b.icon("dockerLogo", "docker", 1430, 600, 72, "Docker");
  b.icon("nginxLogo", "nginx", 560, 440, 72, "NGINX");
  return b.build();
}

// ---- 3. Database design ---------------------------------------------------------------------------
const col = (
  id: string,
  name: string,
  type: string,
  o: Partial<Column> = {},
): Column => ({ id, name, type, ...o });
export function database(): Scene {
  const b = new B();
  const TH = (n: number) => 38 + n * 30 + 8;
  const table = (
    id: string,
    name: string,
    x: number,
    y: number,
    columns: Column[],
    schema = "public",
  ) =>
    b.add({
      id,
      kind: "table",
      name,
      schema,
      role: "data",
      columns,
      x,
      y,
      w: 270,
      h: TH(columns.length),
    });
  table("users", "users", 60, 60, [
    col("id", "id", "uuid", { pk: true }),
    col("email", "email", "text", { unique: true }),
    col("name", "name", "text"),
    col("created", "created_at", "timestamptz"),
  ]);
  table("projects", "projects", 500, 40, [
    col("id", "id", "uuid", { pk: true }),
    col("owner", "owner_id", "uuid", { fk: true }),
    col("title", "title", "text"),
    col("archived", "archived_at", "timestamptz", { nullable: true }),
  ]);
  table("members", "project_members", 500, 310, [
    col("pid", "project_id", "uuid", { pk: true, fk: true }),
    col("uid", "user_id", "uuid", { pk: true, fk: true }),
    col("joined", "joined_at", "timestamptz"),
  ]);
  table("tasks", "tasks", 940, 80, [
    col("id", "id", "uuid", { pk: true }),
    col("project", "project_id", "uuid", { fk: true }),
    col("assignee", "assignee_id", "uuid", { fk: true, nullable: true }),
    col("title", "title", "text"),
    col("status", "status", "task_status"),
  ]);
  table("comments", "comments", 940, 420, [
    col("id", "id", "uuid", { pk: true }),
    col("task", "task_id", "uuid", { fk: true }),
    col("author", "author_id", "uuid", { fk: true }),
    col("body", "body", "text"),
  ]);
  b.edge("projects", "users", {
    fromPort: "owner",
    toPort: "id",
    card: { from: "N", to: "1" },
  });
  b.edge("members", "projects", {
    fromPort: "pid",
    toPort: "id",
    card: { from: "N", to: "1" },
  });
  b.edge("members", "users", {
    fromPort: "uid",
    toPort: "id",
    card: { from: "N", to: "1" },
  });
  b.edge("tasks", "projects", {
    fromPort: "project",
    toPort: "id",
    card: { from: "N", to: "1" },
  });
  b.edge("tasks", "users", {
    fromPort: "assignee",
    toPort: "id",
    card: { from: "0..N", to: "0..1" },
    route: "curved",
  });
  b.edge("comments", "tasks", {
    fromPort: "task",
    toPort: "id",
    card: { from: "N", to: "1" },
  });
  b.edge("comments", "users", {
    fromPort: "author",
    toPort: "id",
    card: { from: "N", to: "1" },
    route: "curved",
  });
  b.sticky(
    "note",
    "project_members is the many-to-many junction between users and projects",
    60,
    360,
    230,
    130,
    "blue",
    1.2,
  );
  return b.build();
}

// ---- 4. Wireframes combined with architecture objects ------------------------------------------
export function wireframes(): Scene {
  const b = new B();
  const s = (
    id: string,
    device: "mobile" | "tablet" | "desktop",
    title: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => b.add({ id, kind: "screen", device, title, x, y, w, h });
  const wire = (
    id: string,
    parent: string,
    widget:
      | "button"
      | "input"
      | "nav"
      | "card"
      | "image"
      | "lines"
      | "avatar"
      | "tabs",
    label: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => b.add({ id, kind: "wire", widget, label, x, y, w, h, parentId: parent });
  s("login", "mobile", "Login", 40, 60, 260, 520);
  wire("l-av", "login", "avatar", "", 90, 56, 80, 80);
  wire("l-h", "login", "lines", "", 50, 156, 160, 30);
  wire("l-u", "login", "input", "Email", 24, 214, 212, 44);
  wire("l-p", "login", "input", "Password", 24, 274, 212, 44);
  wire("l-b", "login", "button", "Sign in", 24, 344, 212, 48);
  s("dash", "mobile", "Dashboard", 420, 60, 260, 520);
  wire("d-img", "dash", "image", "", 20, 50, 220, 120);
  wire("d-c1", "dash", "card", "Orders today", 20, 190, 220, 120);
  wire("d-c2", "dash", "card", "Revenue", 20, 326, 220, 110);
  wire(
    "d-nav",
    "dash",
    "nav",
    "Home   Orders   Profile   More",
    10,
    460,
    240,
    44,
  );
  s("admin", "desktop", "Admin console", 820, 40, 520, 340);
  wire("a-tabs", "admin", "tabs", "Users   Orders   Reports", 20, 52, 300, 36);
  wire("a-img", "admin", "image", "", 20, 104, 230, 160);
  wire("a-lines", "admin", "lines", "", 276, 110, 220, 90);
  wire("a-btn", "admin", "button", "Export CSV", 276, 224, 150, 44);
  b.box("gw", "API Gateway", 560, 640, {
    w: 170,
    h: 68,
    role: "network",
    icon: "gateway",
  });
  b.box("orders", "Orders API", 820, 640, {
    w: 170,
    h: 68,
    role: "compute",
    icon: "server",
  });
  b.add({
    id: "ordersTbl",
    kind: "table",
    name: "orders",
    schema: "public",
    role: "data",
    columns: [
      col("id", "id", "uuid", { pk: true }),
      col("user", "user_id", "uuid", { fk: true }),
      col("total", "total_cents", "int"),
    ],
    x: 1100,
    y: 560,
    w: 250,
    h: 38 + 3 * 30 + 8,
  });
  b.edge("login", "dash", { label: "sign in", route: "elbow" });
  b.edge("dash", "gw", { label: "GET /orders" });
  b.edge("admin", "gw", { label: "reports", style: "dashed" });
  b.edge("gw", "orders");
  b.edge("orders", "ordersTbl", {
    toPort: "id",
    label: "reads",
    style: "dashed",
  });
  b.sticky(
    "note",
    "Empty state needs copy. Try a friendly illustration.",
    720,
    210,
    190,
    120,
    "pink",
    2,
  );
  b.text(
    "tn",
    "Navigation flow: Login → Dashboard → API → DB",
    40,
    -34,
    22,
    560,
  );
  return b.build();
}

// ---- 5. General drawing --------------------------------------------------------------------------
export function drawing(): Scene {
  const b = new B();
  b.text("t", "Brainstorm: onboarding flow", 80, 40, 30, 420);
  b.box("r1", "Rectangle", 80, 140, {
    w: 160,
    h: 70,
    role: "compute",
    shape: "rectangle",
  });
  b.box("e1", "Ellipse", 300, 130, {
    w: 170,
    h: 90,
    role: "actor",
    shape: "ellipse",
  });
  b.box("d1", "Decision?", 530, 120, {
    w: 170,
    h: 110,
    role: "cache",
    shape: "diamond",
  });
  b.box("c1", "Cylinder", 770, 120, {
    w: 150,
    h: 110,
    role: "data",
    shape: "cylinder",
  });
  b.edge("r1", "e1", { label: "arrow" });
  b.edge("e1", "d1");
  b.edge("d1", "c1", { label: "yes", style: "dashed" });
  b.sticky(
    "s1",
    "Sticky notes keep ideas near the drawing",
    80,
    300,
    220,
    140,
    "yellow",
    -2,
  );
  b.sticky(
    "s2",
    "Draw with the pen (P), erase with E",
    340,
    320,
    220,
    120,
    "green",
    1.5,
  );
  b.sticky("s3", "Mind map branch", 620, 310, 200, 110, "pink", -1);
  const wave: [number, number][] = [];
  for (let i = 0; i < 60; i++)
    wave.push([90 + i * 9, 520 + Math.sin(i / 4) * 26]);
  b.stroke("w", wave, "actor", 5);
  const circle: [number, number][] = [];
  for (let i = 0; i <= 50; i++)
    circle.push([
      750 + Math.cos((i / 50) * 6.5) * 52,
      540 + Math.sin((i / 50) * 6.5) * 40,
    ]);
  b.stroke("c", circle, "cache", 5);
  b.stroke(
    "u",
    [
      [330, 470],
      [420, 478],
      [520, 468],
    ],
    "data",
    4,
  );
  b.text("t2", "Select, drag, resize, group, lock", 80, 610, 22, 420);
  return b.build();
}

// ---- 6. Load generator ----------------------------------------------------------------------------
export function generate(nodeCount: number, strokes = 0): Scene {
  const b = new B();
  const cols = Math.ceil(Math.sqrt(nodeCount * 1.6));
  const roles: Role[] = [
    "actor",
    "network",
    "compute",
    "data",
    "cache",
    "messaging",
    "security",
    "external",
    "neutral",
  ];
  const labels = [
    "Gateway",
    "Orders",
    "Billing",
    "Search",
    "Auth",
    "Cache",
    "Queue",
    "Worker",
    "Reports",
    "Users",
  ];
  const icons = [
    "server",
    "api",
    "cdn",
    "lock",
    "cache",
    "queue",
    "worker",
    "database",
    "cloud",
    "bot",
  ];
  const ids: string[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const role = roles[i % roles.length]!;
    const shape: ShapeKind =
      role === "data" ? "cylinder" : role === "actor" ? "pill" : "rounded";
    const id = `n${i}`;
    b.box(id, `${labels[i % labels.length]} ${i}`, c * 260, r * 150, {
      w: 180,
      h: shape === "cylinder" ? 86 : 64,
      role,
      shape,
      icon: i % 3 === 0 ? icons[i % icons.length] : undefined,
    });
    ids.push(id);
  }
  for (let i = 0; i < nodeCount; i++) {
    if (i % cols !== cols - 1 && i + 1 < nodeCount)
      b.edge(ids[i]!, ids[i + 1]!, {
        label: i % 4 === 0 ? "sync" : undefined,
        style: i % 5 === 0 ? "dashed" : "solid",
      });
    if (i + cols < nodeCount && i % 2 === 0) b.edge(ids[i]!, ids[i + cols]!);
  }
  for (let i = 0; i < strokes; i++) {
    const pts: [number, number][] = [];
    const ox = (i * 53) % (cols * 260);
    const oy = ((i * 37) % (Math.ceil(nodeCount / cols) * 150)) + 80;
    for (let k = 0; k < 40; k++)
      pts.push([ox + k * 4, oy + Math.sin((k + i) / 3) * 14]);
    b.stroke(`s${i}`, pts, roles[i % roles.length]!, 4);
  }
  return b.build();
}

export const sceneList = [
  { id: "shortener", label: "URL shortener (compare)", make: urlShortener },
  { id: "complex", label: "Complex architecture", make: complexArchitecture },
  { id: "database", label: "Database design", make: database },
  { id: "wireframes", label: "Wireframes + architecture", make: wireframes },
  { id: "drawing", label: "General drawing", make: drawing },
  { id: "load50", label: "Load: 50 nodes", make: () => generate(50, 40) },
  { id: "load150", label: "Load: 150 nodes", make: () => generate(150, 120) },
  { id: "load300", label: "Load: 300 nodes", make: () => generate(300, 300) },
  { id: "load600", label: "Stress: 600 nodes", make: () => generate(600, 600) },
] as const;
