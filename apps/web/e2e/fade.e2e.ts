// The crossfade between pages and between themes (lib/viewTransition): a page opened in place and a
// press of the theme switch each run inside one view transition; a change that keeps the same page
// runs none; with reduced motion (the suite's default) nothing fades at all.
import { devices, expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

/** Counts the view transitions the page starts from now on. */
async function countFades(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.dataset.fades = "0";
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (arg) => {
      document.documentElement.dataset.fades = String(Number(document.documentElement.dataset.fades) + 1);
      return start(arg);
    };
  });
}
const fades = (page: Page) => page.evaluate(() => Number(document.documentElement.dataset.fades));

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a page opened in place fades in once, and Back fades too", async ({ page }) => {
    const errors = await open(page, "/b/1009720001");
    await countFades(page);
    const crumb = page
      .getByRole("navigation")
      .getByRole("link")
      .filter({ hasText: /^(?!Tract)/ })
      .first();
    await crumb.click();
    await expect(page).toHaveURL(/\/n\/\w+$/);
    await expect.poll(() => fades(page)).toBe(1);
    // Back only once the first fade has run its course: a Back that lands while the first page is
    // still being swapped in cancels that swap, and returning to a page that never left doesn't fade.
    await expect(page.locator("html")).not.toHaveAttribute("data-vt", /.+/);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 Stuyvesant Oval");
    await expect.poll(() => fades(page)).toBe(2);
    expect(errors).toEqual([]);
  });

  test("the theme switch crossfades and lands on the other theme", async ({ page }) => {
    const errors = await open(page, "/privacy");
    await countFades(page);
    const html = page.locator("html");
    await page
      .getByRole("button", { name: /switch to (light|dark) mode/i })
      .first()
      .click();
    await expect(html).toHaveAttribute("data-theme", "light");
    expect(await fades(page)).toBe(1);
    // The transition clears its mark once it ends.
    await expect(html).not.toHaveAttribute("data-vt", /.+/);
    expect(errors).toEqual([]);
  });

  test("the same page with a new address does not fade", async ({ page }) => {
    const errors = await open(page, "/privacy");
    await countFades(page);
    await page.evaluate(() => {
      const a = document.createElement("a");
      a.href = "/privacy#top";
      a.id = "same-page";
      a.textContent = "same page";
      const main = document.querySelector("main");
      main?.insertBefore(a, main.firstChild);
    });
    await page.locator("#same-page").click();
    await expect(page).toHaveURL(/#top$/);
    expect(await fades(page)).toBe(0);
    expect(errors).toEqual([]);
  });
});

test("reduced motion: the theme switch changes at once, with no transition", async ({ page }) => {
  const errors = await open(page, "/privacy");
  await countFades(page);
  await page
    .getByRole("button", { name: /switch to (light|dark) mode/i })
    .first()
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await fades(page)).toBe(0);
  expect(errors).toEqual([]);
});

test.describe("a story, its own document, on a phone", () => {
  const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];
  test.use({ ...phone, reducedMotion: "no-preference" });

  test("story, home, Back to the story: no errors from a dropped fade", async ({ page }) => {
    const errors = await open(page, "/stories");
    await page.locator('a[href*="/s/"]').first().tap();
    await expect(page).toHaveURL(/\/s\/[\w-]+$/);
    await page.locator('a[href="/"]').filter({ visible: true }).first().tap();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/s\/[\w-]+$/);
    await page.goForward();
    await page.goBack();
    await expect(page).toHaveURL(/\/s\/[\w-]+$/);
    expect(errors).toEqual([]);
  });
});
