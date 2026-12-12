// Accessibility and security (G8): axe over every page and the workspace's main states, a keyboard
// walk that checks each stop shows focus, and the production headers (nonce CSP, Trusted Types).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { answerOpens, commandLine, mapReady, open, quiet } from "./helpers";
import { LOT } from "./fixture/lot";

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
/** WCAG 2.0, 2.1 and 2.2 at A and AA, plus axe's best-practice rules. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

interface AxeViolation { id: string; impact: string; help: string; nodes: { target: string[] }[] }

/** Runs axe on the page as it stands and returns its violations, one line each. */
async function axe(page: Page): Promise<string[]> {
  // The page enforces Trusted Types, so axe can't be added as a script tag: evaluate it instead
  // (CSP is bypassed for these tests; the security tests below run with it on).
  await page.evaluate(AXE);
  const v = await page.evaluate(async (tags) => {
    const r = await (window as unknown as { axe: { run(c: Document, o: object): Promise<{ violations: AxeViolation[] }> } })
      .axe.run(document, { runOnly: tags });
    return r.violations;
  }, TAGS);
  return v.map((x) => `[${x.impact}] ${x.id}: ${x.help} at ${x.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
}

test.describe("axe", () => {
  test.use({ bypassCSP: true });

  const PAGES: [string, string][] = [
    ["the first-timer guide", "/"],
    ["the landing workspace", "/?explore=1"],
    ["a selected tract", "/?sel=tract:36047023300"],
    ["two tracts compared", "/?sel=tract:36047023300,tract:36061007600"],
    ["a focused neighborhood", "/?focus=nta:BK0302"],
    ["the table view", "/?view=table"],
    ["a ranked answer", "/?rank=top"],
    ["rent in dollars, 2015", "/?lens=amount&year=2015"],
    ["the catalog", "/catalog"],
    ["the places list", "/places"],
    ["a neighborhood page", "/n/BK0302"],
    ["a 404", "/no/such/page"],
    ["a building page", `/b/${LOT.bbl}`],
    ["a restaurant page", "/biz/90000001"],
    ["a story", "/s/building-sales-and-construction"],
    ["the heat story", "/s/less-fuel-colder-apartments"],
    ["the donate page", "/donate"],
    ["the benefits checkup", "/benefits"],
    ["a Spanish building page", `/es/b/${LOT.bbl}`],
    ["the accessibility page", "/accessibility"],
  ];
  /** Waits for the page to settle the way its kind needs. */
  async function ready(page: Page, path: string) {
    // The workspace's map starts on intent; the table view covers it, so wait for the table instead.
    if (path.includes("view=table")) await expect(page.getByRole("table", { name: /areas$/ })).toBeVisible();
    // Beside the guide the map is the Skyline picture, which starts no live map.
    else if (path === "/") await expect(page.getByRole("region", { name: "Start here" })).toBeVisible();
    else if (path.startsWith("/?")) await mapReady(page);
    else if (!path.startsWith("/no/")) await quiet(page);
  }
  for (const [name, path] of PAGES)
    test(`${name} has no violations`, async ({ page }) => {
      await open(page, path);
      await ready(page, path);
      expect(await axe(page)).toEqual([]);
    });

  // Every color is a light-dark() token, so contrast is checked in the light theme too.
  test.describe("in the light theme", () => {
    test.use({ colorScheme: "light" });
    for (const [name, path] of PAGES.filter(([, p]) => !p.startsWith("/?") || p === "/?explore=1"))
      test(`${name} has no violations`, async ({ page }) => {
        await open(page, path);
        await ready(page, path);
        expect(await axe(page)).toEqual([]);
      });
  });

  test("an Ask answer has no violations", async ({ page }) => {
    await open(page, "/?explore=1");
    await mapReady(page);
    // Not a question ask.e2e.ts asks: Ask caches answers, and that test expects a fresh one.
    await commandLine(page).fill("restaurant inspections in queens");
    await page.getByRole("button", { name: /^Ask/ }).click();
    await answerOpens(page);
    await quiet(page);
    expect(await axe(page)).toEqual([]);
  });
});

test.describe("keyboard", () => {
  test("Tab starts at the skip link, and every stop shows where focus is", async ({ page }) => {
    await open(page, "/?explore=1");
    await mapReady(page);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to the dossier" })).toBeFocused();
    const bare: string[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const stop = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        const ring = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
        return { ring: ring || cs.boxShadow !== "none", name: `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"` };
      });
      if (stop && !stop.ring) bare.push(stop.name);
    }
    expect(bare, "focused with no visible indicator").toEqual([]);
  });

  test("the skip link moves focus to the dossier", async ({ page }) => {
    await open(page, "/?explore=1");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("complementary", { name: "Dossier" })).toBeFocused();
  });

  test("[ and ] rotate the map only while it has focus", async ({ page }) => {
    await open(page, "/?explore=1");
    await mapReady(page);
    const bearing = () => page.getByText(/^N \d+° · tilt/).textContent();
    await page.keyboard.press("]");
    expect(await bearing()).toMatch(/^N 0°/);
    await page.locator("canvas.maplibregl-canvas").focus();
    await page.keyboard.press("]");
    await expect(page.getByText(/^N 15° · tilt/)).toBeVisible();
  });
});

// On a touch screen every control answers a tap across a 44 px box centered on it, however small it is
// drawn (app.css grows each hit area with an invisible ::before). Taps just off a small control land on
// it or on a neighboring control, never on the page behind.
test.describe("a touch phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const PAGES: [string, string][] = [
    ["the landing workspace", "/?explore=1"],
    ["a building page", `/b/${LOT.bbl}`],
    ["a neighborhood page", "/n/BK0302"],
  ];
  for (const [name, path] of PAGES)
    test(`${name}: every control takes a tap across 44 px`, async ({ page }) => {
      await open(page, path);
      if (path.startsWith("/?")) await mapReady(page);
      await quiet(page);
      const short = await page.evaluate((half) => {
        const SEL = "button,a[href],[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=option],[role=menuitem]";
        const control = (x: number, y: number) => document.elementFromPoint(x, y)?.closest(SEL);
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(SEL)) {
          if (el.closest("p")) continue; // links in running text are exempt (WCAG 2.5.8)
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) continue;
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          if (control(cx, cy) !== el) continue; // under something else: not reachable here at all
          // A side may border something drawn above it (the bar's search box); three of four must hold.
          const off = [[cx, cy - half], [cx, cy + half], [cx - half, cy], [cx + half, cy]]
            .filter(([x, y]) => x! >= 0 && y! >= 0 && x! < innerWidth && y! < innerHeight && !control(x!, y!));
          if (off.length > 1) out.push(`${Math.round(r.width)}×${Math.round(r.height)} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"`);
        }
        return out;
      }, 20);
      expect(short, "controls whose tap area is under 44 px").toEqual([]);
    });

  test("a neighborhood page's record types keep their names readable", async ({ page }) => {
    await open(page, "/n/BK0302");
    const names = page.getByRole("link", { name: /: show the records$/ });
    await expect(names.first()).toBeVisible();
    // A ratio column hidden on a phone once still held a grid track: every row shifted by a cell and
    // some names stood in a zero-wide column, one letter a line.
    for (const [w, h] of await names.evaluateAll((els) => els.map((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height] as const)))
      expect(w > 24 && h < 60, `a name ${Math.round(w)}×${Math.round(h)} px`).toBe(true);
  });

  test("the building page's trail keeps its nearest step wide enough to read", async ({ page }) => {
    await open(page, `/b/${LOT.bbl}`);
    const trail = page.getByRole("navigation", { name: "Where this is" }).getByRole("link");
    const widths = await trail.evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().width));
    expect(widths.length).toBeGreaterThan(0);
    expect(widths.at(-1)!).toBeGreaterThan(40);
  });

  test("Escape lowers the pulled-up sheet, and Tab into the lowered sheet raises it", async ({ page }) => {
    await open(page, "/?explore=1");
    await mapReady(page);
    const dossier = page.getByRole("complementary", { name: "Dossier" });
    await dossier.getByRole("button", { name: "Expand", exact: true }).click();
    await expect(dossier.getByRole("button", { name: "Collapse", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dossier.getByRole("button", { name: "Expand", exact: true })).toBeVisible();
    // Tab past the sheet's own head into what lies below the screen: the sheet comes up to show it.
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const inBody = await page.evaluate(() => {
        const a = document.activeElement, d = document.getElementById("dossier");
        return !!a && !!d && d.contains(a) && a !== d && !a.closest("[data-sheet-head]") && a.getAttribute("aria-label") !== "Expand details"
          && a.textContent !== "Share" && a.textContent !== "Expand" && a.textContent !== "Collapse";
      });
      if (inBody) break;
    }
    await expect(dossier.getByRole("button", { name: "Collapse", exact: true })).toBeVisible();
    await expect(page.locator(":focus")).toBeInViewport();
  });
});

// Anything that keeps moving on its own for more than five seconds can be stopped (WCAG 2.2.2).
test.describe("moving pictures", () => {
  test.use({ reducedMotion: "no-preference" });
  test("the donate page's turning statue has a pause button", async ({ page }) => {
    await open(page, "/donate");
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
    // Paused means still: the drawing stops changing, shimmer and all, while the page keeps painting.
    // Counted in the browser's own frames, not timers: the tests fix the page's clock, and a busy
    // runner can stall a timed wait well past the test's limit.
    const frame = () => page.evaluate(() => document.querySelector("canvas")?.toDataURL());
    const frames = (n: number) =>
      page.evaluate((n) => new Promise<void>((done) => {
        const step = () => (--n > 0 ? requestAnimationFrame(step) : done());
        requestAnimationFrame(step);
      }), n);
    await frames(5);
    const first = await frame();
    await frames(30);
    expect(await frame()).toBe(first);
  });
});

test.describe("Escape and names", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("Escape closes the map key's explainer", async ({ page }) => {
    await open(page, "/?layers=rent,boro&lens=amount&simple=1&q=rent");
    const legend = page.getByRole("region", { name: "Legend and timeline" });
    await legend.getByRole("button", { name: "Key details" }).click();
    const about = legend.getByRole("button", { name: "What is this number?" });
    await about.click();
    await expect(legend.getByRole("dialog", { name: "What is this number?" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(legend.getByRole("dialog", { name: "What is this number?" })).toBeHidden();
    await expect(about).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("security", () => {
  test("pages carry a nonce CSP with Trusted Types, and the map runs under it", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => { if (/Content Security Policy|Trusted ?Type/i.test(m.text())) violations.push(m.text()); });
    const res = await page.goto("/?explore=1");
    const h = res!.headers();
    const csp = h["content-security-policy"] ?? "";
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain("require-trusted-types-for 'script'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/);
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    // Every script the server wrote carries this response's nonce.
    const scripts = await page.evaluate(() => [...document.scripts].map((s) => s.nonce));
    expect(scripts.every((n) => n === nonce)).toBe(true);
    await mapReady(page);
    await page.mouse.click(520, 420);
    await quiet(page);
    expect(violations).toEqual([]);
  });
});
