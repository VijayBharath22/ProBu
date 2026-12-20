import { randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { Client as LegacyClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as LegacyTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agentService } from "../src/agents/service.js";
import { chatService } from "../src/chat/service.js";
import { createHumanAuth } from "../src/auth/service.js";
import { collaborationServer } from "../src/collab/server.js";
import { documentService } from "../src/documents/service.js";
import { agentCredentials, canvases } from "../src/db/schema/index.js";
import { eq, sql } from "drizzle-orm";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/db/client.js";
import { projectMemberships, user } from "../src/db/schema/index.js";
import { lockProject, projectService } from "../src/projects/service.js";

const configured = process.env.PROBU_AGENT_TEST_DATABASE_URL;

describe.skipIf(!configured)("stateless MCP over HTTP", () => {
  let database: ReturnType<typeof createDatabase>;
  let registrar: { kind: "human"; id: string };
  let projectId: string;
  let token: string;
  let agentId: string;
  const origin = "https://probu.example.test";

  beforeAll(async () => {
    const url = new URL(configured!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/probu_plan19_test")
      throw new Error("Use the disposable local probu_plan19_test database.");
    database = createDatabase(url, { max: 32 });
    const id = randomUUID();
    registrar = { kind: "human", id };
    await database.db
      .insert(user)
      .values({ id, name: "Fixture", email: id + "@example.test" });
    projectId = (
      await projectService(database.db).create(registrar, {
        name: "Synthetic MCP",
        description: "",
        icon: "folder",
        color: "teal",
        creationKey: randomUUID(),
      })
    ).id;
    const registered = await agentService(database.db).register(
      registrar,
      projectId,
      {
        name: "Test client",
        client: "codex",
        preset: "contributor",
        expiresInDays: 30,
      },
    );
    agentId = registered.id;
    token = registered.credential.token;
  });
  afterAll(async () => database?.close());

  it("dispatches both eras with real SDKs and can read a task created by the other era", async () => {
    const auth = createHumanAuth(database.db, {
      origin,
      secret: "disposable-mcp-document-test-auth",
    });
    const collaboration = collaborationServer(database.db, auth);
    const server = createApp({ database, auth, collaboration }).listen(
      0,
      "127.0.0.1",
    );
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("No test listener");
    const endpoint = new URL(`http://127.0.0.1:${address.port}/api/mcp`);
    const requestInit = { headers: { Authorization: `Bearer ${token}` } };
    const options = { requestInit };
    const modern = new Client(
      { name: "probu-test", version: "1.0.0" },
      {
        versionNegotiation: { mode: { pin: "2026-07-28" } },
      },
    );
    const legacy = new LegacyClient({ name: "codex-cli", version: "0.178.0" });
    try {
      await modern.connect(
        new StreamableHTTPClientTransport(endpoint, options),
      );
      await expect
        .poll(
          async () =>
            (await agentService(database.db).list(registrar, projectId)).find(
              ({ id }) => id === agentId,
            )?.credentials[0]?.lastUsedAt,
        )
        .toBeTruthy();
      await legacy.connect(new LegacyTransport(endpoint, options));
      await expect
        .poll(
          async () =>
            (await agentService(database.db).list(registrar, projectId)).find(
              ({ id }) => id === agentId,
            )?.credentials[0]?.lastClientName,
        )
        .toBe("Codex 0.178.0");
      const modernTools = (await modern.listTools()).tools.map(
        ({ name }) => name,
      );
      expect((await legacy.listTools()).tools.map(({ name }) => name)).toEqual(
        modernTools,
      );
      expect(modernTools).toContain("create_task");
      const context = await modern.callTool({
        name: "get_project_context",
        arguments: {},
      });
      expect(context).toMatchObject({
        content: [{ type: "text", text: expect.stringContaining(projectId) }],
      });
      const argumentsForCreate = {
        title: "Created through MCP",
        operationId: randomUUID(),
      };
      const created = await modern.callTool({
        name: "create_task",
        arguments: argumentsForCreate,
      });
      const retry = await legacy.callTool({
        name: "create_task",
        arguments: argumentsForCreate,
      });
      expect(retry).toMatchObject({ content: created.content });
      const [body] = "content" in created ? created.content : [];
      if (body?.type !== "text") throw new Error("Expected text receipt");
      const { id: taskId } = JSON.parse(body.text);
      const detail = await legacy.callTool({
        name: "get_task",
        arguments: { taskId },
      });
      expect(detail).toMatchObject({
        content: [
          {
            type: "text",
            text: expect.stringContaining("Created through MCP"),
          },
        ],
      });
      const channels = chatService(database.db);
      const shared = await channels.create(registrar, projectId, {
        name: "mcp-shared",
        kind: "shared",
      });
      const restricted = await channels.create(registrar, projectId, {
        name: "synthetic-human-only",
        kind: "human",
      });
      const teammate = { kind: "human" as const, id: randomUUID() };
      await database.db.insert(user).values({
        id: teammate.id,
        name: "Synthetic teammate",
        email: teammate.id + "@example.test",
      });
      await database.db
        .insert(projectMemberships)
        .values({ projectId, userId: teammate.id });
      const dm = await channels.direct(registrar, projectId, teammate.id);
      const privateMessage = await channels.send(registrar, projectId, dm.id, {
        body: "synthetic-private-quote",
        submissionId: randomUUID(),
      });
      const humanMessage = await channels.send(
        registrar,
        projectId,
        shared.id,
        {
          body: "Human-authored fixture",
          submissionId: randomUUID(),
        },
      );
      const chat = await modern.callTool({
        name: "list_channels",
        arguments: {},
      });
      expect(JSON.stringify(chat)).toContain(shared.id);
      expect(JSON.stringify(chat)).not.toContain(restricted.id);
      expect(JSON.stringify(chat)).not.toContain(dm.id);
      const channelId = shared.id;
      const restrictedList = await legacy.callTool({
        name: "list_messages",
        arguments: { channelId: restricted.id },
      });
      const absentList = await legacy.callTool({
        name: "list_messages",
        arguments: { channelId: randomUUID() },
      });
      expect(restrictedList).toEqual(absentList);
      expect(
        await legacy.callTool({
          name: "list_messages",
          arguments: { channelId: dm.id },
        }),
      ).toEqual(absentList);
      const invalidQuote = await legacy.callTool({
        name: "send_message",
        arguments: {
          channelId,
          body: "Won't be stored",
          operationId: randomUUID(),
          quoteId: privateMessage.id,
        },
      });
      expect(JSON.stringify(invalidQuote)).toContain("NOT_FOUND");
      const deniedEdit = await legacy.callTool({
        name: "edit_own_message",
        arguments: {
          messageId: humanMessage.id,
          body: "Cannot overwrite",
          version: 1,
        },
      });
      expect(JSON.stringify(deniedEdit)).toContain("NOT_FOUND");
      const chatInput = {
        channelId,
        body: "Synthetic shared message",
        operationId: randomUUID(),
      };
      const sent = await legacy.callTool({
        name: "send_message",
        arguments: chatInput,
      });
      expect(
        (await modern.callTool({ name: "send_message", arguments: chatInput }))
          .content,
      ).toEqual(sent.content);
      const chatHistory = await modern.callTool({
        name: "list_messages",
        arguments: { channelId },
      });
      expect(JSON.stringify(chatHistory)).toContain("Synthetic shared message");
      expect(JSON.stringify(chatHistory)).not.toContain("attachmentIds");
      async function call(name: string, args: Record<string, unknown>) {
        const reply = await modern.callTool({ name, arguments: args });
        expect(reply).not.toHaveProperty("isError", true);
        const content = reply.content as { type: string; text: string }[];
        expect(content[0]?.type).toBe("text");
        return JSON.parse(content[0]!.text);
      }
      expect(
        (await call("search_project", { query: "synthetic-private-quote" }))
          .items,
      ).toEqual([]);
      const [sentMessage] = sent.content as { text: string }[];
      const sentId = JSON.parse(sentMessage!.text).id;
      expect(
        (
          await call("edit_own_message", {
            messageId: sentId,
            version: 1,
            body: "Synthetic shared message edited",
          })
        ).id,
      ).toBe(sentId);
      const document = await call("create_document", {
        operationId: randomUUID(),
        title: "Shared architecture notes",
        markdown: "# Starting block\n\nOriginal content",
      });
      const documentBody = await call("search_project", {
        query: "Original content",
        types: ["documents"],
      });
      expect(
        documentBody.items.map((item: { id: string }) => item.id),
      ).toContain(document.id);
      const blocks = await call("read_document", { documentId: document.id });
      const target = blocks.blocks[1];
      expect(target.markdown).toBe("Original content");
      const edit = {
        documentId: document.id,
        operationId: randomUUID(),
        ops: [
          {
            op: "replace_blocks",
            targets: [{ ref: target.ref, hash: target.hash }],
            markdown: "Updated content",
          },
        ],
      };
      const edited = await call("edit_document", edit);
      expect(await call("edit_document", edit)).toEqual(edited);
      expect(
        await call("search_project", {
          query: "Original content",
          types: ["documents"],
        }),
      ).toEqual({ items: [] });
      expect(
        (await call("read_document", { documentId: document.id })).blocks[1]
          .markdown,
      ).toBe("Updated content");
      const replayConflict = await modern.callTool({
        name: "edit_document",
        arguments: {
          ...edit,
          ops: [{ op: "append", markdown: "Changed payload" }],
        },
      });
      expect(JSON.stringify(replayConflict)).toContain(
        "DOCUMENT_OPERATION_CONFLICT",
      );
      const invalidMarkdown = await modern.callTool({
        name: "edit_document",
        arguments: {
          ...edit,
          operationId: randomUUID(),
          ops: [
            { op: "append", markdown: "![image](https://example.test/a.png)" },
          ],
        },
      });
      expect(invalidMarkdown.isError).toBe(true);
      expect(
        (await call("read_document", { documentId: document.id })).revision,
      ).toBe(edited.revision);

      const canvasInput = {
        operationId: randomUUID(),
        title: "Shared architecture graph",
        graph: {
          nodes: [
            {
              id: "table_a",
              name: "Users",
              kind: "table",
              columns: [{ id: "id", name: "id", type: "uuid" }],
            },
            {
              id: "table_b",
              name: "Tasks",
              kind: "table",
              columns: [{ id: "owner", name: "owner", type: "uuid" }],
              x: 420,
              y: 42,
            },
          ],
          edges: [
            {
              from: "table_b",
              to: "table_a",
              fromColumn: "owner",
              toColumn: "id",
              card: { from: "N", to: "1" },
            },
          ],
        },
      };
      const canvas = await call("create_canvas", canvasInput);
      expect(await call("create_canvas", canvasInput)).toEqual(canvas);
      const graph = await call("get_canvas", {
        canvasId: canvas.id,
        detail: "positions",
      });
      const manual = graph.items.find(
        (item: { id: string }) => item.id === "table_b",
      );
      expect(manual).toMatchObject({ x: 420, y: 42 });
      const change = {
        canvasId: canvas.id,
        baseRevision: graph.revision,
        operationId: randomUUID(),
        ops: [
          {
            op: "add_node",
            node: { id: "service", kind: "box", label: "Worker" },
          },
        ],
      };
      const changed = await call("edit_canvas", change);
      expect(await call("edit_canvas", change)).toEqual(changed);
      const next = await call("get_canvas", {
        canvasId: canvas.id,
        detail: "positions",
      });
      expect(
        next.items.find((item: { id: string }) => item.id === "table_b"),
      ).toEqual(manual);
      const invalidPort = await modern.callTool({
        name: "edit_canvas",
        arguments: {
          ...change,
          baseRevision: next.revision,
          operationId: randomUUID(),
          ops: [
            {
              op: "add_edge",
              edge: { from: "table_b", to: "table_a", fromColumn: "missing" },
            },
          ],
        },
      });
      expect(invalidPort.isError).toBe(true);
      const staleCanvas = await modern.callTool({
        name: "edit_canvas",
        arguments: { ...change, operationId: randomUUID() },
      });
      expect(JSON.stringify(staleCanvas)).toContain("REVISION_CONFLICT");
      await database.db
        .update(canvases)
        .set({ visibility: "human_only" })
        .where(eq(canvases.id, canvas.id));
      const hiddenCanvas = await modern.callTool({
        name: "get_canvas",
        arguments: { canvasId: canvas.id },
      });
      expect(JSON.stringify(hiddenCanvas)).toContain("NOT_FOUND");

      const privateDocument = await documentService(database.db).create(
        { actor: registrar, projectId },
        {
          title: "Shared architecture private fixture",
          folderId: null,
          operationId: randomUUID(),
          visibility: "human_only",
        },
      );
      const search = await call("search_project", {
        query: "architecture",
        types: ["documents"],
      });
      expect(search.items.map((item: { id: string }) => item.id)).toContain(
        document.id,
      );
      expect(JSON.stringify(search)).not.toContain(privateDocument.id);
      const fullSearch = await call("search_project", {
        query: "architecture",
      });
      expect(JSON.stringify(fullSearch)).not.toContain(canvas.id);
      const sharedSearch = await call("search_project", {
        query: "Synthetic shared",
        types: ["messages"],
      });
      expect(sharedSearch.items).toHaveLength(1);
      await agentService(database.db).change(registrar, projectId, agentId, {
        action: "preset",
        preset: "reader",
      });
      expect(
        (await modern.listTools()).tools.map(({ name }) => name),
      ).not.toContain("create_task");
      expect(
        (await legacy.listTools()).tools.map(({ name }) => name),
      ).not.toContain("create_task");
    } finally {
      await Promise.allSettled([modern.close(), legacy.close()]);
      await collaboration.close();
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it("caps concurrent calls per credential while earlier calls wait on PostgreSQL", async () => {
    const { credential } = await agentService(database.db).register(
      registrar,
      projectId,
      {
        name: "Concurrent client " + randomUUID(),
        client: "codex",
        preset: "contributor",
        expiresInDays: 30,
      },
    );
    const app = request(createApp({ database }));
    let calls: Promise<request.Response>[] = [];
    await database.db.transaction(async (tx) => {
      await lockProject(tx, projectId);
      calls = Array.from({ length: 5 }, (_, id) =>
        app
          .post("/api/mcp")
          .set({
            Authorization: `Bearer ${credential.token}`,
            Accept: "application/json, text/event-stream",
            "MCP-Protocol-Version": "2025-11-25",
          })
          .send({
            jsonrpc: "2.0",
            id,
            method: "tools/call",
            params: {
              name: "create_task",
              arguments: {
                title: "Concurrent MCP " + id,
                operationId: randomUUID(),
              },
            },
          })
          .then((response) => response),
      );
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const first = await Promise.race([
          ...calls,
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new Error(
                    "No request was rejected while writes were blocked",
                  ),
                ),
              2000,
            );
          }),
        ]);
        expect(first.status).toBe(429);
      } finally {
        clearTimeout(timer);
      }
    });
    expect(
      (await Promise.all(calls)).map(({ status }) => status).sort(),
    ).toEqual([200, 200, 200, 200, 429]);
  });

  it("caps total in-flight calls across credentials", async () => {
    const tokens: string[] = [];
    for (let index = 0; index < 5; index++) {
      const { credential } = await agentService(database.db).register(
        registrar,
        projectId,
        {
          name: "Global rate fixture " + randomUUID(),
          client: "codex",
          preset: "contributor",
          expiresInDays: 30,
        },
      );
      tokens.push(credential.token);
    }
    const app = request(createApp({ database }));
    let calls: Promise<request.Response>[] = [];
    await database.db.transaction(async (tx) => {
      await lockProject(tx, projectId);
      let refused = 0;
      let releaseWait!: () => void;
      const limitReached = new Promise<void>((resolve) => {
        releaseWait = resolve;
      });
      calls = tokens.flatMap((token) =>
        Array.from({ length: 4 }, (_, id) =>
          app
            .post("/api/mcp")
            .set({
              Authorization: `Bearer ${token}`,
              Accept: "application/json, text/event-stream",
              "MCP-Protocol-Version": "2025-11-25",
            })
            .send({
              jsonrpc: "2.0",
              id,
              method: "tools/call",
              params: {
                name: "create_task",
                arguments: {
                  title: "Global cap fixture",
                  operationId: randomUUID(),
                },
              },
            })
            .then((response) => {
              if (response.status === 429 && ++refused === 4) releaseWait();
              return response;
            }),
        ),
      );
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          limitReached,
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new Error(
                    "Global concurrency limit did not reject four calls",
                  ),
                ),
              2500,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    });
    const responses = await Promise.all(calls);
    expect(responses.filter(({ status }) => status === 200)).toHaveLength(16);
    expect(responses.filter(({ status }) => status === 429)).toHaveLength(4);
  });

  it("rejects expired credentials and limits failed admission attempts", async () => {
    const { credential } = await agentService(database.db).register(
      registrar,
      projectId,
      {
        name: "Expired client " + randomUUID(),
        client: "codex",
        preset: "reader",
        expiresInDays: 30,
      },
    );
    await database.db
      .update(agentCredentials)
      .set({ expiresAt: sql`clock_timestamp() - interval '1 second'` })
      .where(eq(agentCredentials.publicId, credential.publicId));
    const app = request(createApp({ database }));
    await app
      .post("/api/mcp")
      .set("Authorization", `Bearer ${credential.token}`)
      .send({})
      .expect(401);
    for (let count = 1; count < 30; count++)
      await app.post("/api/mcp").send({}).expect(401);
    await app.post("/api/mcp").send({}).expect(429);
  });

  it("enforces the request quota independently for each credential", async () => {
    const register = (name: string) =>
      agentService(database.db).register(registrar, projectId, {
        name,
        client: "codex",
        preset: "reader",
        expiresInDays: 30,
      });
    const [first, second] = await Promise.all([
      register("Quota fixture one"),
      register("Quota fixture two"),
    ]);
    const app = request(createApp({ database }));
    const discover = (secret: string) =>
      app
        .post("/api/mcp")
        .set({
          Authorization: `Bearer ${secret}`,
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-11-25",
        })
        .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    for (let count = 0; count < 120; count++)
      await discover(first.credential.token).expect(200);
    await discover(first.credential.token).expect(429);
    await discover(second.credential.token).expect(200);
  });

  it("enforces a common boundary and rejects revoked credentials", async () => {
    const app = request(createApp({ database }));
    const authorization = { Authorization: `Bearer ${token}` };
    await app
      .post("/api/mcp")
      .send({})
      .expect(401)
      .expect("WWW-Authenticate", "Bearer");
    await app
      .post("/api/mcp?%74oken=placeholder")
      .set(authorization)
      .send({})
      .expect(400);
    await app
      .post("/api/mcp")
      .set({ ...authorization, Cookie: "human=fixture" })
      .send({})
      .expect(400);
    await app
      .post("/api/mcp")
      .set({ ...authorization, Host: "probu.untrusted.test" })
      .send({})
      .expect(403);
    await app
      .post("/api/mcp")
      .set({ ...authorization, Origin: origin })
      .send({})
      .expect(403);
    await app
      .get("/api/mcp")
      .set(authorization)
      .expect(405)
      .expect("Allow", "POST");
    await app.delete("/api/mcp").set(authorization).expect(405);
    await app
      .post("/api/mcp")
      .set(authorization)
      .type("json")
      .send("{")
      .expect(400);
    await app
      .post("/api/mcp")
      .set(authorization)
      .send({ value: "x".repeat(512 * 1024) })
      .expect(413);
    await app
      .post("/api/mcp")
      .set(authorization)
      .send([{ jsonrpc: "2.0", id: 1, method: "tools/list" }])
      .expect(400);
    await app.get("/api/projects").set(authorization).expect(401);
    await agentService(database.db).change(registrar, projectId, agentId, {
      action: "disable",
    });
    await app.post("/api/mcp").set(authorization).send({}).expect(401);
    await agentService(database.db).change(registrar, projectId, agentId, {
      action: "enable",
    });
    await app.get("/api/mcp").set(authorization).expect(405);
    await agentService(database.db).change(registrar, projectId, agentId, {
      action: "revoke-credentials",
    });
    await app.post("/api/mcp").set(authorization).send({}).expect(401);
  });
});
