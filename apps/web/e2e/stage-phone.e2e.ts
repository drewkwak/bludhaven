// A building's stage on a phone: nothing laid over the map covers the view switch. The landlord tab
// sat on top of Plan at 393 px (Dec 13), so Plan could not be tapped once the flat map was showing.
import { devices, expect, test } from "@playwright/test";
import { open } from "./helpers";

const { userAgent } = devices["iPhone 13"];
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent });

test("the landlord tab over the flat map leaves the view switch clear", async ({ page }) => {
  await open(page, "/b/1009720001");
  const views = page.getByRole("group", { name: /view/i }).first();
  await views.getByRole("button", { name: "Plan", exact: true }).tap();
  const tab = page.locator("#stage button[aria-expanded]").first();
  await expect(tab).toBeVisible();
  const a = await tab.boundingBox();
  const b = await views.boundingBox();
  if (!a || !b) throw new Error("no box");
  const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlap).toBe(false);
  // Plan, under where the tab used to sit, still takes a tap.
  await views.getByRole("button", { name: "3D", exact: true }).tap();
  await views.getByRole("button", { name: "Plan", exact: true }).tap();
  await expect(views.getByRole("button", { name: "Plan", exact: true })).toHaveAttribute("aria-pressed", "true");
});
