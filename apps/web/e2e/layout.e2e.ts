import { expect, test, type Locator, type Page } from "@playwright/test";
import { mapReady, open, volatile } from "./helpers";

// Laptop widths. A 14-inch MacBook (1512 × 982) once pushed Flat/3D off the map footer: its readouts
// grew until they overlapped. Each width is checked with nothing selected and with a tract selected
// (the selection adds readouts).
const SIZES = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1512, height: 982 },
];
const STATES = [
  { name: "nothing selected", path: "/" },
  { name: "a tract selected", path: "/?sel=tract:36047026500" },
];

/** Children of a row that overlap the one before them, and children that spill out of the row. */
async function rowProblems(row: Locator) {
  return row.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const kids = [...el.children]
      .map((c) => ({ c, r: c.getBoundingClientRect() }))
      .filter((k) => k.r.width > 0 && k.r.height > 0);
    const label = (c: Element) =>
      c.getAttribute("aria-label") ??
      c.textContent?.trim().slice(0, 30) ??
      c.tagName;
    const out: string[] = [];
    for (let i = 1; i < kids.length; i++) {
      const a = kids[i - 1]!,
        b = kids[i]!;
      const sameLine = b.r.top < a.r.bottom - 0.5 && a.r.top < b.r.bottom - 0.5;
      if (sameLine && b.r.left < a.r.right - 0.5)
        out.push(`"${label(b.c)}" overlaps "${label(a.c)}"`);
    }
    for (const k of kids)
      if (k.r.right > box.right + 0.5 || k.r.left < box.left - 0.5)
        out.push(`"${label(k.c)}" spills out of the row`);
    return out;
  });
}

/** Text in a region that is cut off: wider than its box with overflow hidden and no ellipsis. */
async function clipped(region: Locator) {
  return region.evaluate((el) => {
    const out: string[] = [];
    for (const n of el.querySelectorAll<HTMLElement>("*")) {
      const cs = getComputedStyle(n);
      if (
        cs.overflowX !== "hidden" ||
        cs.textOverflow === "ellipsis" ||
        (!n.children.length && !n.textContent?.trim())
      )
        continue;
      if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 2)
        out.push(
          n.getAttribute("aria-label") ?? n.textContent!.trim().slice(0, 40),
        );
    }
    return out;
  });
}

const strip = (page: Page) =>
  page.getByRole("group", { name: "View", exact: true }).locator("..");

for (const size of SIZES) {
  for (const state of STATES) {
    test.describe(`${size.width}×${size.height}, ${state.name}`, () => {
      test.use({ viewport: size });

      test("the map footer keeps Flat/3D on screen and nothing in it overlaps", async ({
        page,
      }) => {
        await open(page, state.path);
        await mapReady(page);
        const row = strip(page);
        const view = page.getByRole("group", { name: "View", exact: true });
        await expect(view).toBeInViewport({ ratio: 1 });
        const [rb, vb] = [await row.boundingBox(), await view.boundingBox()];
        expect(vb!.x + vb!.width).toBeLessThanOrEqual(rb!.x + rb!.width + 0.5);
        expect(vb!.x).toBeGreaterThanOrEqual(rb!.x - 0.5);
        expect(await rowProblems(row)).toEqual([]);
        await expect(row).toHaveScreenshot(
          `strip-${size.width}-${state.path === "/" ? "home" : "sel"}.png`,
        );
      });

      test("the top bar fits, and no chip in it is cut off", async ({
        page,
      }) => {
        // Known bug: at 1280 px, and at 1440 px with nothing selected, the question chips run out of room and the last one is cut
        // mid-word ("2006–10 to 2"), and the "or ask in your own words" hint is hidden.
        const known =
          size.width === 1280 || (size.width === 1440 && state.path === "/");
        test.fail(known, "the question chips are clipped at this width");
        await open(page, state.path);
        const top = page.getByRole("banner").first();
        await expect(top).toBeInViewport();
        const tb = await top.boundingBox();
        expect(tb!.x + tb!.width).toBeLessThanOrEqual(size.width + 0.5);
        expect(await rowProblems(top)).toEqual([]);
        expect(await clipped(top)).toEqual([]);
      });

      test("the side panel fits", async ({ page }) => {
        await open(page, state.path);
        const side = page.getByRole("complementary", { name: "Dossier" });
        await expect(side).toBeVisible();
        const sb = await side.boundingBox();
        expect(sb!.x + sb!.width).toBeLessThanOrEqual(size.width + 0.5);
        expect(sb!.y + sb!.height).toBeLessThanOrEqual(size.height + 0.5);
        expect(await clipped(side)).toEqual([]);
        await expect(side).toHaveScreenshot(
          `dossier-${size.width}-${state.path === "/" ? "home" : "sel"}.png`,
          { mask: volatile(page) },
        );
      });
    });
  }
}
