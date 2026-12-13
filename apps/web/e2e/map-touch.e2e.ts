// On a phone the map page's first drag pans the map. The stage shows a server-drawn picture first and
// started the live map only on intent; a phone has no hover, so the first touch was spent starting the
// map and the picture did not move under the finger (Dec 13). With the stage on screen, a phone now
// starts the live map once the page is quiet.
import { devices, expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

const { userAgent } = devices["Pixel 7"];
test.use({ viewport: { width: 412, height: 839 }, isMobile: true, hasTouch: true, userAgent });

async function drag(page: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
  const { x, y } = from;
  const { x: dx, y: dy } = by;
  const cdp = await page.context().newCDPSession(page);
  const at = (px: number, py: number) => [{ x: px, y: py, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(x, y) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(x + (dx * i) / 10, y + (dy * i) / 10),
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test("a phone starts the live map on its own, so the first drag pans it", async ({ page }) => {
  await open(page, "/?explore=1");
  const stage = page.getByRole("application", { name: /^Map of New York City/ });
  // No hover, no touch: the live map still comes up.
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({ timeout: 30_000 });
  const r = await stage.boundingBox();
  if (!r) throw new Error("no stage");
  expect(new URL(page.url()).searchParams.get("z")).toBeNull();
  await drag(page, { x: r.x + r.width / 2, y: r.y + r.height / 2 }, { x: -120, y: 80 });
  await expect.poll(() => new URL(page.url()).searchParams.get("z")).not.toBeNull();
});
