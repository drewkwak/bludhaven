// Accessibility and security (G8): axe over every page and the workspace's main states, a keyboard
// walk that checks each stop shows focus, and the production headers (nonce CSP, Trusted Types).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { commandLine, mapReady, open } from "./helpers";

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
    ["the Layers drawer open", "/?rail=true"],
    ["the table view", "/?view=table"],
    ["a ranked answer", "/?rank=top"],
    ["rent in dollars, 2015", "/?lens=amount&year=2015"],
    ["the catalog", "/catalog"],
    ["the changelog", "/changelog"],
    ["the places list", "/places"],
    ["a neighborhood page", "/n/BK0302"],
    ["a 404", "/no/such/page"],
  ];
  for (const [name, path] of PAGES)
    test(`${name} has no violations`, async ({ page }) => {
      await open(page, path);
      // The workspace's map starts on intent; the table view covers it, so wait for the table instead.
      if (path.includes("view=table")) await expect(page.getByRole("table", { name: /areas$/ })).toBeVisible();
      // Beside the guide the map is the Skyline picture, which starts no live map.
      else if (path === "/") await expect(page.getByRole("region", { name: "Start here" })).toBeVisible();
      else if (!path.startsWith("/no/") && !/^\/(catalog|changelog|places|n\/)/.test(path)) await mapReady(page);
      expect(await axe(page)).toEqual([]);
    });

  test("an Ask answer has no violations", async ({ page }) => {
    await open(page, "/?explore=1");
    await mapReady(page);
    // Not a question ask.e2e.ts asks: Ask caches answers, and that test expects a fresh one.
    await commandLine(page).fill("restaurant inspections in queens");
    await page.getByRole("button", { name: /^Ask/ }).click();
    await expect(page.getByRole("region", { name: "Answer" })).toBeVisible();
    await page.waitForLoadState("networkidle");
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
    await page.waitForLoadState("networkidle");
    expect(violations).toEqual([]);
  });
});
