// A search sent from the box shuts the lists under it (places, businesses, addresses, examples) until
// the next keystroke: none shows over "Searching…" or the answer, whether it was on screen when Enter
// was pressed or still on its way.
import { expect, test, type Page } from "@playwright/test";
import { commandLine, open } from "./helpers";

declare global {
  interface Window {
    /** Rows counted per frame by rowsAfterEnter. */
    __rows?: number[];
  }
}

/** From the next Enter on, every frame's count of suggestion rows on screen, for `ms`. */
async function rowsAfterEnter(page: Page, ms: number) {
  await page.evaluate((ms) => {
    const seen: number[] = [];
    window.__rows = seen;
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Enter") return;
        const end = performance.now() + ms;
        const frame = () => {
          seen.push(document.querySelectorAll('[role="option"]').length);
          if (performance.now() < end) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      },
      { capture: true, once: true },
    );
  }, ms);
  return async () => {
    await page.waitForTimeout(ms + 200);
    return page.evaluate(() => window.__rows ?? []);
  };
}

test("a question sent with its suggestions open shows none of them over the search", async ({ page }) => {
  const errors = await open(page, "/?explore=1");
  const box = commandLine(page);
  await box.click();
  await box.pressSequentially("is bushwick safe");
  // A business with the place in its name is listed (not chosen, so Enter asks the question).
  await expect(page.getByRole("option", { name: /Bushwick Fixture Hotel/ })).toBeVisible();
  const rows = await rowsAfterEnter(page, 1500);
  await box.press("Enter");
  const seen = await rows();
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((n) => n > 0)).toEqual([]);
  expect(errors).toEqual([]);
});

test("a question sent before its suggestions arrive never opens them afterwards", async ({ page }) => {
  await open(page, "/?explore=1");
  const box = commandLine(page);
  await box.click();
  await box.fill("is bushwick safe");
  // Enter inside the lists' 150 ms wait: what they find lands after the search was sent.
  const rows = await rowsAfterEnter(page, 1500);
  await box.press("Enter");
  const seen = await rows();
  expect(seen.filter((n) => n > 0)).toEqual([]);
});

test("the next keystroke opens the lists again", async ({ page }) => {
  await open(page, "/?explore=1");
  const box = commandLine(page);
  await box.click();
  await box.fill("is bushwick safe");
  await box.press("Enter");
  await expect(page).toHaveURL(/q=is\+bushwick\+safe/);
  await box.fill("bushwick fixture h");
  await expect(page.getByRole("option", { name: /Bushwick Fixture Hotel/ })).toBeVisible();
});
