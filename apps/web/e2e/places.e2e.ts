import { expect, test } from "@playwright/test";
import { open } from "./helpers";

const pages = [
  { path: "/b/3018520001", h1: "475 Tompkins Avenue", shot: "building.png" },
  { path: "/t/36047026900", h1: "Tract 269", shot: "tract.png" },
  { path: "/n/BK0301", h1: "Bedford-Stuyvesant (West)", shot: "neighborhood.png" },
  { path: "/z/11216", h1: "ZIP 11216", shot: "zip.png" },
];

for (const p of pages) {
  test(`${p.path} renders on the server with its heading, canonical link and no errors`, async ({ page }) => {
    const errors = await open(page, p.path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.h1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${p.path}$`));
    expect(errors).toEqual([]);
    // The building's 3D view loads once the page is idle; shoot it drawn, so the picture is stable.
    if (p.path.startsWith("/b/")) await expect(page.getByRole("button", { name: "3D" })).toBeVisible();
    await expect(page).toHaveScreenshot(p.shot, { fullPage: true });
  });
}

test("the building rises out of the street map as a 3D model, and Plan brings the map back", async ({ page }) => {
  const errors = await open(page, "/b/3018520001");
  const model = page.getByRole("img", { name: /^3D model of 475 Tompkins Avenue: 17 metres, 5 floors/ });
  await expect(model).toBeVisible();
  await expect(page.getByText("17 m to the roof · 5 floors · 1931")).toBeVisible();
  // Arrow keys turn it.
  await model.focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Plan" }).click();
  await expect(model).toBeHidden();
  await expect(page.getByRole("img", { name: /^Street map: 475 Tompkins Avenue/ })).toBeVisible();
  await page.getByRole("button", { name: "3D" }).click();
  await expect(page.getByRole("img", { name: /^3D model of/ })).toBeVisible();
  expect(errors).toEqual([]);
});

// The sun view (ADR 0023): the fixture block is laid out on the compass, so its sides are N, E, S and W.
test("Sunlight shows which floors get direct sun through a day, and the clock moves it", async ({ page }) => {
  const errors = await open(page, "/b/3018520001");
  await page.getByRole("button", { name: "Sunlight", exact: true }).click();
  await page.getByRole("button", { name: "Dec 21" }).click();
  await expect(page.getByRole("heading", { name: /Direct sun.*Dec 21, shortest day · sunrise 7:1\d AM, sunset 4:3\d PM/ })).toBeVisible();
  const clock = page.getByRole("slider", { name: "Time of day" });
  await clock.fill("720");
  await expect(page.getByRole("img", { name: /^Sun on 475 Tompkins Avenue: 475 Tompkins Avenue, 12:00 PM · sun 2\d° up in the south/ })).toBeVisible();
  // One lane and one table row per floor of a five-storey building.
  for (let f = 1; f <= 5; f++) await expect(page.getByRole("img", { name: new RegExp(`^Floor ${f}: `) })).toBeVisible();
  await expect(page.getByRole("table")).toContainText("South side");
  await page.getByRole("button", { name: "3D" }).click();
  await expect(page.getByRole("heading", { name: /Direct sun/ })).toBeHidden();
  expect(errors).toEqual([]);
});

test("the page answers sunlight and the planned building in words, and opens the sun view on the shortest day", async ({ page }) => {
  const errors = await open(page, "/b/3018520001");
  // No clicks: the top and ground floors' winter sun, worked out once the page is idle.
  const box = page.getByRole("region", { name: "Sunlight" });
  await expect(box).toContainText(/^Sunlight.*(Sunny, even in winter|Fair winter sun|Little direct sun in winter|Almost no direct sun in winter)\. Top floor: about \d+½? hours of direct sun, ground floor about \d+½?, of the \d+½? hours the sun is up\./);
  // And June, for someone moving in summer (QA-117).
  await expect(box).toContainText(/On Jun 21, the longest day: about \d+½? hours at the top and \d+½? on the ground floor, of \d+½?\./);
  await expect(box).toContainText("A 16-story building has its permit, 40 m to the south.");
  await expect(box).toContainText(/Once it's up, it would cost (the ground floor|floor \d+|the building) about \d+(½)? (minutes|hours?) of direct sun on the shortest day/);
  await box.getByRole("button", { name: "See what it would take" }).click();
  await expect(page.getByRole("button", { name: "Dec 21" })).toHaveAttribute("aria-pressed", "true");
  const plans = page.getByRole("button", { name: "With planned building" });
  await expect(plans).toHaveAttribute("aria-pressed", "true");
  // A floor's lane gives its hours today and with the planned building, and the building takes some.
  const lane = page.getByRole("img", { name: /^Floor 1: .* of direct sun, .* with the planned building$/ });
  await expect(lane).toBeVisible();
  const name = (await lane.getAttribute("aria-label"))!;
  const [now, kept] = [...name.matchAll(/(\d+(?:\.\d)?) h|(\d+) min|none/g)].map((m) => (m[1] ? Number(m[1]) : m[2] ? Number(m[2]) / 60 : 0));
  expect(kept!).toBeLessThan(now!);
  await plans.click();
  await expect(page.getByRole("img", { name: /^Floor 1: [^,]* of direct sun$/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the server-rendered HTML already holds the building's facts", async ({ request }) => {
  const html = await (await request.get("/b/3018520001")).text();
  expect(html).toContain("475 Tompkins Avenue");
  expect(html).toContain("Fixture Holdings LLC");
});

test("a lot that doesn't exist says so, and isn't indexed", async ({ page }) => {
  await open(page, "/b/3018520099");
  await expect(page.getByRole("status")).toContainText("No tax lot with this number");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("an address picked in the command line opens its building page", async ({ page }) => {
  await open(page, "/?explore=1");
  const box = page.getByRole("combobox", { name: "Ask about any place or dataset" });
  await box.fill("475 tompkins");
  const option = page.getByRole("option", { name: /475 Tompkins Ave/ });
  await expect(option).toBeVisible();
  await option.click();
  // The picked address goes along, so the page can name the building by it.
  await expect(page).toHaveURL(/\/b\/3018520001\?a=475(%20|\+)Tompkins/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("475 Tompkins Avenue");
  // Same address as the lot's, so no "Tax lot listed as" line.
  await expect(page.getByText(/Tax lot listed as/)).toHaveCount(0);
});

test("a count clicked elsewhere opens the building page on that lane, named and lit", async ({ page }) => {
  await open(page, "/b/3018520001#lane-hpdcomp");
  const box = page.getByRole("region", { name: "What you clicked: HPD complaints" });
  await expect(box).toBeVisible();
  await expect(box).toContainText(/HPD complaints: \d+ at this building in the twelve months/);
  await expect(page.locator("#strip")).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("lane-focus.png") });
  await box.getByRole("link", { name: "Show every record type" }).click();
  await expect(box).toBeHidden();
});

test("a record type on the building page opens its records", async ({ page }) => {
  await open(page, "/b/3018520001");
  await page.getByRole("link", { name: "HPD violations: show the records" }).click();
  await expect(page).toHaveURL(/#lane-hpdviol$/);
  await expect(page.getByRole("region", { name: /^What you clicked: HPD violations/ })).toBeVisible();
  await page.getByRole("link", { name: "HPD violations: show every record type" }).click();
  await expect(page.getByRole("region", { name: /^What you clicked/ })).toBeHidden();
});

test("an opened record type names its records when they're published", async ({ page }) => {
  // The fixture has no lotrecords set: serve a small one beside the real root manifest.
  await page.route("**/pub/manifest.json", async (route) => {
    const r = await route.fetch();
    const j = await r.json();
    j.datasets.lotrecords = { version: "t", manifest: "manifests/lotrecords/t.json" };
    await route.fulfill({ response: r, json: j });
  });
  await page.route("**/pub/manifests/lotrecords/t.json", (route) => route.fulfill({ json: { files: { index: "lotrecords/t/index.json", lots: "lotrecords/t/lots/" } } }));
  await page.route("**/pub/lotrecords/t/index.json", (route) => route.fulfill({ json: { v: 1, from: "2024-01-01" } }));
  await page.route("**/pub/lotrecords/t/lots/301852.json", (route) => route.fulfill({ json: { "3018520001": {
    records: { hpdcomp: [
      ["2026-04-14", "9001", "HEAT/HOT WATER", "ENTIRE BUILDING", "CLOSE", "3B", null],
      ["2026-02-02", "9000", "PLUMBING", "LEAKY FAUCET", "OPEN", null, null],
    ] },
    total: { hpdcomp: 2 },
  } } }));
  await open(page, "/b/3018520001#lane-hpdcomp");
  const box = page.getByRole("region", { name: /^What you clicked: HPD complaints/ });
  await expect(box.getByRole("list", { name: /newest first$/ }).getByRole("listitem").filter({ hasText: "Apr 14, 2026" })).toContainText("Entire building");
  await expect(box).toContainText("All 2 since January 2024");
  await box.screenshot({ path: "test-results/lane-records.png" });
});

test("on a narrower window the building page's columns stack instead of drawing over each other", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, "/b/3018520001");
  const mid = await page.getByRole("region", { name: "Map" }).boundingBox();
  const right = await page.getByRole("complementary", { name: "Connected records" }).boundingBox();
  expect(mid && right).toBeTruthy();
  expect(right!.y).toBeGreaterThanOrEqual(mid!.y + mid!.height - 1);
  expect(right!.height).toBeGreaterThan(100);
});

test("a record type on a tract page opens those records on the map, the tract selected", async ({ page }) => {
  await open(page, "/t/36047026900");
  const link = page.getByRole("link", { name: /: show the records$/ }).first();
  // The fixture has no lot-level files, so the named buildings are checked on staging; here the
  // link must land on the map with that dataset drawn and the tract selected.
  const name = (await link.textContent())!;
  await link.click();
  await expect(page).toHaveURL(/[?&]layers=[^&]+&sel=tract:36047026900/);
  await expect(page.getByRole("complementary", { name: "Dossier" })).toContainText(name);
});

test("a question typed on a building page is about that building", async ({ page }) => {
  await open(page, "/b/3018520001");
  await page.keyboard.press("ControlOrMeta+k");
  const box = page.getByRole("searchbox", { name: /^Ask about 475 Tompkins Avenue/ });
  await expect(box).toBeFocused();
  await box.fill("Are there rats on this block?");
  await box.press("Enter");
  await expect(page).toHaveURL(/e=lot(?::|%3A)3018520001/);
  expect(page.url()).not.toContain("#ask=");
  await expect(page.getByRole("combobox", { name: "Ask about any place or dataset" })).toHaveValue("Are there rats on this block?");
});

test("a ZIP page has the command line too", async ({ page }) => {
  await open(page, "/z/11216");
  await expect(page.getByRole("searchbox", { name: /^Ask about ZIP 11216/ })).toBeVisible();
});

// QA-120: leaving the place leaves the side-by-side view too, and a link without a place asks for one.
test("Escape out of measures side by side goes back to the city, not a half-drawn view", async ({ page }) => {
  await open(page, "/?explore=1&focus=nta:BK0301&op=relate&m=bedbugs,hpd");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/focus=/);
  await expect(page).not.toHaveURL(/op=relate/);
  await open(page, "/?explore=1&op=relate&m=bedbugs,hpd");
  await expect(page.getByText("Pick a place to line these up in")).toBeVisible();
  await expect(page.getByText("Reading each measure's tracts")).toHaveCount(0);
});
