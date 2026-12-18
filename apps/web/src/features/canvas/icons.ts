import { brandIcons } from "./brands.generated";
import type { Role } from "./scene";

/**
 * Icon catalogue for the Canvas POC.
 * - "generic" icons are original monoline drawings on a 24 grid (stroke = currentColor).
 * - "brand" icons are single-path Simple Icons logos drawn in their brand colour.
 * Search is semantic: every icon carries tags so "mongo" finds Document DB and MongoDB.
 */
export interface IconDef {
  id: string;
  label: string;
  family: "generic" | "brand";
  tags: string[];
  /** Generic: inner SVG markup (stroke icons). */
  inner?: string;
  /** Brand: single filled path and brand colour. */
  path?: string;
  hex?: string;
  role: Role;
}

const g = (
  id: string,
  label: string,
  role: Role,
  tags: string[],
  inner: string,
): IconDef => ({ id, label, family: "generic", role, tags, inner });

const databaseGlyph =
  '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V6M4.5 12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8"/>';
const queueGlyph =
  '<rect x="2.8" y="8" width="4" height="8" rx="1"/><rect x="8.6" y="8" width="4" height="8" rx="1"/><rect x="14.4" y="8" width="4" height="8" rx="1"/><path d="M20 12h1.6"/>';
const cloudGlyph =
  '<path d="M7 18.5a4.2 4.2 0 0 1-.6-8.3 5.6 5.6 0 0 1 10.9 1.2 3.7 3.7 0 0 1-.7 7.1z"/>';

export const genericIcons: IconDef[] = [
  g(
    "stick-figure",
    "Stick figure",
    "actor",
    ["person", "human", "client", "customer", "actor"],
    '<circle cx="12" cy="5" r="2.2"/><path d="M12 7.5v7M6.5 10.5 12 9l5.5 1.5M12 14.5l-4 6M12 14.5l4 6"/>',
  ),
  g(
    "user",
    "User",
    "actor",
    ["account", "profile", "person", "member", "login"],
    '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/>',
  ),
  g(
    "mobile",
    "Mobile",
    "actor",
    ["phone", "smartphone", "ios", "android", "app", "device"],
    '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M10.5 18.5h3"/>',
  ),
  g(
    "browser",
    "Browser",
    "actor",
    ["web", "frontend", "client", "page", "website", "spa"],
    '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18M6.2 6.8h.1M8.6 6.8h.1"/>',
  ),
  g(
    "desktop",
    "Desktop",
    "actor",
    ["computer", "pc", "workstation", "monitor", "screen", "client"],
    '<rect x="3" y="4" width="18" height="12" rx="1.8"/><path d="M9 20h6M12 16v4"/>',
  ),
  g(
    "server",
    "Server",
    "compute",
    ["backend", "service", "host", "node", "machine", "api server"],
    '<rect x="3.5" y="4" width="17" height="6.5" rx="1.6"/><rect x="3.5" y="13.5" width="17" height="6.5" rx="1.6"/><path d="M7 7.2h.1M7 16.8h.1M11 7.2h5.5M11 16.8h5.5"/>',
  ),
  g(
    "database",
    "Database",
    "data",
    ["db", "sql", "rdbms", "postgres", "mysql", "storage", "relational"],
    databaseGlyph,
  ),
  g(
    "cache",
    "Cache",
    "cache",
    ["redis", "memcached", "in-memory", "fast", "hot", "elasticache"],
    '<rect x="4" y="4" width="16" height="16" rx="3.2"/><path d="M13 7.5 9 13h4.2l-1.2 3.8 4-5.6h-4.2z"/>',
  ),
  g(
    "queue",
    "Queue",
    "messaging",
    ["message queue", "sqs", "rabbitmq", "mq", "fifo", "buffer", "broker"],
    queueGlyph,
  ),
  g(
    "load-balancer",
    "Load Balancer",
    "network",
    ["lb", "balancer", "distribute", "traffic", "round robin", "alb", "nginx"],
    '<circle cx="12" cy="4.5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/><path d="M12 6.5V11M12 11 5 17M12 11v6M12 11l7 6"/>',
  ),
  g(
    "api",
    "API",
    "compute",
    ["endpoint", "rest", "http", "interface", "rpc", "graphql", "gateway api"],
    '<path d="M8.5 4.5C6 4.5 6.5 8 6.5 10c0 1.4-1 2-2.5 2 1.5 0 2.5.6 2.5 2 0 2-.5 5.5 2 5.5M15.5 4.5c2.5 0 2 3.5 2 5.5 0 1.4 1 2 2.5 2-1.5 0-2.5.6-2.5 2 0 2 .5 5.5-2 5.5"/><path d="M12 10.5v3"/>',
  ),
  g(
    "gateway",
    "Gateway",
    "network",
    [
      "api gateway",
      "ingress",
      "entry",
      "gate",
      "entrypoint",
      "front door",
      "edge",
    ],
    '<path d="M4 20.5V10a8 8 0 0 1 16 0v10.5M4 20.5h16M9 20.5V13a3 3 0 0 1 6 0v7.5"/>',
  ),
  g(
    "cdn",
    "CDN",
    "network",
    [
      "content delivery",
      "edge cache",
      "distribution",
      "static assets",
      "pop",
      "cloudfront",
    ],
    '<circle cx="12" cy="12" r="2.2"/><circle cx="4.5" cy="5" r="1.6"/><circle cx="19.5" cy="5" r="1.6"/><circle cx="4.5" cy="19" r="1.6"/><circle cx="19.5" cy="19" r="1.6"/><path d="m5.7 6.1 4.7 4.2M18.3 6.1l-4.7 4.2M5.7 17.9l4.7-4.2M18.3 17.9l-4.7-4.2"/>',
  ),
  g(
    "cloud",
    "Cloud",
    "external",
    ["cloud provider", "hosting", "aws", "gcp", "azure", "saas", "internet"],
    cloudGlyph,
  ),
  g(
    "lock",
    "Lock",
    "security",
    [
      "auth",
      "secure",
      "private",
      "password",
      "security",
      "padlock",
      "encryption",
    ],
    '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2.5"/>',
  ),
  g(
    "key",
    "Key",
    "security",
    ["secret", "token", "credential", "jwt", "oauth", "api key"],
    '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2.5 2.5M13.5 9.5 15.5 11.5"/>',
  ),
  g(
    "firewall",
    "Firewall",
    "security",
    ["waf", "wall", "bricks", "filter", "block", "perimeter"],
    '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 9.7h17M3.5 14.3h17M9 5v4.7M15 9.7v4.6M9 14.3V19"/>',
  ),
  g(
    "function",
    "Function",
    "compute",
    ["lambda", "serverless", "faas", "cloud function", "handler"],
    '<path d="M6 4.5h2.5L15 19.5h2.5M5 19.5l5-7"/><path d="M14 4.5l-1.8 4"/>',
  ),
  g(
    "worker",
    "Worker",
    "compute",
    ["job", "background", "consumer", "cron", "task runner", "processor"],
    '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M5.6 18.4l1.7-1.7M16.7 7.3l1.7-1.7"/>',
  ),
  g(
    "container",
    "Container",
    "compute",
    ["docker", "pod", "image", "oci", "ecs", "box"],
    '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9"/>',
  ),
  g(
    "cluster",
    "Cluster",
    "compute",
    ["kubernetes", "k8s", "orchestration", "pods", "nodes", "eks"],
    '<rect x="3" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13" width="7.5" height="7.5" rx="1.5"/>',
  ),
  g(
    "vm",
    "Virtual Machine",
    "compute",
    ["instance", "ec2", "compute engine", "hypervisor", "guest"],
    '<rect x="3" y="4" width="18" height="12" rx="1.8"/><rect x="7" y="7.5" width="10" height="5" rx="1"/><path d="M8 20h8M12 16v4"/>',
  ),
  g(
    "key-value",
    "Key-Value Store",
    "data",
    ["kv", "dynamodb", "map", "dictionary", "hash", "nosql"],
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M12 4.5v15M3.5 12H20.5M6.5 8h2.5M15 8h2.5M6.5 16h2.5M15 16h2.5"/>',
  ),
  g(
    "document-db",
    "Document DB",
    "data",
    ["nosql", "mongodb", "json", "documents", "firestore", "couchdb"],
    '<path d="M6 3.5h8l4 4v13H6z"/><path d="M13.5 3.5v4.5H18M10 11.5c-1.2 0-1.2.6-1.2 1.6s-.6 1.4-1.3 1.4c.7 0 1.3.4 1.3 1.4s0 1.6 1.2 1.6M14 11.5c1.2 0 1.2.6 1.2 1.6s.6 1.4 1.3 1.4c-.7 0-1.3.4-1.3 1.4s0 1.6-1.2 1.6"/>',
  ),
  g(
    "warehouse",
    "Data Warehouse",
    "data",
    ["olap", "analytics", "snowflake", "bigquery", "redshift"],
    '<path d="M3 10 12 4l9 6v10H3zM7 20v-6h10v6M7 17h10"/>',
  ),
  g(
    "bucket",
    "Bucket",
    "data",
    ["object storage", "s3", "blob", "gcs", "storage", "files"],
    '<path d="M4.5 6.5 6.5 20h11l2-13.5"/><ellipse cx="12" cy="6.5" rx="7.5" ry="2.6"/>',
  ),
  g(
    "search-index",
    "Search Index",
    "data",
    ["search", "index", "elasticsearch", "opensearch", "full text", "lucene"],
    '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5.5 5.5M8 9.5h5M8 12h3"/>',
  ),
  g(
    "table",
    "Table",
    "data",
    ["rows", "columns", "schema", "spreadsheet", "relation", "grid"],
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/>',
  ),
  g(
    "inbox",
    "Inbox",
    "messaging",
    ["mail", "email", "tray", "events", "topic"],
    '<path d="M3.5 13 6 5.5h12l2.5 7.5v5.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5zM3.5 13H8l1 2.5h6l1-2.5h4.5"/>',
  ),
  g(
    "notification",
    "Notification",
    "messaging",
    ["alert", "push", "email", "bell", "notify", "message"],
    '<path d="M6 4.5h12a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-6l-4.5 4v-4H6A1.5 1.5 0 0 1 4.5 15V6A1.5 1.5 0 0 1 6 4.5zM8.5 9h7M8.5 12h4.5"/>',
  ),
  g(
    "monitor",
    "Monitoring",
    "compute",
    [
      "health",
      "uptime",
      "heartbeat",
      "observability",
      "apm",
      "metrics",
      "logs",
    ],
    '<path d="M3 12.5h4l2-6 4 12 2.5-6H21"/>',
  ),
  g(
    "network",
    "Network",
    "network",
    ["vpc", "lan", "subnet", "topology", "private network", "connected"],
    '<circle cx="12" cy="5" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M12 7v4M12 11l-6 5.5M12 11l6 5.5M7 18h10"/>',
  ),
  g(
    "bot",
    "AI Agent",
    "compute",
    ["llm", "model", "assistant", "mcp", "agent", "ai", "robot"],
    '<rect x="4.5" y="8" width="15" height="11" rx="3"/><path d="M12 8V4.5M12 4.5h.1M9 13h.1M15 13h.1M9.5 16.2h5M2.8 13v2M21.2 13v2"/>',
  ),
  g(
    "globe",
    "Internet",
    "external",
    ["web", "world", "public", "dns", "domain", "www"],
    '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5S9.4 5.9 12 3.5z"/>',
  ),
];

// Persisted scenes keep these IDs when a technology's artwork changes.
const technologyIcons: IconDef[] = [
  g("mysql", "MySQL", "data", ["sql", "database", "relational"], databaseGlyph),
  g(
    "cloudflare",
    "Cloudflare",
    "network",
    ["cloud", "cdn", "edge", "proxy", "dns"],
    cloudGlyph,
  ),
  g(
    "apachekafka",
    "Apache Kafka",
    "messaging",
    ["kafka", "stream", "events", "queue", "broker"],
    queueGlyph,
  ),
];

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};

const brandRole: Record<string, Role> = {
  postgresql: "data",
  mongodb: "data",
  sqlite: "data",
  elasticsearch: "data",
  supabase: "data",
  redis: "cache",
  rabbitmq: "messaging",
  nginx: "network",
  stripe: "external",
  github: "external",
  amazonaws: "external",
  googlecloud: "external",
  vercel: "external",
  docker: "compute",
  kubernetes: "compute",
  terraform: "compute",
  prometheus: "compute",
  grafana: "compute",
};

const brandTags: Record<string, string[]> = {
  mongodb: ["mongo", "nosql", "document"],
  postgresql: ["postgres", "sql", "relational", "database"],
  redis: ["cache", "in-memory", "key value"],
  rabbitmq: ["amqp", "queue", "broker"],
  nodedotjs: ["node", "javascript", "backend", "runtime"],
  react: ["frontend", "ui", "javascript"],
  nginx: ["proxy", "load balancer", "web server"],
  kubernetes: ["k8s", "cluster", "orchestration"],
  docker: ["container", "image"],
  elasticsearch: ["search", "elastic", "index"],
  openai: ["llm", "gpt"],
  express: ["node", "http", "server"],
};

export const brandDefs: IconDef[] = brandIcons.map((b) => ({
  id: b.id,
  label: b.label,
  family: "brand" as const,
  role: brandRole[b.id] ?? "compute",
  tags: ["logo", "brand", b.label.toLowerCase(), ...(brandTags[b.id] ?? [])],
  path: b.path,
  hex: b.hex,
}));

export const allIcons: IconDef[] = [
  ...genericIcons,
  ...technologyIcons,
  ...brandDefs,
];
export const iconById: Record<string, IconDef> = Object.fromEntries(
  allIcons.map((i) => [i.id, i]),
);

/** Brand colours too close to the canvas background are replaced with the ink colour. */
export function brandFill(icon: IconDef, dark: boolean) {
  const hex = icon.hex ?? "#888";
  const l = lum(hex);
  if (dark && l < 0.22) return "var(--c-ink)";
  if (!dark && l > 0.85) return "var(--c-ink)";
  return hex;
}

/** Semantic search: id/label prefix beats tag match beats substring. */
export function searchIcons(query: string, limit = 24): IconDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return allIcons.slice(0, limit);
  const scored: [number, IconDef][] = [];
  for (const icon of allIcons) {
    const id = icon.id.toLowerCase();
    const label = icon.label.toLowerCase();
    let s = 0;
    if (id === q || label === q) s = 100;
    else if (id.startsWith(q) || label.startsWith(q)) s = 80;
    else if (label.split(/\s+/).some((w) => w.startsWith(q))) s = 70;
    else if (icon.tags.some((t) => t === q)) s = 60;
    else if (icon.tags.some((t) => t.startsWith(q))) s = 50;
    else if (id.includes(q) || label.includes(q)) s = 40;
    else if (icon.tags.some((t) => t.includes(q))) s = 30;
    if (s > 0) scored.push([s + (icon.family === "brand" ? 1 : 0), icon]);
  }
  return scored
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map((x) => x[1]);
}

/** Role inference from icon and label, like JojoPen's automatic colouring. */
export function inferRole(label: string, iconId?: string): Role {
  const icon = iconId ? iconById[iconId] : undefined;
  if (icon) return icon.role;
  const l = label.toLowerCase();
  const rules: [RegExp, Role][] = [
    [/user|client|customer|person|actor|browser|mobile|app\b/, "actor"],
    [/cdn|gateway|load.?balanc|proxy|dns|ingress|edge|router/, "network"],
    [/auth|login|oauth|jwt|secur|firewall|vault/, "security"],
    [/redis|cache|memcach/, "cache"],
    [/queue|kafka|topic|event|bus|rabbit|stream|notif/, "messaging"],
    [
      /db|database|postgres|mysql|mongo|storage|bucket|s3|warehouse|table/,
      "data",
    ],
    [/stripe|github|third|external|provider|saas/, "external"],
    [/service|api|server|worker|function|lambda|job/, "compute"],
  ];
  for (const [re, role] of rules) if (re.test(l)) return role;
  return "neutral";
}
