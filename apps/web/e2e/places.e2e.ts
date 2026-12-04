import { expect, test } from "@playwright/test";
import { open, openGroup } from "./helpers";

const pages = [
  { path: "/b/1009720001", h1: "1 Stuyvesant Oval", shot: "building.png" },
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
  const errors = await open(page, "/b/1009720001");
  const model = page.getByRole("img", { name: /^3D model of 1 Stuyvesant Oval: 17 metres, 5 floors/ });
  await expect(model).toBeVisible();
  await expect(page.getByText("17 m to the roof · 5 floors · 1931")).toBeVisible();
  // Arrow keys turn it.
  await model.focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(model).toBeHidden();
  const map = page.getByRole("img", { name: /^Street map: 1 Stuyvesant Oval/ });
  await expect(map).toBeVisible();
  // The plan moves: a drag brings in the wider picture and moves it; Recenter puts it back.
  const before = await map.boundingBox();
  const mid = { x: before!.x + before!.width / 2, y: before!.y + before!.height / 2 };
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x + 120, mid.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect(map).toHaveAttribute("src", /[?&]s=2\b/);
  await expect(page.getByRole("button", { name: "Recenter" })).toBeVisible();
  await page.getByRole("button", { name: "Recenter" }).click();
  await expect(page.getByRole("button", { name: "Recenter" })).toBeHidden();
  await page.getByRole("button", { name: "3D" }).click();
  await expect(page.getByRole("img", { name: /^3D model of/ })).toBeVisible();
  expect(errors).toEqual([]);
});

// The sun view (ADR 0023): the fixture block is laid out on the compass, so its sides are N, E, S and W.
test("Sunlight shows which floors get direct sun through a day, and the clock moves it", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await page.getByRole("button", { name: "Sunlight", exact: true }).click();
  await page.getByRole("button", { name: "Dec 21" }).click();
  await expect(page.getByRole("heading", { name: /Direct sun.*Dec 21, shortest day · sunrise 7:1\d AM, sunset 4:3\d PM/ })).toBeVisible();
  const clock = page.getByRole("slider", { name: "Time of day" });
  await clock.fill("720");
  await expect(page.getByRole("img", { name: /^Sun on 1 Stuyvesant Oval: 1 Stuyvesant Oval, 12:00 PM · sun 2\d° up in the south/ })).toBeVisible();
  // One lane and one table row per floor of a five-storey building.
  for (let f = 1; f <= 5; f++) await expect(page.getByRole("img", { name: new RegExp(`^Floor ${f}: `) })).toBeVisible();
  await expect(page.getByRole("table")).toContainText("South side");
  await page.getByRole("button", { name: "3D" }).click();
  await expect(page.getByRole("heading", { name: /Direct sun/ })).toBeHidden();
  expect(errors).toEqual([]);
});

test("the page answers sunlight and the planned building in words, and opens the sun view on the shortest day", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await openGroup(page, "Building");
  // No clicks: the top and ground floors' winter sun, worked out once the page is idle.
  const box = page.getByRole("region", { name: "Sunlight" });
  await expect(box).toContainText(/^Sunlight.*(Sunny, even in winter|Sunny upstairs in winter, darker lower down|Fair winter sun|Little direct sun in winter|Almost no direct sun in winter)\. Top floor: about \d+½? hours of direct sun, ground floor about \d+½?, of the \d+[¼½¾]? hours the sun is up\./);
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
  // The planned building's callout opens its card: DOB's job, its lot's page and its record.
  await page.getByRole("button", { name: /^Planned: 16 stories/ }).click();
  const card = page.getByRole("region", { name: "Planned building" });
  await expect(card).toContainText(/Permit issued .*DOB job \S+/);
  await expect(card).toContainText(/Would cost .* of direct sun on this day/);
  await expect(card.getByRole("link", { name: "This lot's page" })).toHaveAttribute("href", /^\/b\/\d{10}$/);
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toBeHidden();
  await plans.click();
  await expect(page.getByRole("img", { name: /^Floor 1: [^,]* of direct sun$/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the server-rendered HTML already holds the building's facts", async ({ request }) => {
  const html = await (await request.get("/b/1009720001")).text();
  expect(html).toContain("1 Stuyvesant Oval");
  expect(html).toContain("Fixture Holdings LLC");
});

test("a lot that doesn't exist says so, and isn't indexed", async ({ page }) => {
  await open(page, "/b/1009720099");
  await expect(page.getByRole("status")).toContainText("No tax lot with this number");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("an address picked in the command line opens its building page", async ({ page }) => {
  await open(page, "/?explore=1");
  const box = page.getByRole("combobox", { name: "Search an address, a place or a question" });
  await box.fill("1 stuyvesant");
  const option = page.getByRole("option", { name: /1 Stuyvesant Oval/ });
  await expect(option).toBeVisible();
  await option.click();
  // The picked address goes along, so the page can name the building by it.
  await expect(page).toHaveURL(/\/b\/1009720001\?a=1(%20|\+)Stuyvesant/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 Stuyvesant Oval");
  // Same address as the lot's, so no "Tax lot listed as" line.
  await expect(page.getByText(/Tax lot listed as/)).toHaveCount(0);
});

test("a count clicked elsewhere opens the building page on that lane, named and lit", async ({ page }) => {
  await open(page, "/b/1009720001#lane-hpdcomp");
  const box = page.getByRole("region", { name: "What you clicked: Housing problems reported" });
  await expect(box).toBeVisible();
  await expect(box).toContainText(/Housing problems reported: \d+ at this building in the twelve months/);
  await expect(page.locator("#strip")).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("lane-focus.png") });
  await box.getByRole("link", { name: "Show every record type" }).click();
  await expect(box).toBeHidden();
});

test("a record type on the building page opens its records", async ({ page }) => {
  await open(page, "/b/1009720001");
  await page.getByRole("link", { name: "Housing code violations: show the records" }).click();
  await expect(page).toHaveURL(/#lane-hpdviol$/);
  await expect(page.getByRole("region", { name: /^What you clicked: Housing code violations/ })).toBeVisible();
  await page.getByRole("link", { name: "Housing code violations: show every record type" }).click();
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
  await page.route("**/pub/lotrecords/t/lots/100972.json", (route) => route.fulfill({ json: { "1009720001": {
    records: { hpdcomp: [
      ["2026-04-14", "9001", "HEAT/HOT WATER", "ENTIRE BUILDING", "CLOSE", "3B", null],
      ["2026-02-02", "9000", "PLUMBING", "LEAKY FAUCET", "OPEN", null, null],
    ] },
    total: { hpdcomp: 2 },
  } } }));
  await open(page, "/b/1009720001#lane-hpdcomp");
  const box = page.getByRole("region", { name: /^What you clicked: Housing problems reported/ });
  await expect(box.getByRole("list", { name: /newest first$/ }).getByRole("listitem").filter({ hasText: "Apr 14, 2026" })).toContainText("Entire building");
  await expect(box).toContainText("All 2 since January 2024");
  await box.screenshot({ path: "test-results/lane-records.png" });
});

test("on a narrower window the building page keeps its groups beside the map, not over it", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, "/b/1009720001");
  const map = await page.getByRole("region", { name: "Map" }).boundingBox();
  const glance = await page.getByRole("region", { name: "At a glance" }).boundingBox();
  expect(map && glance).toBeTruthy();
  expect(glance!.x + glance!.width).toBeLessThanOrEqual(map!.x + 1);
  // One column of groups and the map: no third column of records.
  await expect(page.getByRole("complementary", { name: "Connected records" })).toHaveCount(0);
});

test("a record type on a tract page opens those records on the map, the tract selected", async ({ page }) => {
  await open(page, "/t/36047026900");
  const link = page.getByRole("link", { name: /: show the records$/ }).first();
  // The fixture has no lot-level files, so the named buildings are checked on staging; here the
  // link must land on the map with that dataset drawn and the tract selected.
  const name = (await link.textContent())!;
  await link.click();
  // In place or by reload, the map's URL names a layer and selects the tract (encoded or not).
  await expect(page).toHaveURL((u) => !!u.searchParams.get("layers") && u.searchParams.get("sel") === "tract:36047026900");
  await expect(page.getByRole("complementary", { name: "Dossier" })).toContainText(name);
});

test("a question typed on a building page is about that building", async ({ page }) => {
  await open(page, "/b/1009720001");
  await page.keyboard.press("ControlOrMeta+k");
  const box = page.getByRole("searchbox", { name: /^Ask about 1 Stuyvesant Oval/ });
  await expect(box).toBeFocused();
  await box.fill("Are there rats on this block?");
  await box.press("Enter");
  // The question goes through Ask first (ADR 0040); on a loaded CI runner that took over 15 s, as
  // the answer region does in answerOpens.
  await expect(page).toHaveURL(/e=lot(?::|%3A)1009720001/, { timeout: 30_000 });
  expect(page.url()).not.toContain("#ask=");
  // The "Searching…" cover is gone with its flag once the answer is up (no flash of home).
  expect(page.url()).not.toContain("via=");
  await expect(page.getByRole("status").filter({ hasText: /^Searching/ })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Search an address, a place or a question" })).toHaveValue("Are there rats on this block?");
});

test("a ZIP page has the command line too", async ({ page }) => {
  await open(page, "/z/11216");
  await expect(page.getByRole("searchbox", { name: /^Ask about ZIP 11216/ })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the sun view comes to the top with the floors under it, and its callouts sit clear of the key", async ({ page }) => {
    const errors = await open(page, "/b/1009720001");
    await openGroup(page, "Building");
    await page.getByRole("region", { name: "Sunlight" }).getByRole("button", { name: "See what it would take" }).click();
    const stage = page.locator("#stage");
    await expect.poll(async () => (await stage.boundingBox())!.y).toBeLessThan(120);
    await expect(page.getByRole("img", { name: /^Floor 1: / })).toBeInViewport();
    // A phone keeps the building, the sun now and the planned building's callout, with no leader lines.
    const plan = page.getByRole("button", { name: /^Planned: 16 stories/ });
    await expect(plan).toBeVisible();
    const key = (await page.getByText("Wall in direct sun").boundingBox())!;
    const b = (await plan.boundingBox())!;
    expect(b.y + b.height).toBeLessThan(key.y);
    // A tap opens its card across the stage.
    await plan.tap();
    await expect(page.getByRole("region", { name: "Planned building" })).toBeInViewport();
    expect(errors).toEqual([]);
  });
});

test("the home report opens with a short winter-sun line, and its link opens the sun view on Dec 21", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  const report = page.locator("p", { hasText: "Winter sun:" });
  await expect(report).toBeVisible();
  await expect(report).toContainText(/Winter sun:\s(~\d*½?\sh\stop\sfloor(,\s[a-z\s]+)? · ~\d*½?\sh\sground|~\d*½?\sh\severy\sfloor|~\d*½?\sh|almost\snone)/);
  // The target is finger-sized: a tap just above the one line of text still opens the sun view.
  const go = (await report.getByRole("button", { name: "Sun by floor →" }).boundingBox())!;
  await page.mouse.click(go.x + go.width / 2, go.y - 8);
  await expect(page.getByRole("button", { name: "Sunlight", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Dec 21" })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("the stage zooms with + and −, and Expand fills the window until Close or Escape", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await expect(page.locator('canvas[role="img"]')).toHaveAttribute("aria-label", /^3D model of /);
  await page.getByRole("button", { name: "Zoom in" }).click();
  // Zooming is a change of view: Reset view comes up to undo it.
  await expect(page.getByRole("button", { name: "Reset view" })).toBeVisible();
  // Another view starts from its own first framing, not the zoom left in this one.
  await page.getByRole("button", { name: "Sunlight", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reset view" })).toHaveCount(0);
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await page.getByRole("button", { name: "Expand" }).click();
  const box = (await page.locator("#stage").boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.width).toBe(vp.width);
  expect(box.height).toBe(vp.height);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Expand" })).toHaveAttribute("aria-pressed", "false");
  expect(errors).toEqual([]);
});

test("the 3D view says what it shows, and a Reset view button brings it back after a drag", async ({ page }) => {
  const errors = await open(page, "/b/1009720001");
  await page.getByRole("button", { name: "3D", exact: true }).click();
  const cv = page.locator('canvas[role="img"]');
  await expect(cv).toHaveAttribute("aria-label", /^3D model of /);
  await expect(page.getByText("Neighbors", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset view" })).toHaveCount(0);
  const bb = (await cv.boundingBox())!;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height * 0.7);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width / 2 + 120, bb.y + bb.height * 0.7, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(page.getByRole("button", { name: "Reset view" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const [name, size] of [["on a phone", { width: 390, height: 844 }], ["on a laptop", { width: 1440, height: 900 }]] as const)
test(`${name}, the owner tab leaves the 3D view's notes clear`, async ({ page }) => {
  await page.setViewportSize(size);
  const errors = await open(page, "/b/1009720001");
  const tab = page.getByRole("button", { name: /^Same owner · / });
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(tab).toBeVisible();
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await expect(page.locator('canvas[role="img"]')).toHaveAttribute("aria-label", /^3D model of /);
  await expect(tab).toBeHidden();
  expect(errors).toEqual([]);
});

test("on a phone, the 3D stage comes right after the six squares, before the tabs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "/b/1009720001");
  await expect(page.locator("#stage")).toHaveCount(1);
  const glance = page.getByRole("region", { name: "At a glance" });
  const [stage, last, tabs] = await Promise.all([
    page.locator("#stage").boundingBox(),
    glance.getByRole("button", { name: /^Street · block/ }).boundingBox(),
    page.getByRole("tablist", { name: "Details" }).boundingBox(),
  ]);
  expect(stage!.y).toBeGreaterThan(last!.y);
  expect(stage!.y).toBeLessThan(tabs!.y);
  expect(stage!.y).toBeLessThan(1200);
  expect(errors).toEqual([]);
});

// QA-120: leaving the place leaves the side-by-side view too, and a link without a place asks for one.
test("Escape out of measures side by side steps back to the first one in the place, then to the city", async ({ page }) => {
  await open(page, "/?explore=1&focus=nta:BK0301&op=relate&m=bedbugs,hpd");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/op=relate/);
  await expect(page).toHaveURL(/focus=nta%3ABK0301|focus=nta:BK0301/);
  await expect(page).toHaveURL(/layers=bedbugs/);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/focus=/);
});

test("on a phone, adding a measure to an answer keeps the sheet open for the next one", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/?layers=bedbugs,boro&simple=1&focus=nta:BK0301&cat=infested_units&q=bedbugs+in+bed-stuy");
  const sheet = page.locator("#dossier").getByRole("button", { name: /^(Expand|Collapse)$/ });
  await sheet.click();
  await expect(sheet).toHaveText("Collapse");
  await page.getByRole("button", { name: /Add a measure/ }).first().click();
  await page.getByRole("group", { name: "Measures to add" }).getByRole("button").first().click();
  await expect(page).toHaveURL(/op=relate/);
  await expect(sheet).toHaveText("Collapse");
});

test("a side-by-side link with no place asks for one instead of loading forever", async ({ page }) => {
  await open(page, "/?explore=1&op=relate&m=bedbugs,hpd");
  await expect(page.getByText("Pick a place to line these up in").first()).toBeVisible();
  await expect(page.getByText("Reading each measure's tracts")).toHaveCount(0);
});
