import { expect, test, type Page } from "@playwright/test";
import { USEFUL } from "../evals/ask/useful";
import { commandLine, mapReady, open } from "./helpers";

// The fifty usefulness questions, typed into the ⌘K bar from the home page and sent with Enter, the
// way a person asks them. Scoring the panels from queries sent straight to them once hid that the bar
// opened citywide maps for half of these. Each question must open an answer: a panel, a building or
// compare page, or Ask's own answer. Never a map of a loosely related dataset, and never Ask's
// "nearest data" list. With no building or place on screen, "this building" and "my neighborhood"
// ask which one.

/** What opened after the question was sent. */
/**
 * What a person must never read in an answer: a number that failed (NaN, undefined), a count out of
 * nothing ("none of the 0", "0 of 0"), or a raw neighborhood code where its name belongs.
 */
const GARBLED = [/\bNaN\b/, /\bundefined\b/, /\b(?:none|any) of (?:the )?0\b/i, /\b0 of 0\b/, /\b(?:MN|BK|QN|BX|SI)\d{4}\b/];
async function readsClean(page: Page, q: string) {
  const text = [
    await page.getByRole("complementary", { name: "Dossier" }).innerText({ timeout: 2000 }).catch(() => ""),
    await page.getByRole("region", { name: "Answer" }).innerText({ timeout: 500 }).catch(() => ""),
  ].join("\n");
  for (const re of GARBLED) {
    const m = re.exec(text);
    expect(m ? text.slice(Math.max(0, m.index - 50), m.index + 50) : "", `${q} shows ${re}`).toBe("");
  }
}

async function outcome(page: Page) {
  const url = new URL(page.url());
  const panel = page.locator("section[aria-label]").filter({ has: page.locator("h2, p") });
  const ask = page.getByRole("region", { name: "Answer" });
  return {
    path: url.pathname,
    // A query panel, or the dossier's ranked list ("where is rent rising fastest").
    query: url.searchParams.has("op") || url.searchParams.has("rank"),
    // Short reads: a card that goes between the count and the read (Ask's card giving way to the
    // ranked list) must not hold the poll until it times out.
    panel: (await panel.count()) > 0 ? await panel.first().getAttribute("aria-label", { timeout: 1000 }).catch(() => null) : null,
    ask: (await ask.count()) > 0 ? await ask.first().innerText({ timeout: 1000 }).catch(() => null) : null,
  };
}

const PLACE = new Set([15, 25, 30, 46]);

/**
 * Known gaps, marked so they pass while broken and fail once fixed (remove the mark then).
 * None today.
 */
const KNOWN = new Set<number>();

for (const u of USEFUL) {
  test(`Q${u.n}: ${u.q}`, async ({ page }) => {
    test.fail(KNOWN.has(u.n), "known gap");
    await open(page, "/?explore=1");
    await mapReady(page);
    await commandLine(page).fill(u.q);
    await commandLine(page).press("Enter");
    if (u.ctx === "building") {
      await expect(page.getByRole("heading", { name: "Which building?" })).toBeVisible();
      return;
    }
    if (PLACE.has(u.n)) {
      await expect(page.getByRole("heading", { name: "Which neighborhood?" })).toBeVisible();
      return;
    }
    // A page, a query panel, or Ask's answer: whichever comes first.
    await expect
      .poll(
        async () => {
          const o = await outcome(page);
          return o.path !== "/" || o.query || !!o.ask;
        },
        { timeout: 30_000, message: `${u.q} opened nothing` },
      )
      .toBe(true);
    const o = await outcome(page);
    expect(o.ask ?? "", `${u.q} fell to the nearest-data list`).not.toMatch(/Nearest data/i);
    expect(o.path !== "/" || o.query || !!o.ask, `${u.q}: ${JSON.stringify(o)}`).toBe(true);
    await page.waitForTimeout(1500); // panels fill in after the URL moves; nothing marks "done"
    await readsClean(page, u.q);
  });
}

test("a building picked from the 'which building' panel answers the same question there", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("Is this block in a flood zone?");
  await commandLine(page).press("Enter");
  await expect(page.getByRole("heading", { name: "Which building?" })).toBeVisible();
  await page.getByRole("textbox", { name: "Address" }).fill("1 Stuyvesant Oval");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  // The building page, or the home view for questions about its surroundings.
  await expect(page).toHaveURL(/1009720001/);
});

test("a neighborhood picked from the 'which neighborhood' panel answers for it", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("Is crime going up in my neighborhood?");
  await commandLine(page).press("Enter");
  await expect(page.getByRole("heading", { name: "Which neighborhood?" })).toBeVisible();
  await page.getByRole("combobox", { name: "Neighborhood" }).fill("Bushwick (East)");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Which neighborhood?" })).toBeHidden();
  await expect
    .poll(
      () =>
        new URL(page.url()).searchParams.has("op") ||
        page
          .getByRole("region", { name: "Answer" })
          .count()
          .then((n) => n > 0),
      { timeout: 30_000 },
    )
    .toBe(true);
  await readsClean(page, "crime in Bushwick (East)");
});

test("a name that covers several neighborhoods reads as the one name people say", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("Which restaurants in Bushwick are failing inspections?");
  await commandLine(page).press("Enter");
  await expect(page.getByRole("complementary", { name: "Dossier" })).toContainText("restaurant inspections · Bushwick", { timeout: 30_000 });
  await readsClean(page, "restaurants in Bushwick");
});

test("'cheapest neighborhood in manhattan' ranks neighborhoods, not tracts (QA-57)", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("cheapest neighborhood in manhattan");
  await commandLine(page).press("Enter");
  // The fixture's rent has tracts only, so the neighborhood names are checked on staging.
  // Manhattan becomes the focus, and the question's level survives it.
  await expect(page).toHaveURL(/[?&]focus=borough%3A36061/);
  await expect(page).toHaveURL(/[?&]level=nta/);
  const side = page.getByRole("complementary", { name: "Dossier" });
  await expect(side).toContainText("Lowest rent");
});

test("'bike lanes' alone answers with bike lanes, not Citi Bike trips (QA-26)", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("bike lanes");
  await commandLine(page).press("Enter");
  // The fixture has no bike-lane set, so the answer here is the bike-lane panel's "not published yet";
  // staging, which has the set, opens the panel itself.
  const side = page.getByRole("complementary", { name: "Dossier" });
  await expect(side.getByRole("region", { name: /Bike lanes and crashes|Not published yet/ })).toContainText(/bike lane/i, { timeout: 30_000 });
  await expect(side).not.toContainText("Citi Bike");
  await readsClean(page, "bike lanes");
});

test("a flood question from a building page opens its flood risk first (QA-88)", async ({ page }) => {
  await open(page, "/b/1009720001");
  const box = page.getByRole("searchbox", { name: /^Ask about / });
  await box.fill("Is this block in a flood zone?");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/compare\?.*at=flood/, { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Flood risk" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("another home");
});

for (const [q, at] of [["will it flood here", "flood"], ["good schools nearby", "schools"], ["flood risk", "flood"], ["schools", "schools"], ["is it noisy", "noise"], ["is it safe around here", "safety"]] as const)
  test(`"${q}" on a building page is about that building (QA-194)`, async ({ page }) => {
    await open(page, "/b/1009720001");
    const box = page.getByRole("searchbox", { name: /^Ask about / });
    await box.fill(q);
    await box.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/compare\\?.*lot%3A1009720001.*at=${at}`), { timeout: 30_000 });
    // Safety leads with its own section (QA-201). The fixture has no 311 noise, so noise is checked by its URL.
    if (at === "safety") await expect(page.getByRole("main").locator("section[aria-label]").first()).toHaveAttribute("aria-label", "Safety");
    // The heading names what the page leads with (QA-209).
    const lead = { flood: "flood risk", schools: "school zones", noise: "noise", safety: "safety" }[at];
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`: ${lead}`);
    // One home's answer, not a comparison: no Remove, no second-home column (QA-208).
    await expect(page.getByRole("link", { name: /^Remove / })).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "Compare with another home" })).toHaveCount(0);
  });

test("a school-zone question from a building page opens its school zones first (QA-88)", async ({ page }) => {
  await open(page, "/b/1009720001");
  const box = page.getByRole("searchbox", { name: /^Ask about / });
  await box.fill("What school zone is this address in?");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/compare\?.*at=schools/, { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "School zones" })).toBeVisible();
});

test("a building question from a building page keeps the map and chips on the building", async ({ page }) => {
  await open(page, "/b/1009720001");
  const box = page.getByRole("searchbox", { name: /^Ask about / });
  await box.fill("How many evictions has this building had?");
  await box.press("Enter");
  await expect(page).toHaveURL(/lot(%3A|:)1009720001/, { timeout: 30_000 });
  // The map rings the building and says so; the answer opens on its own (ADR 0029), so no chips claim the city.
  await expect(page.getByText("Evictions: 1 Stuyvesant Oval, ringed on the map")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("group", { name: "The question, as chips" }).or(page.locator("main"))).not.toContainText(/all five boroughs/i);
  // One case step for the question, named for the building, never a "Rent change · New York City" one (QA-90).
  await expect.poll(async () => page.evaluate(() => (JSON.parse(sessionStorage.getItem("bh-case") ?? "[]") as { label: string }[]).map((x) => x.label).join(" | ")))
    .toMatch(/^Evictions: 1 Stuyvesant Oval|Evictions · 1 Stuyvesant Oval/i);
  const labels = await page.evaluate(() => (JSON.parse(sessionStorage.getItem("bh-case") ?? "[]") as { label: string }[]).map((x) => x.label));
  expect(labels.join(" | ")).not.toMatch(/Rent change|New York City/);
});

test("'is bushwick safe' opens with a plain call against the city, per resident (QA-48)", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("is bushwick safe");
  await commandLine(page).press("Enter");
  const side = page.getByRole("complementary", { name: "Dossier" });
  const v = side.getByRole("region", { name: /Is it safe|Not published yet/ });
  await expect(v).toBeVisible({ timeout: 30_000 });
  await expect(v.getByRole("heading").first()).toHaveText(/^(Safer than most of the city|About as safe as the city overall|Mixed|Less safe than most of the city): Bushwick has .+ per resident\.$|^Needs |^Is Bushwick safe\?$/);
  await readsClean(page, "is bushwick safe");
});

test("'is this a good building to rent in?' on a building page gives that building's verdict (QA-94)", async ({ page }) => {
  await open(page, "/b/1009720001");
  const box = page.getByRole("searchbox", { name: /^Ask about / });
  await box.fill("is this a good building to rent in?");
  await box.press("Enter");
  await expect(page).toHaveURL(/lot(%3A|:)1009720001/, { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Is it a good building to rent in" })).toBeVisible({ timeout: 30_000 });
});

test("'who owns this building' and 'what did it last sell for' answer in a sentence on a building page", async ({ page }) => {
  await open(page, "/b/1009720001");
  const box = page.getByRole("searchbox", { name: /^Ask about / });
  await box.fill("who owns this building?");
  await box.press("Enter");
  const owner = page.getByRole("region", { name: "Who owns it" });
  await expect(owner).toBeVisible({ timeout: 30_000 });
  await expect(owner.getByRole("heading").first()).toHaveText(/^1 Stuyvesant Oval, Manhattan (is owned by .+|is a one- or two-family home.+)\.$|^The city's tax records list no owner/);
  await open(page, "/b/1009720001");
  await box.fill("what did this building last sell for?");
  await box.press("Enter");
  const sale = page.getByRole("region", { name: "Last sale" });
  await expect(sale).toBeVisible({ timeout: 30_000 });
  await expect(sale.getByRole("heading").first()).toHaveText(/last sold in .+ for \$[\d,]+|No sale of .+ is on record|last changed hands/);
});

test("a building named by number and name ('1 City Point') is looked up, not read as citywide rent (QA-84)", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).fill("is 1 City Point a good building to rent in?");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/op=records/, { timeout: 30_000 });
  const side = page.getByRole("complementary", { name: "Dossier" });
  await expect(side.getByRole("region", { name: /Is it a good building to rent in|Address not found/ }).or(side.getByRole("heading", { name: /Which building|Couldn't find|Did you mean/ })).first()).toBeVisible({ timeout: 30_000 });
  await expect(side).not.toContainText("Five boroughs");
});

test("the guide's building blank looks '1 City Point' up as a building, opening its home report (QA-84)", async ({ page }) => {
  await open(page, "/");
  await page.getByLabel("Type an address").fill("1 City Point");
  await page.getByLabel("Type an address").press("Enter");
  await expect(page).toHaveURL(/\/b\/3\d{9}\?.*#home-report$|op=records/, { timeout: 30_000 });
  await expect(page.locator("body")).not.toContainText("Five boroughs");
});

test("'is bushwick expensive' opens with a plain call on its median rent against the city", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("is bushwick expensive");
  await commandLine(page).press("Enter");
  const v = page.getByRole("complementary", { name: "Dossier" }).getByRole("region", { name: "Is it expensive" });
  await expect(v.getByRole("heading").first()).toHaveText(/^(Cheaper than most of the city|About typical for the city|More expensive than most of the city): Bushwick has a median rent of \$[\d,]+/, { timeout: 30_000 });
  await readsClean(page, "is bushwick expensive");
});

test("'Williamsburg vs Bushwick' leads with what a renter weighs, Bushwick as one place (QA-103)", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("Williamsburg vs Bushwick");
  await commandLine(page).press("Enter");
  const v = page.getByRole("complementary", { name: "Dossier" }).getByRole("region", { name: "Side by side" });
  await expect(v.getByRole("list", { name: "Side by side" })).toBeVisible({ timeout: 30_000 });
  await expect(v.getByRole("heading").first()).not.toHaveText(/differ most|percentile/);
  await expect(v).not.toContainText(/Bushwick \((West|East)\)/);
  await expect(v.getByRole("listitem").first()).toContainText(/Median rent|Serious crimes reported/);
  await readsClean(page, "Williamsburg vs Bushwick");
  // A long one-line note under a row (like "No census median for …") never widens the list past the
  // panel, which cut off the last place's column (QA-191).
  const list = v.getByRole("list", { name: "Side by side" });
  const fits = await list.evaluate((ol) => {
    const sub = ol.querySelector("li span span:nth-child(2)");
    const p = document.createElement("p");
    p.className = sub?.className ?? "";
    p.textContent = "No census median for somewhere: ".repeat(12);
    ol.querySelector("li")!.appendChild(p);
    const panel = ol.closest("aside")!;
    return ol.querySelector("li")!.getBoundingClientRect().right <= panel.getBoundingClientRect().right + 1;
  });
  expect(fits).toBe(true);
});

test("'when's the cheapest time to rent in Astoria?' names the month, the gap and when to start looking", async ({
  page,
}) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("when's the cheapest time to rent in Astoria?");
  await commandLine(page).press("Enter");
  const v = page.getByRole("complementary", { name: "Dossier" }).getByRole("region", { name: "Cheapest time to rent" });
  await expect(v.getByRole("heading").first()).toHaveText(
    /^February is the cheapest month to rent in Astoria: asking rents in January and February run about 5% under July and August\.$/,
    { timeout: 30_000 },
  );
  await expect(v).toContainText("Look in October or November");
  await expect(v).toContainText("Source: StreetEasy");
  await readsClean(page, "when's the cheapest time to rent in Astoria?");
});

test("a building page's search box lists recent searches and the building's own example when focused", async ({ page }) => {
  await open(page, "/b/1009720001");
  const box = page.getByRole("searchbox", { name: /^Ask about / });
  await box.click();
  const list = page.getByRole("region", { name: "Search suggestions" });
  await expect(list).toBeVisible();
  // The building's own question leads the examples; picking it fills the box and sends nothing.
  await list.getByRole("option", { name: /How much sun does/ }).dispatchEvent("mousedown");
  await expect(box).toHaveValue(/^How much sun does .+ get\?$/);
  await expect(page).toHaveURL(/\/b\/1009720001/);
  await expect(list).toHaveCount(0);
});
