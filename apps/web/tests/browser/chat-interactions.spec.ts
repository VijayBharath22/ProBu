import { expect, test, type Page } from "@playwright/test";

const previewChat = "/dev/workspace/projects/hackstellar/chat";
const messageHistory = (page: Page) =>
  page.getByRole("region", { name: "Message history" });
const message = (page: Page) =>
  messageHistory(page).locator("article[data-gestures]").last();
const composer = (page: Page) => page.locator(".chat-compose textarea");
const picker = (page: Page) =>
  page.getByRole("menu", { name: /^(React to message|More message actions)$/ });

async function targetPoint(page: Page) {
  const row = message(page);
  await row.scrollIntoViewIfNeeded();
  const bounds = await row.boundingBox();
  if (!bounds) throw new Error("Missing message row");
  return { x: Math.round(bounds.x + 26), y: Math.round(bounds.y + 18) };
}

test.beforeEach(async ({ page }) => {
  await page.goto(previewChat);
  await expect(message(page)).toBeVisible();
});

test("desktop double click quotes while the hover picker keeps its original controls", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mouse");
  const row = message(page);
  await row.hover();
  await row.getByRole("button", { name: "React to message" }).click();
  await expect(
    picker(page).getByRole("menuitem", { name: "Thumbs up" }),
  ).toBeVisible();
  if (process.env.PROBU_CHAT_EVIDENCE_DIR)
    await page.screenshot({
      path: process.env.PROBU_CHAT_EVIDENCE_DIR + "/desktop-picker.png",
    });
  await page.keyboard.press("Escape");
  await expect(picker(page)).toBeHidden();
  const pt = await targetPoint(page);
  await page.mouse.dblclick(pt.x, pt.y);
  await expect(
    page.getByRole("button", { name: "Cancel reply" }),
  ).toBeVisible();
  await expect(composer(page)).toBeFocused();
  if (process.env.PROBU_CHAT_EVIDENCE_DIR)
    await page.screenshot({
      path: process.env.PROBU_CHAT_EVIDENCE_DIR + "/desktop-quote.png",
    });
});

test("mobile tap, double tap, recents and outside dismissal", async ({
  page,
}, info) => {
  test.skip(!info.project.use.hasTouch);
  const pt = await targetPoint(page);
  await page.touchscreen.tap(pt.x, pt.y);
  await expect(picker(page)).toBeHidden();
  await page.touchscreen.tap(pt.x, pt.y);
  await expect(picker(page)).toBeVisible();
  await expect(message(page)).toHaveAttribute("data-reaction-target", "true");
  if (process.env.PROBU_CHAT_EVIDENCE_DIR)
    await page.screenshot({
      path:
        process.env.PROBU_CHAT_EVIDENCE_DIR +
        `/mobile-${info.project.name === "touch-dark" ? "dark-" : ""}picker.png`,
    });
  await picker(page).getByRole("menuitem", { name: "Celebration" }).tap();
  await expect(picker(page)).toBeHidden();
  await expect(
    message(page).getByRole("button", { name: /🎉.*1 reaction/ }),
  ).toBeVisible();
  const next = await targetPoint(page);
  await page.touchscreen.tap(next.x, next.y);
  await page.touchscreen.tap(next.x, next.y);
  await expect(picker(page).getByRole("menuitem").first()).toHaveAccessibleName(
    "Remove Celebration reaction",
  );
  await page.locator(".chat-compose").tap({ position: { x: 5, y: 5 } });
  await expect(picker(page)).toBeHidden();
});

test("mobile long press, cancellation and swipe quote", async ({
  page,
}, info) => {
  test.skip(!info.project.use.hasTouch);
  const session = await page.context().newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchCancel" | "touchEnd",
    point?: { x: number; y: number },
  ) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: point ? [point] : [],
    });
  let pt = await targetPoint(page);
  await touch("touchStart", pt);
  await expect(picker(page)).toBeVisible();
  await touch("touchEnd");
  await page.locator(".chat-compose").tap({ position: { x: 5, y: 5 } });
  await expect(picker(page)).toBeHidden();
  pt = await targetPoint(page);
  await touch("touchStart", pt);
  await touch("touchMove", { x: pt.x + 25, y: pt.y });
  await touch("touchCancel");
  await expect(page.getByRole("button", { name: "Cancel reply" })).toBeHidden();
  pt = await targetPoint(page);
  await touch("touchStart", pt);
  await touch("touchMove", { x: pt.x + 35, y: pt.y });
  await touch("touchMove", { x: pt.x + 70, y: pt.y });
  await expect(message(page)).toHaveAttribute("data-swiping", "");
  await touch("touchEnd");
  await expect(message(page)).not.toHaveAttribute("data-swiping", "");
  await expect(
    page.getByRole("button", { name: "Cancel reply" }),
  ).toBeVisible();
  await expect(composer(page)).toBeFocused();
  if (process.env.PROBU_CHAT_EVIDENCE_DIR)
    await page.screenshot({
      path:
        process.env.PROBU_CHAT_EVIDENCE_DIR +
        `/mobile-${info.project.name === "touch-dark" ? "dark-" : ""}quote.png`,
    });
});

test("notification presentation is claimed atomically across tabs", async ({
  page,
}) => {
  const second = await page.context().newPage();
  await second.goto(previewChat);
  const id = crypto.randomUUID();
  const claim = (target: Page) =>
    target.evaluate(async (messageId) => {
      const module =
        await import("/src/features/notifications/presentation-store.ts");
      return module.claimPresentation(messageId);
    }, id);
  const results = await Promise.all([claim(page), claim(second)]);
  expect(results.filter(Boolean)).toHaveLength(1);
  await second.close();
});
