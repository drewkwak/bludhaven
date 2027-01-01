// The map's chips on a phone share one row (values only), and a tapped tract's sheet still offers Add
// a measure after the tract's own lines. A phone-only style once hid both outright (Dec 13).
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

test("a tapped tract: one row of chips naming it, and Add a measure in the sheet", async ({ page }) => {
  await open(page, "/?lens=amount&explore=1&sel=tract%3A36047028501");
  const chips = page.getByRole("group", { name: "The question, as chips" });
  await expect(chips).toBeVisible();
  const where = chips.getByRole("button", { name: /^Tract / });
  await expect(where).toBeVisible();
  expect(await where.evaluate((e) => (e instanceof HTMLElement ? e.innerText : ""))).not.toContain(",");
  const box = await chips.boundingBox();
  expect(box?.height ?? 99).toBeLessThan(40);
  await expect(page.getByRole("region", { name: "Add a measure" })).toBeVisible();
});
