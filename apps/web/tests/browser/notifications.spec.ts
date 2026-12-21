import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
const fixture = JSON.parse(
  readFileSync("/tmp/probu-plan25-review.json", "utf8"),
) as {
  cookies: Record<string, string>;
  origin: string;
  alice: string;
  bob: string;
  password: string;
  projects: { id: string; conversationId: string }[];
};
if (fixture.origin !== "http://localhost:43125")
  throw new Error("Local Plan 25 review only");
async function signIn(context: BrowserContext, email: string) {
  const cookie = fixture.cookies[email]!;
  const separator = cookie.indexOf("=");
  await context.addCookies([
    {
      name: cookie.slice(0, separator),
      value: cookie.slice(separator + 1),
      url: fixture.origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}
test("global cross-project alerts, unread persistence, settings and worker lifecycle", async ({
  page,
  context,
  browser,
}, info) => {
  await signIn(context, fixture.bob);
  const author = await browser.newContext();
  await signIn(author, fixture.alice);
  const project = fixture.projects[1]!;
  const route = `/api/projects/${project.id}/chat/conversations/${project.conversationId}`;
  const settings = "/api/notifications/settings";
  const current = await context.request.get(fixture.origin + settings);
  const preferences = (await current.json()).preferences;
  await context.request.put(fixture.origin + settings, {
    headers: { Origin: fixture.origin },
    data: { ...preferences, inApp: true, audience: "all" },
  });
  await page.goto(`/projects/${fixture.projects[0]!.id}`);
  await expect(page.locator(".workspace-shell")).toBeVisible();
  await page.bringToFront();
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
  // Wait for the actual account subscription, not an arbitrary sleep.
  await expect
    .poll(async () =>
      (
        await context.request.get(fixture.origin + "/api/notifications/summary")
      ).ok(),
    )
    .toBe(true);
  const text = "Plan 25 cross-project " + randomUUID();
  // Socket connect can trail the first render, so send only after the transport is established.
  await expect
    .poll(() =>
      page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .some((entry) => entry.name.includes("/api/realtime/")),
      ),
    )
    .toBe(true);
  const sent = await author.request.post(fixture.origin + route + "/messages", {
    headers: { Origin: fixture.origin },
    data: { body: text, submissionId: randomUUID() },
  });
  expect(sent.ok()).toBe(true);
  const { id } = await sent.json();
  const toast = page.locator(".notification-toast").filter({ hasText: text });
  await expect(toast).toBeVisible();
  const edge = info.project.name === "desktop" ? "bottom" : "top";
  await expect(page.locator(".notification-stack")).toHaveCSS(edge, "16px");
  await expect.poll(() => page.title()).toMatch(/^\(\d+\) /);
  if (info.project.name === "desktop")
    await expect(
      page.locator(".workspace-project-trigger [data-other]"),
    ).toBeVisible();
  const before = await (
    await context.request.get(fixture.origin + "/api/notifications/summary")
  ).json();
  await page.screenshot({
    path: `../../docs/design/verification/plan25/${info.project.name}-notification-toast.png`,
  });
  if (info.project.name === "desktop") {
    await page
      .locator(".notification-toast")
      .filter({ hasText: text })
      .getByRole("button", { name: "Dismiss notification" })
      .click();
  } else {
    const bounds = await page
      .locator(".notification-toast")
      .filter({ hasText: text })
      .boundingBox();
    if (!bounds) throw new Error("Missing toast");
    const touch = await page.context().newCDPSession(page);
    const x = Math.round(bounds.x + bounds.width / 2),
      y = Math.round(bounds.y + 20);
    const direction = info.project.name === "mobile" ? 1 : -1;
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + direction * 30, y }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + direction * 100, y }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page).toHaveURL(
      `/projects/${fixture.projects[0]!.id}/overview`,
    );
  }
  await expect(
    page.locator(".notification-toast").filter({ hasText: text }),
  ).toBeHidden();
  expect(
    await (
      await context.request.get(fixture.origin + "/api/notifications/summary")
    ).json(),
  ).toEqual(before);
  await page.reload();
  await expect.poll(() => page.title()).toMatch(/^\(\d+\) /);
  await page.goto("/account/settings");
  await expect(
    page.getByRole("heading", { name: "Notifications", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Native previews for shared channels"),
  ).not.toBeChecked();
  const otherDevice = await browser.newContext();
  await signIn(otherDevice, fixture.bob);
  const otherSettings = await otherDevice.newPage();
  await otherSettings.goto(fixture.origin + "/account/settings");
  await expect(otherSettings.getByLabel("In-app sounds")).not.toBeChecked();
  await page.bringToFront();
  await page.getByLabel("In-app sounds").check();
  await expect(otherSettings.getByLabel("In-app sounds")).toBeChecked();
  await page.getByLabel("In-app sounds").uncheck();
  await expect(otherSettings.getByLabel("In-app sounds")).not.toBeChecked();
  await otherDevice.close();
  await page.screenshot({
    path: `../../docs/design/verification/plan25/${info.project.name}-notification-settings.png`,
    fullPage: true,
  });
  // A real browser registration verifies worker MIME, scope and absence of Cache Storage.
  const worker = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.register(
      "/notifications-worker.js",
      { updateViaCache: "none" },
    );
    await navigator.serviceWorker.ready;
    return { scope: registration.scope, caches: await caches.keys() };
  });
  expect(worker.scope).toBe(fixture.origin + "/");
  expect(worker.caches).toEqual([]);
  const manifest = await context.request.get(
    fixture.origin + "/manifest.webmanifest",
  );
  expect(manifest.headers()["content-type"]).toContain(
    "application/manifest+json",
  );
  expect((await manifest.json()).display).toBe("standalone");
  const sw = await context.request.get(
    fixture.origin + "/notifications-worker.js",
  );
  expect(sw.headers()["cache-control"]).toContain("no-store");
  await page.goto(
    `/projects/${project.id}/chat/${project.conversationId}/messages/${id}`,
  );
  await expect(
    page.locator(".chat-history").getByText(text, { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: `../../docs/design/verification/plan25/${info.project.name}-notification-target.png`,
  });
  await author.close();
});

test("logout clears account badges and notification metadata", async ({
  page,
  context,
}, info) => {
  test.skip(info.project.name !== "desktop");
  const signed = await context.request.post(
    fixture.origin + "/api/auth/sign-in/email",
    {
      headers: { Origin: fixture.origin },
      data: { email: fixture.bob, password: fixture.password },
    },
  );
  expect(signed.ok()).toBe(true);
  await page.goto("/account/settings");
  await expect(
    page.getByRole("heading", { name: "Notifications", exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("probu-notification-presentations", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("claims");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result,
          tx = db.transaction("claims", "readwrite");
        tx.objectStore("claims").put(Date.now() + 60000, crypto.randomUUID());
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      };
    });
  });
  const out = await context.request.post(
    fixture.origin + "/api/auth/sign-out",
    { headers: { Origin: fixture.origin }, data: {} },
  );
  expect(out.ok()).toBe(true);
  await page.reload();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect.poll(() => page.title()).not.toMatch(/^\(\d+\) /);
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          new Promise<number>((resolve) => {
            const request = indexedDB.open(
              "probu-notification-presentations",
              1,
            );
            request.onsuccess = () => {
              const db = request.result,
                tx = db.transaction("claims", "readonly");
              const count = tx.objectStore("claims").count();
              tx.oncomplete = () => {
                db.close();
                resolve(count.result);
              };
            };
          }),
      ),
    )
    .toBe(0);
  expect(
    (
      await context.request.get(fixture.origin + "/api/notifications/summary")
    ).status(),
  ).toBe(401);
});

test("reading the linked message clears its badge without leaving Chat", async ({
  page,
  context,
  browser,
}, info) => {
  test.skip(
    info.project.name === "dark",
    "Read behavior runs at desktop and mobile widths.",
  );
  await signIn(context, fixture.bob);
  const author = await browser.newContext();
  await signIn(author, fixture.alice);
  const project = fixture.projects[0]!;
  const chat = `/projects/${project.id}/chat/${project.conversationId}`;
  const room = `/api/projects/${project.id}/chat/conversations/${project.conversationId}`;
  async function send(body: string) {
    const response = await author.request.post(
      fixture.origin + room + "/messages",
      {
        headers: { Origin: fixture.origin },
        data: { body, submissionId: randomUUID() },
      },
    );
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }
  const summaryCount = async () => {
    const response = await context.request.get(
      fixture.origin + "/api/notifications/summary",
    );
    expect(response.status()).toBe(200);
    const summary = await response.json();
    return summary.projects.find(
      ({ projectId }: { projectId: string }) => projectId === project.id,
    )?.unread;
  };
  const readCommit = () =>
    page.waitForResponse(
      (response) =>
        response.url().endsWith(room + "/surface-read") && response.ok(),
    );

  const initialRead = readCommit();
  await page.goto(chat);
  await page.bringToFront();
  await expect(page.locator(".chat-history")).toBeVisible();
  await initialRead;
  expect(await summaryCount()).toBe(0);
  const live = "Read while staying in the room " + randomUUID();
  const liveRead = readCommit();
  await send(live);
  await expect(page.locator(".chat-history").getByText(live)).toBeVisible();
  await liveRead;
  expect(await summaryCount()).toBe(0);
  await expect(
    page.locator(
      'a[aria-current="page"] strong[aria-label$="unread messages"]',
    ),
  ).toHaveCount(0);

  await page.goto(`/projects/${project.id}/overview`);
  const linked = "Read from a notification target " + randomUUID();
  const target = await send(linked);
  const newer = "Still unread after opening the older target " + randomUUID();
  await send(newer);
  expect(await summaryCount()).toBe(2);
  const targetRead = readCommit();
  await page.goto(chat + "/messages/" + target + "?reply=1");
  await expect(page.locator(".chat-history").getByText(linked)).toBeVisible();
  await expect(page.locator(".chat-compose-quote")).toContainText(linked);
  await expect(page.locator("textarea")).toBeFocused();
  await targetRead;
  expect(await summaryCount()).toBe(1);

  const latestRead = readCommit();
  await page.goto(chat);
  await expect(page.locator(".chat-history").getByText(newer)).toBeVisible();
  await latestRead;
  expect(await summaryCount()).toBe(0);
  await expect(
    page.locator(
      'a[aria-current="page"] strong[aria-label$="unread messages"]',
    ),
  ).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("chat-read.png") });
  await author.close();
});
