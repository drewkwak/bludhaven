// No sideways scroll anywhere (design rule). On each kind of page, at a wide window, a phone and the narrowest phone, no element
// that can scroll is wider inside than out, and the page itself isn't either.
import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

/** Every scroll box (and the page) whose content is wider than it, with what sticks out furthest. */
async function sideways(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""}.${[...el.classList].slice(0, 2).join(".")}`;
    const boxes = [document.scrollingElement!, ...document.querySelectorAll("*")].filter((el) => {
      if (el === document.scrollingElement) return true;
      const { overflowX: ox, overflowY: oy } = getComputedStyle(el);
      // A box people can scroll, a panel that scrolls down (its content must fit across too, even
      // where the panel clips), or one that clips but was moved sideways by focus or scrollIntoView,
      // which is how a panel ends up with its left edge cut off.
      return ox === "auto" || ox === "scroll" || oy === "auto" || oy === "scroll" || el.scrollLeft !== 0;
    });
    for (const el of boxes) {
      const ox = el === document.scrollingElement ? "page" : getComputedStyle(el).overflowX;
      if (el.scrollWidth <= el.clientWidth + 1 && el.scrollLeft === 0) continue;
      const r = el.getBoundingClientRect();
      let worst: Element | null = null,
        by = 0;
      for (const c of el.querySelectorAll("*")) {
        const b = c.getBoundingClientRect();
        if (!b.width) continue;
        const over = Math.max(b.right - r.right, r.left - b.left);
        if (over > by + 0.5) {
          by = over;
          worst = c;
        }
      }
      out.push(
        `${ox} ${name(el)} ${el.scrollWidth}>${el.clientWidth}${el.scrollLeft ? ` at ${Math.round(el.scrollLeft)}` : ""}${worst ? ` by ${Math.round(by)}px: ${name(worst)} "${(worst.textContent ?? "").trim().slice(0, 40)}"` : ""}`,
      );
    }
    return out;
  });
}

const PAGES = ["/b/1009720001", "/n/BK0401", "/t/36061004400", "/z/10001", "/?q=is+Bushwick+safe&simple=1"];
for (const width of [1440, 900, 390, 320]) {
  test.describe(`${width} px wide`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const path of PAGES) {
      test(`${path} never scrolls sideways`, async ({ page }) => {
        await open(page, path);
        await page.evaluate(
          () =>
            document.fonts.ready.then(
              () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
            ),
        );
        expect(await sideways(page)).toEqual([]);
      });
    }
  });
}
