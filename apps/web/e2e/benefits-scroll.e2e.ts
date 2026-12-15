// The benefits checkup keeps the window fixed and scrolls its two panes. A display reset once turned the
// program list's pane into a plain block on laptops, so the list ran past the window with no way to reach it.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

const scrolled = (page: import("@playwright/test").Page) =>
  page.evaluate(() => Math.max(...[...document.querySelectorAll("table")].map((t) => t.parentElement?.scrollTop ?? 0)));

test("on a laptop the wheel scrolls the program list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/benefits");
  const list = page.locator("table").first();
  await list.hover();
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
  // The last program can be reached.
  const last = page.locator("tbody tr").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
});

test("on a phone the Results tab scrolls the program list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/benefits");
  await page.getByRole("tab").nth(1).click();
  const last = page.locator("tbody tr").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
});
