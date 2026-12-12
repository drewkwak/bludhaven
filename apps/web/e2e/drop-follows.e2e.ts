// The list under the search box stays under it while the page moves. On an iPhone the keyboard
// rising moves the page after the first letter is typed; the list was measured once and stayed put,
// so it covered the very box being typed in (Dec 12, home page, phone). Here the page under the box
// scrolls with the list open, as the keyboard makes it, and the list must follow the box.
import { devices, expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

const { userAgent } = devices["iPhone 13"];
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent });

const gap = (page: Page) =>
  page.evaluate(() => {
    const box = document.activeElement?.getBoundingClientRect();
    const list = [...document.querySelectorAll('[role="region"]')]
      .map((e) => e.getBoundingClientRect())
      .find((r) => r.height > 0);
    return list && box ? Math.round(list.top - box.bottom) : null;
  });

test("the home box's list stays under the box when the page under it moves", async ({ page }) => {
  await open(page, "/");
  const box = page.locator("form input").first();
  await box.tap();
  await box.pressSequentially("fixture", { delay: 40 });
  await expect.poll(() => gap(page)).not.toBeNull();
  const before = await gap(page);
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("section"))
      if (el.scrollHeight > el.clientHeight + 5 && getComputedStyle(el).overflowY === "auto") {
        el.scrollTop = 120;
        return;
      }
    scrollTo(0, 120);
  });
  await expect.poll(() => gap(page)).toBe(before);
});
