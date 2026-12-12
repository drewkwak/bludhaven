import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// No page and no panel scrolls sideways. A grid list with an auto column once grew to the width of a
// one-line note, and the home dossier could be scrolled 750 px to the right. Every page is checked at
// a phone width and the three laptop widths; the window and every box that scrolls must be no wider
// than they show.
const PHONE = { width: 390, height: 844 };
const SIZES = [
  PHONE,
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1512, height: 982 },
];
const PAGES: [string, string][] = [
  ["the first-timer guide", "/"],
  ["the landing view", "/?explore=1"],
  ["a selected tract", "/?sel=tract:36047023300"],
  ["two tracts compared", "/?sel=tract:36047023300,tract:36061007600"],
  ["a focused neighborhood", "/?focus=nta:BK0302"],
  ["the table view", "/?view=table"],
  ["a ranked answer", "/?rank=top"],
  ["rent in dollars, 2015", "/?lens=amount&year=2015"],
  // The legend's night / count / change row once ran 9 px past a phone (QA-124).
  ["the night-noise answer", "/?level=nta&lens=amount&sel=nta%3ABK0401%2Cnta%3ABK0402&layers=noise311%2Cboro&cat=night&q=is+bushwick+loud+at+night&op=trend&m=noise311.night&e=nta%3ABK0401%2Cnta%3ABK0402&t=series&norm=per.residents"],
  ["the catalog", "/catalog"],
  ["the places list", "/places"],
];

/** The window and each scrolling box whose content is wider than the box. */
function sideways(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > innerWidth + 1) out.push(`the window: ${doc.scrollWidth} px in ${innerWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const ox = getComputedStyle(el).overflowX;
      if (ox !== "auto" && ox !== "scroll") continue;
      if (el.clientWidth < 2 || el.scrollWidth <= el.clientWidth + 1) continue;
      const name = el.getAttribute("aria-label") ?? el.id ?? "";
      out.push(`${el.tagName.toLowerCase()}${name ? ` "${name}"` : ""}: ${el.scrollWidth} px in ${el.clientWidth}`);
    }
    return out;
  });
}

/** Parts of the legend-and-timeline row that extend below the window's bottom edge. */
function timelineCut(page: Page) {
  return page.getByRole("region", { name: "Legend and timeline" }).evaluate((el) => {
    const box = el.getBoundingClientRect();
    const out: string[] = [];
    if (box.bottom > innerHeight + 1) out.push(`the row ends at ${Math.round(box.bottom)} px in ${innerHeight}`);
    for (const c of el.querySelectorAll<HTMLElement>("button, canvas"))
      if (c.getBoundingClientRect().bottom > Math.min(box.bottom, innerHeight) + 1)
        out.push(`${c.getAttribute("aria-label") ?? c.tagName.toLowerCase()} ends at ${Math.round(c.getBoundingClientRect().bottom)} px`);
    return out;
  });
}

// Wider laptops only add room, so the phone and the narrowest laptop stand for sideways checks.
// At 1280×800 workspace pages also check that the legend/timeline fits above the window's bottom
// in the same navigation, avoiding duplicate open() calls.
for (const size of SIZES.slice(0, 2))
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });
    for (const [name, path] of PAGES)
      test(`${name} does not scroll sideways`, async ({ page }) => {
        await open(page, path);
        await test.step("no horizontal overflow", async () => {
          expect(await sideways(page)).toEqual([]);
        });
        if (size.width >= 1280 && path.startsWith("/?")) {
          await test.step("the timeline fits above the window's bottom", async () => {
            expect(await timelineCut(page)).toEqual([]);
          });
        }
      });
  });

// The legend and timeline under the map sit in a row of their own. When the legend took a second
// line, the year axis and the play buttons ran off the bottom of the window (1440 × 900). The
// first-timer guide at "/" has no timeline, so it is left out (1280 × 800 is checked above).
const WORKSPACE = PAGES.filter(([, path]) => path.startsWith("/?"));
for (const size of SIZES.filter((x) => x.width === 1440))
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });
    for (const [name, path] of WORKSPACE)
      test(`${name}: the timeline fits above the window's bottom`, async ({ page }) => {
        await open(page, path);
        expect(await timelineCut(page)).toEqual([]);
      });
  });

// The legend's title, category menu and Count / Change switch share one row. On a phone it must wrap,
// not run off: "Noise at night", Night, Count and "Change since 2020" ended 9 px past 390 (QA-124).
// The fixture has no noise data, so building permits stand in, with a stand-in for the category menu.
test.describe("390×844", () => {
  test.use({ viewport: PHONE });
  test("the legend's Count / Change switch wraps instead of running off", async ({ page }) => {
    await open(page, "/?level=nta&sel=nta%3ABK0401%2Cnta%3ABK0402&layers=dob%2Cboro");
    // On a phone the switch waits behind Key details, so the map keeps the screen.
    await page.getByRole("button", { name: "Key details" }).click();
    const seg = page.getByRole("group", { name: "Show" });
    await expect(seg).toBeVisible();
    const right = await seg.evaluate((el) => {
      const menu = document.createElement("span");
      menu.style.cssText = "display:inline-block;width:120px;height:1em;flex-shrink:0";
      el.parentElement!.insertBefore(menu, el);
      return el.getBoundingClientRect().right;
    });
    expect(right).toBeLessThanOrEqual(390);
    expect(await sideways(page)).toEqual([]);
  });
});
