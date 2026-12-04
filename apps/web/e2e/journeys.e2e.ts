// Real journeys through the command line: search, search again, click, Back, Forward, compare, Ask.
// After every step the URL, the command line, the chips and the side panel must describe the same
// question, and nothing from an earlier question may linger (lib/viewState: one source of truth).
import { expect, test, type Page } from "@playwright/test";
import { answerOpens, commandLine, hydrated, mapReady, offline, open, quiet } from "./helpers";

const dossier = (page: Page) => page.getByRole("complementary", { name: "Dossier" });
const chips = (page: Page) => page.getByRole("group", { name: "The question, as chips" });
const params = (page: Page) => new URL(page.url()).searchParams;

async function search(page: Page, text: string) {
  const before = page.url();
  await commandLine(page).fill(text);
  await commandLine(page).press("Enter");
  await expect.poll(() => page.url()).not.toBe(before);
  await quiet(page);
}

/** The command line shows the URL's question, and the panel never mentions a place it was told to forget. */
async function agree(page: Page, want: { q: string; panel?: RegExp; gone?: RegExp[]; chip?: RegExp }) {
  await expect.poll(() => params(page).get("q")).toBe(want.q);
  await expect(commandLine(page)).toHaveValue(want.q);
  if (want.panel) await expect(dossier(page)).toContainText(want.panel);
  if (want.chip) await expect(chips(page)).toContainText(want.chip);
  for (const g of want.gone ?? []) await expect(dossier(page)).not.toContainText(g);
}

test("each search replaces the view; nothing from the last one lingers", async ({ page }) => {
  const errors = await open(page, "/?explore=1");
  await search(page, "rent in bushwick");
  await agree(page, { q: "rent in bushwick", panel: /Bushwick/, chip: /Bushwick/ });
  expect(params(page).get("focus")).toMatch(/^nta:/);

  await search(page, "crime in astoria");
  await agree(page, { q: "crime in astoria", panel: /Astoria/, chip: /Astoria/, gone: [/Bushwick/] });
  expect(params(page).get("layers")).toMatch(/^nypd/);

  // A comparison: the map and panel are the compared places, not Astoria's crime layer.
  await search(page, "Williamsburg vs Bushwick");
  await agree(page, { q: "Williamsburg vs Bushwick", panel: /Williamsburg/, gone: [/Astoria/, /NYPD/] });
  expect(params(page).get("layers")).toBeNull();
  expect(params(page).get("focus")).toBeNull();

  // Back and Forward walk the questions, and every part follows.
  await page.goBack();
  await agree(page, { q: "crime in astoria", panel: /Astoria/, chip: /Astoria/, gone: [/Williamsburg/] });
  await page.goBack();
  await agree(page, { q: "rent in bushwick", panel: /Bushwick/, chip: /Bushwick/, gone: [/Astoria/] });
  await page.goForward();
  await agree(page, { q: "crime in astoria", panel: /Astoria/, chip: /Astoria/ });
  // The fixture leaves some cubes out (an HTTP 404 there); any other uncaught error is a bug.
  expect(errors.filter((e) => !/HTTP 404/.test(e))).toEqual([]);
});

test("a question answered in a panel moves the map to the same places, and the next search clears it", async ({
  page,
}) => {
  await open(page, "/?explore=1");
  await search(page, "rent in astoria");
  // A grammar question (op=…): the panel is the compare, and the map selects what it compares.
  await search(page, "compare harlem and east harlem");
  await expect.poll(() => params(page).get("q")).toBe("compare harlem and east harlem");
  const p = params(page);
  if (p.get("op")) {
    expect(p.get("focus"), "the old focus is gone").toBeNull();
    expect(p.get("sel") ?? "", "the compared places are selected").toMatch(/MN/);
    await expect(dossier(page)).not.toContainText(/Astoria/);
  }
  await search(page, "evictions in the Bronx");
  await agree(page, { q: "evictions in the Bronx", gone: [/Harlem/, /Astoria/] });
  expect(params(page).get("op")).toBeNull();
});

test("a late Ask answer never replaces a newer search", async ({ page }) => {
  await open(page, "/?explore=1");
  // The model takes its time with the first question; the person moves on meanwhile.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/v1/ask", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held;
    await route.fallback();
  });
  await commandLine(page).fill("film permits in brooklyn");
  await page.getByRole("button", { name: /^Ask/ }).click();
  await answerOpens(page);
  // The question owns the view at once: the old view is gone while it is asked.
  await expect.poll(() => params(page).get("q")).toBe("film permits in brooklyn");

  await search(page, "rent in astoria");
  await agree(page, { q: "rent in astoria", panel: /Astoria/ });
  await expect(page.getByRole("region", { name: "Answer" })).toBeHidden();
  release();
  // Give the answer every chance to land; it must not.
  await page.waitForTimeout(1500);
  await quiet(page);
  await agree(page, { q: "rent in astoria", panel: /Astoria/ });
  expect(params(page).get("layers")).toBeNull();
  await expect(page.getByRole("region", { name: "Answer" })).toBeHidden();
});

test("Back to a question Ask answered brings its card back with its view", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).fill("film permits in brooklyn");
  await page.getByRole("button", { name: /^Ask/ }).click();
  await answerOpens(page);
  await expect(page).toHaveURL(/layers=dob/);
  await search(page, "rent in astoria");
  await expect(page.getByRole("region", { name: "Answer" })).toBeHidden();
  await page.goBack();
  await expect.poll(() => params(page).get("q")).toBe("film permits in brooklyn");
  await expect(page).toHaveURL(/layers=dob/);
  await answerOpens(page);
  await expect(commandLine(page)).toHaveValue("film permits in brooklyn");
});

test("a ranked view, then a search: the ranking does not carry over", async ({ page }) => {
  await open(page, "/?layers=rent,boro&lens=change&rank=top");
  await expect.poll(() => params(page).get("rank")).toBe("top");
  await search(page, "rent in astoria");
  await agree(page, { q: "rent in astoria", panel: /Astoria/, chip: /Astoria/ });
  expect(params(page).get("rank")).toBeNull();
  await page.goBack();
  await expect.poll(() => params(page).get("rank")).toBe("top");
});

test("an address opens its building, and Back returns to the question before it", async ({ page }) => {
  await open(page, "/?explore=1");
  await search(page, "rent in bushwick");
  await commandLine(page).fill("1 Stuyvesant Oval");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/\/b\/1009720001/);
  await page.goBack();
  await agree(page, { q: "rent in bushwick", panel: /Bushwick/, chip: /Bushwick/ });
});

test("a neighborhood clicked in the city dossier, then Back: the city view returns without a crash", async ({
  page,
}) => {
  const errors = await open(page, "/?explore=1");
  // Back to "/" puts the home page's JSON-LD back in the head through innerHTML; under Trusted Types
  // that once broke the whole view ("requires 'TrustedHTML' assignment").
  const row = dossier(page).getByRole("table").first().getByRole("row").first();
  const name = (await row.getByRole("cell").nth(1).innerText()).split("·")[0]!.trim();
  await row.click();
  await expect.poll(() => params(page).get("focus")).toMatch(/^nta:/);
  await expect(dossier(page).getByRole("heading", { level: 2 }).first()).toContainText(name);
  await page.goBack();
  await expect.poll(() => params(page).get("focus")).toBeNull();
  await expect(page.getByText("Something broke")).toBeHidden();
  await expect(dossier(page)).toContainText("New York City");
  await page.goForward();
  await expect.poll(() => params(page).get("focus")).toMatch(/^nta:/);
  expect(errors.filter((e) => !/HTTP 404/.test(e))).toEqual([]);
});

test("a panel answer about a place selects it on the map, and the city dossier is not left under it", async ({
  page,
}) => {
  await open(page, "/?explore=1");
  await search(page, "How has Bushwick changed since 2010?");
  await expect.poll(() => params(page).get("op")).toBe("trend");
  expect(params(page).get("sel") ?? "").toMatch(/nta:BK04/);
  await expect(chips(page)).toContainText(/Bushwick/);
  await expect(dossier(page)).not.toContainText(/New York City\s*Five boroughs/);
});

for (const [away, back] of [
  ["Table", "Map"],
  ["3D", "Flat"],
] as const) {
  test(`${away}, then ${back}: the view switches back without a crash`, async ({ page }) => {
    const errors = await open(page, "/?explore=1");
    await mapReady(page);
    // Each switch re-renders the page head (its JSON-LD) through innerHTML under Trusted Types.
    for (let i = 0; i < 2; i++) {
      await page.getByRole("button", { name: away, exact: true }).click();
      await expect(page.getByRole("button", { name: away, exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: back, exact: true }).click();
      await expect(page.getByRole("button", { name: back, exact: true })).toHaveAttribute("aria-pressed", "true");
    }
    await page.goBack();
    await expect(page.getByText("Something broke")).toBeHidden();
    await expect(dossier(page)).toContainText("New York City");
    expect(errors.filter((e) => !/HTTP 404/.test(e))).toEqual([]);
  });
}

test("a question, then another measure from the chips: the question line stops claiming the old one", async ({
  page,
}) => {
  await open(page, "/?explore=1");
  const asked = "rent in bushwick";
  await search(page, asked);
  await expect(commandLine(page)).toHaveValue(asked);
  // Pick any other dataset from the Measure chip, the way a first-time visitor pokes around.
  await chips(page)
    .getByRole("button", { name: /▾|rent|evictions|violations/i })
    .first()
    .click();
  const menu = page.getByRole("menu");
  const other = menu.getByRole("menuitemradio", { checked: false }).nth(2);
  const picked = (await other.innerText()).split("\n")[0]!.trim();
  await other.click();
  await expect.poll(() => params(page).get("q")).toBeNull();
  await expect(commandLine(page)).toHaveValue("");
  await expect(chips(page)).toContainText(picked.toLowerCase().slice(0, 10), { ignoreCase: true });
  // Back returns the question with its own view, line and chips together.
  await page.goBack();
  await expect(commandLine(page)).toHaveValue(asked);
});

test("removing the place chip under a question clears the question line too", async ({ page }) => {
  await open(page, "/?explore=1");
  await search(page, "rent in bushwick");
  await page.getByRole("button", { name: "Reset where" }).click();
  await expect.poll(() => params(page).get("focus")).toBeNull();
  await expect(commandLine(page)).toHaveValue("");
  // The panel no longer describes Bushwick (the New here examples still offer "rats in Bushwick").
  await expect(dossier(page).getByRole("heading", { name: /Bushwick/ })).toHaveCount(0);
});

test("a dataset question: the table lists its counts and the rent dossier waits closed", async ({ page }) => {
  // Building permits: a dataset the fixture draws (open the view the way a chip or a link does).
  await open(page, "/?layers=dob,boro&q=building+permits");
  await expect(page.getByText(/Building permits|DOB NOW/).first()).toBeVisible();
  await expect(dossier(page).locator("details summary", { hasText: /^Rent in/ })).toBeVisible();
  await page.getByRole("button", { name: "Table", exact: true }).click();
  const table = page.getByRole("table").first();
  await expect(
    table
      .getByRole("columnheader")
      .filter({ hasText: /^Count|, 20\d\d/ })
      .first(),
  ).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /^Rent,/ })).toHaveCount(0);
});

test("a year before a dataset begins draws nothing and says so; play starts at its first year", async ({ page }) => {
  await open(page, "/?layers=dob,boro&year=2016");
  const note = page.getByText(/No records for 2016\. Data starts (\d{4})/);
  await expect(note).toBeVisible();
  const first = Number(/starts (\d{4})/.exec(await note.innerText())![1]);
  await page.getByRole("button", { name: "Play years" }).click();
  await expect.poll(() => Number(params(page).get("year") ?? 0)).toBeGreaterThanOrEqual(first);
  await page.getByRole("button", { name: "Pause" }).click();
  // Every year the slider offers is a year with records.
  expect(Number(await page.getByRole("slider", { name: "Year" }).getAttribute("aria-valuemin"))).toBeGreaterThanOrEqual(
    first,
  );
});

test("a misspelled address offers the real one, and picking it opens that building", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).fill("is 1 stuyvesnt oval manhattan a good building to rent in");
  await commandLine(page).press("Enter");
  const mean = page.getByRole("group", { name: "Did you mean" });
  // A question goes through Ask first (ADR 0040), which waits on the main thread like the answer
  // region does in answerOpens: on a loaded CI runner that took over 15 s.
  await expect(mean).toBeVisible({ timeout: 30_000 });
  await expect(mean.getByRole("button", { name: /1 Stuyvesant Oval/i }).first()).toBeVisible();
  // She typed the borough, so she isn't asked to add it.
  await expect(page.getByText(/add the borough/)).toHaveCount(0);
  await mean
    .getByRole("button", { name: /1 Stuyvesant Oval/i })
    .first()
    .click();
  // The question is asked again about the real building (a judgment question answers with its verdict).
  await expect.poll(() => params(page).get("e")).toBe("lot:1009720001");
  await expect(commandLine(page)).toHaveValue("is 1 Stuyvesant Oval, Manhattan 10009 a good building to rent in");
  const verdict = page.getByRole("region", { name: "Is it a good building to rent in" });
  await expect(verdict).toContainText(/1 Stuyvesant/i);
  // The address as asked goes along, so the building page is titled as the link names it (QA-88).
  await expect(verdict.getByRole("link", { name: /Every record for/ })).toHaveAttribute("href", /^\/b\/1009720001\?a=1\+Stuyvesant\+Oval/);
});

test("rent asked with another dataset: the panel answers both", async ({ page }) => {
  await open(page, "/?layers=rent,dob,boro&q=rent+and+building+permits");
  await expect(dossier(page).getByText(/Building permits, citywide/)).toBeVisible();
  await expect(dossier(page)).toContainText(/rent/i);
});

test("a panel answer over several measures: the chips name them, not rent", async ({ page }) => {
  await open(page, "/?q=safest+neighborhood&op=rank&m=nypd.felony,collisions.pedestrians_injured&norm=per.residents");
  await expect(chips(page)).not.toContainText(/rent change|median gross rent/i);
  await expect(chips(page)).toContainText(/\+/);
});
for (const text of ["11211 rent", "rent in 11211"]) {
  test(`"${text}" opens ZIP 11211 with rent, not a building`, async ({ page }) => {
    await open(page, "/?explore=1");
    await search(page, text);
    expect(new URL(page.url()).pathname).toBe("/");
    expect(params(page).get("sel")).toBe("zip:11211");
    expect(params(page).get("level")).toBe("zip");
    // The fixture has no rent cubes by ZIP, so the panel's numbers are checked on staging.
    await agree(page, { q: text });
  });
}

test("on a building's page, 'is this a good building to rent in?' answers about that building (QA-94)", async ({
  page,
}) => {
  await offline(page);
  await page.goto("/b/1009720001");
  // Typed before the app takes over, Enter submits the plain form and the question loses its building.
  await hydrated(page);
  const bar = page.getByRole("searchbox", { name: /^Ask about .* or search the city$/ });
  await bar.fill("is this a good building to rent in?");
  await bar.press("Enter");
  const verdict = page.getByRole("region", { name: "Is it a good building to rent in" });
  await expect(verdict).toContainText(/1 Stuyvesant/i, { timeout: 30_000 });
});

test("a building verdict shows one count per row, its comparison in words, and fits a phone (QA-105)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await offline(page);
  await page.goto("/b/1009720001");
  // As in QA-94: typed before the app takes over, Enter submits the plain form and loses the building.
  await hydrated(page);
  const bar = page.getByRole("searchbox", { name: /^Ask about .* or search the city$/ });
  await bar.fill("is this a good building to rent in?");
  await bar.press("Enter");
  const verdict = page.getByRole("region", { name: "Is it a good building to rent in" });
  const rows = verdict.getByRole("list", { name: /records over \d+ years, against its block/ });
  await expect(rows).toBeVisible({ timeout: 30_000 });
  // The rates per 100 homes are folded away; nothing in a row is cut off.
  await expect(verdict.getByRole("list", { name: /^Per 100 homes/ })).toBeHidden();
  const cut = await rows
    .locator("span")
    .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(cut).toEqual([]);
  await expect(rows).toContainText(/its block|to compare/);
});
