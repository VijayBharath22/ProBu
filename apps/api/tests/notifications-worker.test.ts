import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

async function worker({
  delayed = false,
  visibleCount = 1,
  gatewayUnavailable = false,
  rich = false,
} = {}) {
  const handlers = new Map<string, (event: Record<string, unknown>) => void>();
  let stored: unknown;
  const shown: {
    title: string;
    options: { body: string; tag: string; data: unknown; actions?: unknown };
  }[] = [];
  const fetched: string[] = [];
  const opened: string[] = [];
  let allowed = true,
    closed = 0;
  const script = await readFile(
    new URL("../../web/public/notifications-worker.js", import.meta.url),
    "utf8",
  );
  const database = {
    close() {},
    transaction() {
      const tx = {
        oncomplete: undefined as undefined | (() => void),
        objectStore: () => ({
          put(value: unknown) {
            stored = value;
            queueMicrotask(() => tx.oncomplete?.());
            return {};
          },
          get() {
            const request = { result: stored };
            queueMicrotask(() => tx.oncomplete?.());
            return request;
          },
        }),
      };
      return tx;
    },
  };
  runInNewContext(script, {
    URL,
    AbortSignal,
    setTimeout: (resolve: () => void) => queueMicrotask(resolve),
    indexedDB: {
      open: () => {
        const request = {
          result: database,
          onsuccess: undefined as undefined | (() => void),
        };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
    },
    fetch: async (url: string) => {
      fetched.push(url);
      if (gatewayUnavailable && fetched.length === 1)
        return { ok: false, status: 503 };
      return {
        ok: allowed,
        json: async () => ({
          title: rich ? "Alice" : "New ProBu message",
          preview: rich ? "Example preview" : null,
          delayed,
          ...(rich ? { group: "a".repeat(64), sentAt: fetched.length } : {}),
        }),
      };
    },
    self: {
      location: { origin: "https://local.example.test" },
      addEventListener: (
        name: string,
        handler: (event: Record<string, unknown>) => void,
      ) => handlers.set(name, handler),
      registration: {
        getNotifications: async () =>
          Array.from({ length: visibleCount }, () => ({
            close: () => {
              closed++;
            },
          })),
        showNotification: async (
          title: string,
          options: (typeof shown)[number]["options"],
        ) => {
          shown.push({ title, options });
        },
      },
      clients: {
        matchAll: async () => [],
        openWindow: async (url: string) => {
          opened.push(url);
        },
      },
    },
  });
  async function event(name: string, input: Record<string, unknown>) {
    let work: Promise<unknown> | undefined;
    handlers.get(name)?.({
      ...input,
      waitUntil: (promise: Promise<unknown>) => {
        work = promise;
      },
    });
    await work;
  }
  const installationId = randomUUID();
  const configure = () =>
    event("message", {
      data: { v: 1, apiOrigin: "https://local.example.test", installationId },
      source: { url: "https://local.example.test/projects" },
    });
  return {
    handlers,
    shown,
    fetched,
    opened,
    event,
    configure,
    deny: () => {
      allowed = false;
    },
    stored: () => stored,
    closed: () => closed,
  };
}
describe("event-only notification worker privacy and lifecycle", () => {
  it("has no request interception or application cache and ignores malformed configuration", async () => {
    const w = await worker();
    expect(w.handlers.has("fetch")).toBe(false);
    await w.event("message", { data: { v: 1 }, source: null });
    await w.event("message", {
      data: {
        v: 1,
        apiOrigin: "https://attacker.test",
        installationId: randomUUID(),
      },
      source: { url: "https://local.example.test/" },
    });
    expect(w.stored()).toBeUndefined();
    await w.event("push", {
      data: { json: () => ({ v: 1, deliveryId: randomUUID() }) },
    });
    expect(w.fetched).toHaveLength(0);
  });
  it("uses only an opaque delivery reference and checks current authorization before display", async () => {
    const w = await worker();
    await w.configure();
    const deliveryId = randomUUID();
    await w.event("push", { data: { json: () => ({ v: 1, deliveryId }) } });
    expect(w.fetched).toEqual([
      `https://local.example.test/api/notifications/deliveries/${deliveryId}/display`,
    ]);
    expect(w.shown[0]).toMatchObject({
      title: "New ProBu message",
      options: { data: { deliveryId } },
    });
    expect(JSON.stringify(w.stored())).not.toContain(deliveryId);
    w.deny();
    await w.event("push", {
      data: { json: () => ({ v: 1, deliveryId: randomUUID() }) },
    });
    expect(w.shown).toHaveLength(1);
    await w.event("notificationclick", {
      notification: { data: { deliveryId }, close() {} },
    });
    expect(w.opened).toEqual([
      `https://local.example.test/notifications/open/${deliveryId}`,
    ]);
  });
  it("clears worker configuration and existing OS notifications on logout", async () => {
    const w = await worker();
    await w.configure();
    await w.event("message", {
      data: { v: 1, clear: true },
      source: { url: "https://local.example.test/" },
    });
    expect(w.closed()).toBe(1);
    await w.event("push", {
      data: { json: () => ({ v: 1, deliveryId: randomUUID() }) },
    });
    expect(w.fetched).toHaveLength(0);
    expect(w.shown).toHaveLength(0);
  });
  it("retries a gateway error once without showing a fallback alert", async () => {
    const w = await worker({ gatewayUnavailable: true });
    await w.configure();
    await w.event("push", {
      data: { json: () => ({ v: 1, deliveryId: randomUUID() }) },
    });
    expect(w.fetched).toHaveLength(2);
    expect(w.fetched[0]).toBe(w.fetched[1]);
    expect(w.shown).toHaveLength(1);
  });
  it("replaces a rich conversation alert and routes inline or button replies", async () => {
    const w = await worker({ rich: true, visibleCount: 4, delayed: true });
    await w.configure();
    const ids = [randomUUID(), randomUUID()];
    for (const deliveryId of ids)
      await w.event("push", { data: { json: () => ({ v: 1, deliveryId }) } });
    expect(
      w.shown.map(({ title, options }) => [title, options.tag, options.body]),
    ).toEqual(
      ids.map(() => [
        "Alice",
        `probu-chat-${"a".repeat(64)}`,
        "Example preview",
      ]),
    );
    expect(w.shown[1]?.options.actions).toMatchObject([
      { action: "reply", type: "text" },
    ]);
    const notification = { data: { deliveryId: ids[1] }, close() {} };
    await w.event("notificationclick", {
      notification,
      action: "reply",
      reply: "A typed reply",
    });
    expect(w.fetched.at(-1)).toContain(`/deliveries/${ids[1]}/reply`);
    expect(w.opened).toHaveLength(0);
    await w.event("notificationclick", { notification, action: "reply" });
    expect(w.opened[0]).toContain(`/notifications/open/${ids[1]}?reply=1`);
  });
  it.each([{ delayed: true }, { visibleCount: 3 }])(
    "coalesces authorized catch-up alerts or a burst under one generic OS tag",
    async (sample) => {
      const w = await worker(sample);
      await w.configure();
      const ids = [randomUUID(), randomUUID()];
      for (const deliveryId of ids)
        await w.event("push", { data: { json: () => ({ v: 1, deliveryId }) } });
      expect(w.shown).toEqual(
        ids.map((deliveryId) => ({
          title: "New ProBu messages",
          options: expect.objectContaining({
            tag: "probu-chat-catch-up",
            body: "Open ProBu to catch up on Chat.",
            data: { deliveryId },
          }),
        })),
      );
    },
  );
});
