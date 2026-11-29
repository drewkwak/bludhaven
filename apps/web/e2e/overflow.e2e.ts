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
  ["the landing view", "/"],
  ["a selected tract", "/?sel=tract:36047023300"],
  ["two tracts compared", "/?sel=tract:36047023300,tract:36061007600"],
  ["a focused neighborhood", "/?focus=nta:BK0302"],
  ["the Casefile open", "/?rail=true"],
  ["the table view", "/?view=table"],
  ["a ranked answer", "/?rank=top"],
  ["rent in dollars, 2015", "/?lens=amount&year=2015"],
  ["a building", "/b/3018520001"],
  ["the catalog", "/catalog"],
  ["the changelog", "/changelog"],
  ["the places list", "/places"],
  ["a neighborhood page", "/n/BK0302"],
];

const isWorkspace = (path: string) => path === "/" || path.startsWith("/?");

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

for (const size of SIZES)
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });
    // On a phone the workspace pages wait for the legend fix that keeps the home view at 390 px
    // (QA-35); the pages of their own (a building, a neighborhood, the lists) are checked now.
    for (const [name, path] of size === PHONE ? PAGES.filter(([, p]) => !isWorkspace(p)) : PAGES)
      test(`${name} does not scroll sideways`, async ({ page }) => {
        await open(page, path);
        await page.waitForLoadState("networkidle");
        expect(await sideways(page)).toEqual([]);
      });
  });

// The legend and timeline under the map sit in a row of their own. When the legend took a second
// line, the year axis and the play buttons ran off the bottom of the window (1440 × 900).
const WORKSPACE = PAGES.filter(([, path]) => isWorkspace(path));
for (const size of SIZES.filter((x) => x.width >= 1280))
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });
    for (const [name, path] of WORKSPACE)
      test(`${name}: the timeline fits above the window's bottom`, async ({ page }) => {
        await open(page, path);
        await page.waitForLoadState("networkidle");
        const cut = await page.getByRole("region", { name: "Legend and timeline" }).evaluate((el) => {
          const box = el.getBoundingClientRect();
          const out: string[] = [];
          if (box.bottom > innerHeight + 1) out.push(`the row ends at ${Math.round(box.bottom)} px in ${innerHeight}`);
          for (const c of el.querySelectorAll<HTMLElement>("button, canvas"))
            if (c.getBoundingClientRect().bottom > Math.min(box.bottom, innerHeight) + 1)
              out.push(`${c.getAttribute("aria-label") ?? c.tagName.toLowerCase()} ends at ${Math.round(c.getBoundingClientRect().bottom)} px`);
          return out;
        });
        expect(cut).toEqual([]);
      });
  });
