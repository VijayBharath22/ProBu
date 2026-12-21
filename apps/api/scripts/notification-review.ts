/** Local Plan 25 review only. Never reads .env or accepts a non-loopback database. */
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { createServer as createSecureServer } from "node:https";
import { networkInterfaces } from "node:os";
import { createServer } from "node:http";
import { eq } from "drizzle-orm";
import request from "supertest";
import webPush from "web-push";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { createDatabase } from "../src/db/client.js";
import { user } from "../src/db/schema/index.js";
import { pushDelivery } from "../src/notifications/push.js";
import { webPushTransport } from "../src/notifications/transport.js";
import { projectRealtime } from "../src/realtime/projects.js";
import { remoteWebDirectory } from "../src/remote-web.js";

const url = new URL(process.env.PROBU_NOTIFICATION_TEST_DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/probu_plan25_test")
  throw new Error("Use the disposable loopback probu_plan25_test database.");
const reviewUrl = new URL(
  process.env.PROBU_NOTIFICATION_REVIEW_ORIGIN ?? "http://localhost:43125",
);
const localAddresses = new Set([
  "localhost",
  "127.0.0.1",
  ...Object.values(networkInterfaces()).flatMap(
    (rows) => rows?.map((row) => row.address) ?? [],
  ),
]);
if (
  !localAddresses.has(reviewUrl.hostname) ||
  !["http:", "https:"].includes(reviewUrl.protocol) ||
  !["43125", "5173"].includes(reviewUrl.port) ||
  reviewUrl.pathname !== "/" ||
  reviewUrl.search ||
  reviewUrl.hash ||
  reviewUrl.username ||
  reviewUrl.password
)
  throw new Error(
    "Review origin must use a local interface and port 43125 or 5173.",
  );
if (
  reviewUrl.protocol !== "https:" &&
  !["localhost", "127.0.0.1"].includes(reviewUrl.hostname)
)
  throw new Error("Phone notification review requires trusted local HTTPS.");
const origin = reviewUrl.origin;
const database = createDatabase(url, {});
const auth = createHumanAuth(database.db, {
  origin,
  secret: randomBytes(32).toString("base64url"),
  mail: async () => {},
});
// Ephemeral local VAPID keys. Restarting requires re-enabling browser subscriptions.
const keys = webPush.generateVAPIDKeys();
const config = {
  keyId: randomUUID(),
  publicKey: keys.publicKey,
  vapid: { ...keys, subject: "mailto:local-review@example.test" },
};
const push = pushDelivery(database.db, config, webPushTransport(config));
const realtime = projectRealtime(database.db, auth);
const app = createApp({
  database,
  auth,
  push,
  realtime,
  capabilities: { email: true, google: false, github: false },
  remoteWebDirectory: remoteWebDirectory(),
});
const api = request(app);
const password = "Plan25-local-review-only";
async function human(name: string) {
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`;
  await api
    .post("/api/auth/sign-up/email")
    .set("Origin", origin)
    .send({ name, email, password })
    .expect(200);
  await database.db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.email, email));
  const signed = await api
    .post("/api/auth/sign-in/email")
    .set("Origin", origin)
    .send({ email, password })
    .expect(200);
  const cookie = (
    signed.headers["set-cookie"] as unknown as string[]
  )[0]!.split(";")[0]!;
  return { email, cookie };
}
const alice = await human("Alice");
const bob = await human("Bob");
const projects: { id: string; conversationId: string }[] = [];
for (const name of ["Plan 25 Notebook", "Plan 25 Other Project"]) {
  const a = { Origin: origin, Cookie: alice.cookie };
  const created = await api
    .post("/api/projects")
    .set(a)
    .send({
      name,
      color: "teal",
      icon: "folder",
      description: "Fictional local review",
      creationKey: randomUUID(),
    })
    .expect(201);
  const path = "/api/projects/" + created.body.id;
  const invitation = await api
    .post(path + "/invitations")
    .set(a)
    .expect(201);
  await api
    .post("/api/project-invitations/accept")
    .set({ Origin: origin, Cookie: bob.cookie })
    .send({ code: invitation.body.code })
    .expect(200);
  const rooms = await api
    .get(path + "/chat/conversations")
    .set(a)
    .expect(200);
  projects.push({ id: created.body.id, conversationId: rooms.body.defaultId });
  await api
    .post(path + "/chat/conversations/" + rooms.body.defaultId + "/messages")
    .set(a)
    .send({
      body: "Welcome to the fictional Plan 25 local review.",
      submissionId: randomUUID(),
    })
    .expect(201);
}
const server =
  reviewUrl.protocol === "https:"
    ? createSecureServer(
        {
          key: await readFile(
            process.env.PROBU_NOTIFICATION_REVIEW_TLS_KEY ?? "",
          ),
          cert: await readFile(
            process.env.PROBU_NOTIFICATION_REVIEW_TLS_CERT ?? "",
          ),
        },
        app,
      )
    : createServer(app);
realtime.attach(server);
await new Promise<void>((resolve) =>
  server.listen(
    Number(reviewUrl.port),
    ["localhost", "127.0.0.1"].includes(reviewUrl.hostname)
      ? "127.0.0.1"
      : reviewUrl.hostname,
    resolve,
  ),
);
push.wake();
console.log(
  JSON.stringify(
    { origin, alice: alice.email, bob: bob.email, password, projects },
    null,
    2,
  ),
);
await writeFile(
  "/tmp/probu-plan25-review.json",
  JSON.stringify({
    origin,
    alice: alice.email,
    bob: bob.email,
    password,
    projects,
    cookies: { [alice.email]: alice.cookie, [bob.email]: bob.cookie },
  }),
  { mode: 0o600 },
);
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await push.close();
  await realtime.close();
  await database.close();
  await unlink("/tmp/probu-plan25-review.json").catch(() => {});
}
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());
