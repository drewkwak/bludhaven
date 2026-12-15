// The workspace map on a phone. It sat at 169 px of an iPhone 13's 664 between the strip, the key and the
// sheet, and nothing made it bigger (Dec 14): now it runs under a floating key, its switches open from
// one capsule, and a full-screen button sends the header and the sheet away until Done.
import { devices, expect, test } from "@playwright/test";
import { open } from "./helpers";

const { userAgent } = devices["iPhone 13"];
test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, userAgent });

test("the map gets most of the screen, and full screen gives it all", async ({ page }) => {
  await open(page, "/?lens=amount&explore=1");
  const map = page.locator('[role="application"]').first();
  const before = await map.boundingBox();
  if (!before) throw new Error("no map");
  expect(before.height).toBeGreaterThan(664 * 0.5);

  await page.getByRole("button", { name: "Show the map full screen" }).tap();
  await expect(page.locator("header").first()).toBeHidden();
  await expect.poll(async () => (await map.boundingBox())?.height ?? 0).toBeGreaterThan(664 * 0.9);
  await expect(page.locator("#dossier")).toHaveAttribute("inert", "");

  await page.getByRole("button", { name: "Exit full screen" }).tap();
  await expect(page.locator("header").first()).toBeVisible();
  await expect.poll(async () => (await map.boundingBox())?.height ?? 0).toBeLessThan(664 * 0.75);
});

test("the strip's switches open from the view capsule", async ({ page }) => {
  await open(page, "/?lens=amount&explore=1");
  await page.getByRole("button", { name: /^View: Map/ }).tap();
  const menu = page.getByRole("group", { name: "View", exact: true }).last();
  await menu.getByRole("button", { name: "3D", exact: true }).tap();
  await expect(page.getByRole("button", { name: /^View: Map · 3D/ })).toBeVisible();
});
