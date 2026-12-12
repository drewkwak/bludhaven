// A link between pages opens in place (lib/instantLinks): the document stays, the next page swaps
// in, and Back returns to the one before, all without a reload.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("building → neighborhood → Back opens in place, without reloading the document", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 Stuyvesant Oval");
  // A mark on the window survives only if the document was never replaced.
  await page.evaluate(() => ((window as unknown as { __stay: number }).__stay = 1));
  const crumb = page
    .getByRole("navigation")
    .getByRole("link")
    .filter({ hasText: /^(?!Tract)/ })
    .first();
  const name = (await crumb.textContent())!.trim();
  await crumb.hover();
  await crumb.click();
  await expect(page).toHaveURL(/\/n\/\w+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 Stuyvesant Oval");
  expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
  expect(errors).toEqual([]);
});

test("a link to another lot starts that building's page fresh", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await page.evaluate(() => ((window as unknown as { __stay: number }).__stay = 1));
  // Same template, another lot: the page remounts (router defaultRemountDeps) with that lot's answer.
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/b/1009720099";
    a.textContent = "another lot";
    a.id = "other-lot";
    const main = document.querySelector("main")!;
    main.insertBefore(a, main.firstChild);
  });
  await page.locator("#other-lot").click();
  await expect(page).toHaveURL(/\/b\/1009720099$/);
  await expect(page.getByRole("status")).toContainText("No tax lot with this number");
  expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
  expect(errors).toEqual([]);
});

test("a compare page opened in place draws its map", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await page.evaluate(() => ((window as unknown as { __stay: number }).__stay = 1));
  // The compare map is a server-drawn picture; the page enforces Trusted Types, so it can't be set as markup.
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/compare?e=lot:1009720001&at=flood&m=home";
    a.textContent = "compare";
    a.id = "to-compare";
    const main = document.querySelector("main")!;
    main.insertBefore(a, main.firstChild);
  });
  await page.locator("#to-compare").click();
  await expect(page).toHaveURL(/\/compare\?/);
  await expect(page.locator('img[src^="data:image/svg+xml"]')).toBeVisible();
  await expect(page.getByText("Something broke")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
  expect(errors).toEqual([]);
});

// Every kind of page link on the pages people open most: none may reload the document. One link per
// destination kind (/b, /n, /t, /z, /o, /places, the map), each from a fresh page. A link marked
// data-reload goes to a Worker page outside the router (a story), so it loads that page on purpose.
for (const from of ["/b/1009720001", "/n/BK0301", "/t/36047026900"]) {
  test(`no page link on ${from} reloads the document`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await open(page, from);
    const hrefs = await page.$$eval('header a[href^="/"], main a[href^="/"]', (as) =>
      as
        .filter((a) => (a as HTMLElement).offsetParent && !a.hasAttribute("download") && !a.hasAttribute("data-reload") && !(a as HTMLAnchorElement).target)
        .map((a) => a.getAttribute("href")!)
        .filter((h) => !h.includes("#") && !/^\/(api|pub|og|tiles|assets)\/|\.[a-z0-9]+$/i.test(h)),
    );
    const byKind = new Map<string, string>();
    for (const h of hrefs) {
      const kind = h.split(/[/?]/)[1] || "map";
      if (!byKind.has(kind)) byKind.set(kind, h);
    }
    expect(byKind.size).toBeGreaterThan(1);
    const reloaded: string[] = [];
    for (const href of byKind.values()) {
      await page.goto(from);
      // Hydrated: the server's page shows before the app takes its links over.
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.evaluate(() => ((window as unknown as { __stay: number }).__stay = 1));
      await page.locator(`a[href="${href}"]`).filter({ visible: true }).first().click();
      await expect(page).toHaveURL((u) => u.pathname + u.search !== from);
      if (!(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay))) reloaded.push(href);
    }
    expect(reloaded).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("searches kept on this device take their place before the first paint", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("bh-recent", JSON.stringify(["rats in bushwick", "Rent in Astoria?", "Is Bushwick safe?"]));
    const w = window as unknown as { shifts: number };
    w.shifts = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.shifts += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Rent in Astoria?", exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => (window as unknown as { shifts: number }).shifts)).toBeLessThan(0.001);
});

test("the address suggestion Enter would open has its building page fetched while the list shows", async ({ page }) => {
  await open(page, "/?explore=1");
  const early = page.waitForRequest((r) => r.url().includes("/_serverFn/") && decodeURIComponent(r.url()).includes("1009720001"));
  await page.getByRole("combobox", { name: /Search an address/ }).fill("1 Stuyvesant Oval");
  await early;
  // Nothing was sent: the page is only fetched, the view stays.
  expect(new URL(page.url()).pathname).toBe("/");
  await page.getByRole("combobox", { name: /Search an address/ }).press("Enter");
  await expect(page).toHaveURL(/\/b\/1009720001/);
});
