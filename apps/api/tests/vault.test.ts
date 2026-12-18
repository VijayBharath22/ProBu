import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";
import { randomBytes, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createHumanAuth } from "../src/auth/service.js";
import { createDatabase } from "../src/db/client.js";
import {
  projectMemberships,
  session,
  user,
  vaultActivity,
  vaultVersions,
} from "../src/db/schema/index.js";
import { projectRealtime } from "../src/realtime/projects.js";
import { vaultService } from "../src/vault/service.js";
import { readVaultKey, vaultCrypto } from "../src/vault/crypto.js";
import { dotenvAssignment, parseVaultDotenv } from "../src/vault/dotenv.js";

it("authenticates every envelope and rejects corrupt ciphertext, wrong keys and moved versions", () => {
  const first = vaultCrypto(randomBytes(32)),
    second = vaultCrypto(randomBytes(32));
  const context = {
    projectId: randomUUID(),
    environmentId: randomUUID(),
    secretId: randomUUID(),
    number: 1,
  };
  const a = first.encrypt(context, "fictional", first.nonce());
  const b = first.encrypt(context, "fictional", first.nonce());
  expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
  expect(first.decrypt(context, a) === "fictional").toBe(true);
  expect(() => first.decrypt({ ...context, number: 2 }, a)).toThrow(
    "VAULT_UNAVAILABLE",
  );
  expect(() => first.decrypt(context, { ...a, tag: Buffer.alloc(16) })).toThrow(
    "VAULT_UNAVAILABLE",
  );
  const tampered = Buffer.from(a.ciphertext);
  tampered[0] = tampered[0]! ^ 1;
  expect(() => first.decrypt(context, { ...a, ciphertext: tampered })).toThrow(
    "VAULT_UNAVAILABLE",
  );
  expect(() => second.decrypt(context, a)).toThrow("VAULT_UNAVAILABLE");
});

it("requires a private, correctly sized key file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "probu-vault-key-test-"));
  const file = join(dir, "key");
  try {
    await writeFile(file, randomBytes(31), { mode: 0o600 });
    expect(await readVaultKey(file)).toBeUndefined();
    await writeFile(file, randomBytes(32));
    await chmod(file, 0o644);
    expect(await readVaultKey(file)).toBeUndefined();
    await chmod(file, 0o600);
    expect(Boolean(await readVaultKey(file))).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("frames duplicate, quoted and multiline dotenv assignments without shell evaluation", () => {
  const text =
    "KEY=first\nKEY='literal # hash' # comment\nOTHER=\"line one\nline two\"\nEMPTY=\nEXPRESSION=$(never_execute)\n__proto__=literal";
  const parsed = parseVaultDotenv(text);
  expect(parsed.map(({ line, name }) => [line, name])).toEqual([
    [1, "KEY"],
    [2, "KEY"],
    [3, "OTHER"],
    [5, "EMPTY"],
    [6, "EXPRESSION"],
    [7, "__proto__"],
  ]);
  for (const { name, value } of parsed)
    expect(
      parseVaultDotenv(dotenvAssignment(name, value))[0]?.value === value,
    ).toBe(true);
  expect(() => parseVaultDotenv("A='oops")).toThrow("INVALID_VAULT_IMPORT");
});

const url = process.env.PROBU_VAULT_TEST_DATABASE_URL;
const keyFile = process.env.PROBU_VAULT_TEST_KEY_FILE;
const origin = "http://localhost:5173";
const password = "fictional-vault-test-password";
describe.skipIf(!url)("Vault against disposable PostgreSQL", () => {
  let db: ReturnType<typeof createDatabase>;
  let auth: ReturnType<typeof createHumanAuth>;
  let key: Awaited<ReturnType<typeof readVaultKey>>;
  const api = () =>
    request(
      createApp({
        database: db,
        auth,
        vaultKey: key,
        capabilities: { email: true, google: false, github: false },
      }),
    );
  beforeAll(async () => {
    const target = new URL(url!);
    if (
      target.hostname !== "127.0.0.1" ||
      !["/probu_plan18_test", "/probu_plan18_restore"].includes(target.pathname)
    )
      throw new Error("Vault tests require a disposable loopback database.");
    db = createDatabase(target, {});
    auth = createHumanAuth(db.db, {
      origin,
      secret: "disposable-plan18-auth-session-secret",
      mail: async () => {},
    });
    key = await readVaultKey(keyFile);
    if (!key)
      throw new Error("The disposable Vault key must be provisioned securely.");
  });
  afterAll(async () => db?.close());
  async function human() {
    const email = randomUUID() + "@example.test";
    const client = api();
    await client
      .post("/api/auth/sign-up/email")
      .set("Origin", origin)
      .send({ email, password, name: "Synthetic member" })
      .expect(200);
    const [identity] = await db.db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.email, email))
      .returning({ id: user.id });
    const response = await client
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password })
      .expect(200);
    const cookie = String(response.headers["set-cookie"]?.[0]).split(";")[0]!;
    return { id: identity!.id, cookie };
  }
  it("isolates projects and passes encrypted writes, conflicts, history, import, recent authentication, deletion and revocation", async () => {
    const member = await human(),
      outsider = await human();
    const client = api();
    const project = await client
      .post("/api/projects")
      .set("Origin", origin)
      .set("Cookie", member.cookie)
      .send({
        name: "Disposable Vault",
        description: "",
        icon: "folder",
        color: "purple",
        creationKey: randomUUID(),
      })
      .expect(201);
    const path = `/api/projects/${project.body.id}/vault`;
    const get = (path: string, cookie = member.cookie) =>
      client.get(path).set("Cookie", cookie);
    const post = (path: string, body: object) =>
      client
        .post(path)
        .set("Cookie", member.cookie)
        .set("Origin", origin)
        .send(body);
    const mutate = (body: object) =>
      post(path + "/changes", { operationId: randomUUID(), ...body });
    const snapshot = async () => (await get(path).expect(200)).body;
    await client.get(path).expect(401);
    await get(path, outsider.cookie).expect(404);
    await client
      .post(path + "/reveal")
      .set("Cookie", member.cookie)
      .set("Origin", "https://elsewhere.example")
      .send({})
      .expect(403);
    const initial = await snapshot();
    expect(
      initial.environments.map((row: { name: string }) => row.name),
    ).toEqual(["Development"]);
    const environmentId = initial.environments[0].id;
    await mutate({
      kind: "deleteEnvironment",
      environmentId,
      revision: 1,
      confirmation: "Development",
    }).expect(409);
    const synthetic = randomBytes(24).toString("hex");
    const operationId = randomUUID();
    const create = {
      kind: "createVariable",
      operationId,
      environmentId,
      name: "TEST_TOKEN",
      value: synthetic,
    };
    await post(path + "/changes", create).expect(204);
    await post(path + "/changes", create).expect(204);
    await post(path + "/changes", { ...create, value: "different" }).expect(
      409,
    );
    const metadata = await get(path).expect(200);
    expect(metadata.text.includes(synthetic)).toBe(false);
    const variable = metadata.body.variables[0],
      secretId = variable.id;
    const update = {
      kind: "updateVariable",
      environmentId,
      secretId,
      revision: 1,
      name: "TEST_TOKEN",
      value: "synthetic-next",
    };
    const updates = await Promise.all([mutate(update), mutate(update)]);
    expect(updates.map((r) => r.status).sort()).toEqual([204, 409]);
    const history = await get(
      path + `/environments/${environmentId}/secrets/${secretId}/versions`,
    ).expect(200);
    expect(history.body.map((row: { number: number }) => row.number)).toEqual([
      2, 1,
    ]);
    const revealed = await post(path + "/reveal", {
      environmentId,
      secretId,
      version: 1,
    }).expect(200);
    expect(revealed.body.value === synthetic).toBe(true);
    expect(revealed.headers.etag).toBeUndefined();
    expect(revealed.headers["cache-control"]).toBe("private, no-store");
    const [row] = await db.db
      .select()
      .from(vaultVersions)
      .where(eq(vaultVersions.secretId, secretId));
    expect(row!.ciphertext.includes(Buffer.from(synthetic))).toBe(false);
    const collision = request(
      createApp({
        database: db,
        auth,
        vaultKey: { ...key!, nonce: () => Buffer.from(row!.nonce) },
      }),
    );
    await collision
      .post(path + "/changes")
      .set("Origin", origin)
      .set("Cookie", member.cookie)
      .send({
        kind: "createVariable",
        operationId: randomUUID(),
        environmentId,
        name: "REJECTED_COLLISION",
        value: "fixture-collision",
      })
      .expect(503);
    expect(
      (await snapshot()).variables.some(
        (item: { name: string }) => item.name === "REJECTED_COLLISION",
      ),
    ).toBe(false);
    await db.db
      .update(vaultVersions)
      .set({ supersededAt: sql`clock_timestamp() - interval '31 days'` })
      .where(
        sql`${vaultVersions.secretId} = ${secretId} and ${vaultVersions.number} = 1`,
      );
    await post(path + "/reveal", {
      environmentId,
      secretId,
      version: 1,
    }).expect(404);
    await vaultService(db.db, key).cleanup();
    expect(
      (
        await db.db
          .select({ number: vaultVersions.number })
          .from(vaultVersions)
          .where(eq(vaultVersions.secretId, secretId))
      ).map((version) => version.number),
    ).toEqual([2]);

    const missingKey = request(createApp({ database: db, auth }));
    await missingKey.get(path).set("Cookie", member.cookie).expect(503);
    const wrongKey = request(
      createApp({ database: db, auth, vaultKey: vaultCrypto(randomBytes(32)) }),
    );
    await wrongKey.get(path).set("Cookie", member.cookie).expect(503);
    const fileText =
      "TEST_TOKEN=synthetic-conflict\nNEW_TOKEN=synthetic-import";
    const preview = await post(path + "/import/preview", {
      environmentId,
      text: fileText,
    }).expect(200);
    expect(preview.text.includes("synthetic-import")).toBe(false);
    expect(
      preview.body.rows.map((row: { conflict: boolean }) => row.conflict),
    ).toEqual([true, false]);
    await mutate({
      kind: "applyImport",
      environmentId,
      text: fileText + "x",
      token: preview.body.token,
      lines: [2],
    }).expect(409);
    await mutate({
      kind: "applyImport",
      environmentId,
      text: fileText,
      token: preview.body.token,
      lines: [2],
    }).expect(204);
    const example = await post(path + "/export", {
      environmentId,
      examples: true,
    }).expect(200);
    expect(String(example.body)).toBe("NEW_TOKEN=\nTEST_TOKEN=\n");
    await db.db
      .update(session)
      .set({
        createdAt: sql`(clock_timestamp() at time zone 'UTC') - interval '16 minutes'`,
      })
      .where(eq(session.userId, member.id));
    await post(path + "/export", { environmentId, examples: false }).expect(
      403,
    );
    await post(path + "/export", {
      environmentId,
      examples: false,
      password: "incorrect-synthetic",
    }).expect(403);
    const exported = await post(path + "/export", {
      environmentId,
      examples: false,
      password,
    }).expect(200);
    expect(String(exported.body).includes("NEW_TOKEN=synthetic-import")).toBe(
      true,
    );
    expect(exported.headers.etag).toBeUndefined();
    await mutate({ kind: "createEnvironment", name: "Fixture staging" }).expect(
      204,
    );
    const staged = (await snapshot()).environments.find(
      (row: { name: string }) => row.name === "Fixture staging",
    );
    await mutate({
      kind: "renameEnvironment",
      environmentId: staged.id,
      revision: staged.revision,
      name: "Fixture renamed",
    }).expect(204);
    await mutate({
      kind: "createVariable",
      environmentId: staged.id,
      name: "CASCADE_TEST",
      value: "synthetic-cascade",
    }).expect(204);
    const stagedUpdated = (await snapshot()).environments.find(
      (row: { id: string }) => row.id === staged.id,
    );
    await mutate({
      kind: "deleteEnvironment",
      environmentId: staged.id,
      revision: stagedUpdated.revision,
      confirmation: "Fixture staging",
    }).expect(409);
    await mutate({
      kind: "deleteEnvironment",
      environmentId: staged.id,
      revision: stagedUpdated.revision,
      confirmation: "Fixture renamed",
    }).expect(204);
    expect(
      (
        await db.db
          .select({ number: vaultVersions.number })
          .from(vaultVersions)
          .where(eq(vaultVersions.environmentId, staged.id))
      ).length,
    ).toBe(0);

    const audit = await db.db
      .select()
      .from(vaultActivity)
      .where(eq(vaultActivity.projectId, project.body.id));
    expect(JSON.stringify(audit).includes(synthetic)).toBe(false);
    await mutate({
      kind: "deleteVariable",
      environmentId,
      secretId,
      revision: 2,
      confirmed: true,
    }).expect(204);
    await post(path + "/reveal", {
      environmentId,
      secretId,
      version: 1,
    }).expect(404);
    await db.db.delete(session).where(eq(session.userId, member.id));
    await get(path).expect(401);
  }, 20_000);
  it("notifies opted-in members without a payload, and evicts a departed viewer", async () => {
    const owner = await human(),
      teammate = await human(),
      outsider = await human();
    const created = await api()
      .post("/api/projects")
      .set("Origin", origin)
      .set("Cookie", owner.cookie)
      .send({
        name: "Synthetic realtime Vault",
        description: "",
        icon: "folder",
        color: "purple",
        creationKey: randomUUID(),
      })
      .expect(201);
    const projectId = created.body.id as string;
    const path = `/api/projects/${projectId}/vault`;
    await db.db
      .insert(projectMemberships)
      .values({ projectId, userId: teammate.id });
    const realtime = projectRealtime(db.db, auth);
    const app = createApp({ database: db, auth, vaultKey: key, realtime });
    const server = createServer(app);
    realtime.attach(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Test server unavailable");
    const port = address.port;
    const sockets: WebSocket[] = [];
    function connect(cookie: string) {
      const socket = new WebSocket(
        `ws://127.0.0.1:${port}/api/realtime/?EIO=4&transport=websocket`,
        { headers: { cookie, origin } },
      );
      sockets.push(socket);
      const frames: string[] = [];
      socket.on("message", (packet) => {
        const frame = packet.toString();
        frames.push(frame);
        if (frame.startsWith("0")) socket.send("40");
        if (frame === "2") socket.send("3");
        if (frame.startsWith("40"))
          socket.send("421" + JSON.stringify(["subscribe", { projectId }]));
      });
      return { frames, socket };
    }
    try {
      const watching = connect(teammate.cookie),
        idle = connect(owner.cookie),
        denied = connect(outsider.cookie);
      await expect
        .poll(() =>
          watching.frames.some((frame) => frame === '431[{"ok":true}]'),
        )
        .toBe(true);
      await expect
        .poll(() => idle.frames.some((frame) => frame === '431[{"ok":true}]'))
        .toBe(true);
      await expect
        .poll(() =>
          denied.frames.some((frame) => frame === '431[{"ok":false}]'),
        )
        .toBe(true);
      watching.socket.send('42["vault:watch",true]');
      denied.socket.send('42["vault:watch",true]');
      await delay(25);
      const rest = request(app);
      const change = (name: string) =>
        rest
          .post(path + "/changes")
          .set("Origin", origin)
          .set("Cookie", owner.cookie)
          .send({ kind: "createEnvironment", operationId: randomUUID(), name });
      await change("Fixture scope").expect(204);
      await expect
        .poll(() => watching.frames.includes('42["vault:changed"]'))
        .toBe(true);
      expect(idle.frames.some((frame) => frame.includes("vault:changed"))).toBe(
        false,
      );
      expect(
        denied.frames.some((frame) => frame.includes("vault:changed")),
      ).toBe(false);
      await rest
        .delete(`/api/projects/${projectId}/members/me`)
        .set("Cookie", teammate.cookie)
        .set("Origin", origin)
        .expect(204);
      await expect
        .poll(() => watching.frames.includes('42["project:access-lost"]'))
        .toBe(true);
      await change("Second fixture scope").expect(204);
      await rest.get(path).set("Cookie", teammate.cookie).expect(404);
      const service = vaultService(db.db, key);
      const [current] = await db.db
        .select({ id: session.id })
        .from(session)
        .where(eq(session.userId, owner.id));
      await expect(
        service.snapshot({
          projectId,
          actor: {
            kind: "agent",
            id: owner.id,
            sessionId: current!.id,
          } as never,
        }),
      ).rejects.toThrow("NOT_FOUND");
    } finally {
      for (const socket of sockets) socket.terminate();
      await realtime.close();
    }
  });
  it.each(["google", "github"] as const)(
    "reauthenticates a linked %s identity and preserves the session on failure",
    async (provider) => {
      const socialAuth = createHumanAuth(db.db, {
        origin,
        secret: "plan18-disposable-oauth-test-secret",
        google: { clientId: "fixture-client", clientSecret: "fixture-secret" },
        github: { clientId: "fixture-client", clientSecret: "fixture-secret" },
      });
      const profiles = new Map<
        string,
        { email: string; id: number; sub: string }
      >();
      for (const p of await (
        await socialAuth.$context
      ).socialProviders) {
        p.validateAuthorizationCode = async ({ code }) => ({
          accessToken: code,
        });
        p.getUserInfo = async ({ accessToken }) => {
          const info = profiles.get(accessToken ?? "");
          return info
            ? {
                user: {
                  email: info.email,
                  name: "Synthetic OAuth user",
                  emailVerified: true,
                },
                data: { id: info.id, sub: info.sub },
              }
            : null;
        };
      }
      const app = request(
        createApp({
          database: db,
          auth: socialAuth,
          vaultKey: key,
          capabilities: { email: false, google: true, github: true },
        }),
      );
      const code = () => {
        const code = randomUUID();
        profiles.set(code, {
          email: code + "@example.test",
          id: randomBytes(6).readUIntBE(0, 6),
          sub: code,
        });
        return code;
      };
      const cookies = (response: { headers: Record<string, unknown> }) =>
        ((response.headers["set-cookie"] as string[] | undefined) ?? []).map(
          (cookie) => cookie.split(";")[0]!,
        );
      const token = (response: { headers: Record<string, unknown> }) =>
        cookies(response).find((cookie) =>
          cookie.startsWith("better-auth.session_token="),
        );
      async function begin(member?: string) {
        const response = await app
          .post("/api/auth/sign-in/social")
          .set("Origin", origin)
          .set("Cookie", member ?? "")
          .send({
            provider,
            callbackURL: member ? "/vault-reauthenticated" : "/onboarding",
            errorCallbackURL: member
              ? "/vault-reauthenticated?result=failed"
              : "/sign-in?error=oauth",
            disableRedirect: true,
          })
          .expect(200);
        const state = new URL(response.body.url).searchParams.get("state");
        return (params: object) =>
          app
            .get("/api/auth/callback/" + provider)
            .set(
              "Cookie",
              [...cookies(response), member].filter(Boolean).join("; "),
            )
            .query({ state, ...params });
      }
      const identity = code(),
        other = code();
      const initial = await (await begin())({ code: identity }).expect(302);
      await (await begin())({ code: other }).expect(302);
      const initialToken = token(initial)!;
      const initialSession = await socialAuth.api.getSession({
        headers: new Headers({ cookie: initialToken }),
      });
      expect(Boolean(initialSession)).toBe(true);
      const failed = await (
        await begin(initialToken)
      )({ code: other }).expect(302);
      expect(token(failed)).toBeUndefined();
      const cancelled = await (
        await begin(initialToken)
      )({ error: "access_denied" }).expect(302);
      expect(token(cancelled)).toBeUndefined();
      const success = await (
        await begin(initialToken)
      )({ code: identity }).expect(302);
      expect(success.headers.location?.endsWith("/vault-reauthenticated")).toBe(
        true,
      );
      const next = await socialAuth.api.getSession({
        headers: new Headers({ cookie: token(success)! }),
      });
      expect(
        next?.user.id === initialSession?.user.id &&
          next?.session.id !== initialSession?.session.id,
      ).toBe(true);
    },
  );
});
