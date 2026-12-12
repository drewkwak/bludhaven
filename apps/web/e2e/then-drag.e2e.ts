// The Then view's divider follows a finger. A native range on iOS moves only from its thumb, and the
// thumb is invisible, so a swipe across the picture did nothing and only a tap moved the line
// (Dec 12, phone). Real touch events go through the browser here: a sideways swipe drags the line, a
// tap jumps it, and an upward swipe leaves it where it was.
import { devices, expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

async function boxOf(page: Page, sel: string) {
  const r = await page.locator(sel).boundingBox();
  if (!r) throw new Error(`${sel} has no box`);
  return r;
}

const { userAgent } = devices["iPhone 13"];
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent });

const split = (page: Page) =>
  page
    .getByRole("slider", { name: /^Divider between/ })
    .inputValue()
    .then(Number);

async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  const at = (x: number, y: number) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from.x, from.y) });
  for (let i = 1; i <= 8; i++) {
    const x = from.x + ((to.x - from.x) * i) / 8;
    const y = from.y + ((to.y - from.y) * i) / 8;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(x, y) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test("a finger drags the Then divider, a tap jumps it, a vertical swipe leaves it", async ({ page }) => {
  await open(page, "/b/1009720001");
  await page.getByRole("button", { name: "Then", exact: true }).first().tap();
  const slider = page.getByRole("slider", { name: /^Divider between/ });
  await expect(slider).toBeAttached();
  expect(await split(page)).toBe(50);
  // Bring the picture near the top of the screen, as a reader scrolling to it would.
  await expect
    .poll(async () => {
      const top = (await boxOf(page, "[data-then-pad]")).y;
      await page.evaluate((d) => scrollBy(0, d), top - 100);
      return Math.round((await boxOf(page, "[data-then-pad]")).y);
    })
    .toBe(100);
  const r = await boxOf(page, "[data-then-pad]");
  const y = r.y + r.height * 0.4;

  // Sideways, starting well away from the line: the line follows to where the finger stops.
  await swipe(page, { x: r.x + r.width * 0.3, y }, { x: r.x + r.width * 0.8, y });
  await expect.poll(() => split(page)).toBe(80);
  await swipe(page, { x: r.x + r.width * 0.7, y }, { x: r.x + r.width * 0.2, y });
  await expect.poll(() => split(page)).toBe(20);

  // A tap jumps it.
  await page.touchscreen.tap(r.x + r.width * 0.6, y);
  await expect.poll(() => split(page)).toBe(60);

  // Up the screen is the page's scroll, not the slider.
  await swipe(page, { x: r.x + r.width * 0.3, y: y + 120 }, { x: r.x + r.width * 0.32, y: y - 120 });
  expect(await split(page)).toBe(60);

  // The keys still move it.
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => split(page)).toBe(61);
});

test.describe("with a mouse", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  test("a mouse drag moves the Then divider", async ({ page }) => {
    await open(page, "/b/1009720001");
    await page.getByRole("button", { name: "Then", exact: true }).first().click();
    const r = await boxOf(page, "[data-then-pad]");
    const y = r.y + r.height * 0.4;
    await page.mouse.move(r.x + r.width * 0.3, y);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * 0.75, y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => split(page)).toBe(75);
  });
});
