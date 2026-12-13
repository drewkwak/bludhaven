// A building's record strip reads a month under a finger only when the finger taps or moves sideways.
// A thumb scrolling the page past the strip used to pick a month on touchdown, and the phone's
// readout card, held at the foot of the screen, then covered the view buttons below (Dec 13).
import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { open } from "./helpers";

const { userAgent } = devices["iPhone 13"];
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent });

async function boxOf(loc: Locator) {
  const r = await loc.boundingBox();
  if (!r) throw new Error("no box");
  return r;
}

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

test("scrolling past the record strip picks no month; a tap and a sideways drag do", async ({ page }) => {
  await open(page, "/b/1009720001");
  const strip = page.getByRole("slider", { name: /: choose a (month|year)$/ }).first();
  await expect(strip).toBeAttached();
  await strip.scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, -200));
  const r = await boxOf(strip);
  const x = r.x + r.width / 2;
  const y = r.y + Math.min(r.height / 2, 120);

  // A thumb swiping up over the strip scrolls the page and leaves no month chosen.
  const y0 = await page.evaluate(() => scrollY);
  await swipe(page, { x, y: y + 60 }, { x: x + 4, y: y - 140 });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y0 + 50);
  await expect(strip).toHaveAttribute("aria-valuetext", "none");

  // A tap picks the month under the finger.
  const r2 = await boxOf(strip);
  await page.touchscreen.tap(r2.x + r2.width * 0.5, r2.y + 30);
  await expect(strip).not.toHaveAttribute("aria-valuetext", "none");
  const tapped = await strip.getAttribute("aria-valuenow");

  // A sideways drag moves it.
  await swipe(page, { x: r2.x + r2.width * 0.5, y: r2.y + 30 }, { x: r2.x + r2.width * 0.15, y: r2.y + 32 });
  await expect.poll(() => strip.getAttribute("aria-valuenow")).not.toBe(tapped);

  // Once the strip is scrolled off screen, the card at the foot of the screen closes.
  await page.evaluate(() => scrollTo(0, 0));
  await expect(strip).not.toBeInViewport();
  await expect(strip).toHaveAttribute("aria-valuetext", "none");
});
