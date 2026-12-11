// The first things a new visitor types: the examples under the command line, an address inside a
// sentence, Enter before the suggestions arrive, and a ZIP code alone.
import { expect, test, type Locator } from "@playwright/test";
import { commandLine, hydrated, offline, open, openGroup } from "./helpers";

const guideBox = (guide: Locator) => guide.getByLabel("Type an address, a place or a question");

test("the empty command line shows working examples, each saying what it opens", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).focus();
  const list = page.getByRole("listbox", { name: "Examples" });
  await expect(list).toBeVisible();
  // One example per kind, six rows at most (fewer without the help dataset), then the pages.
  const n = await list.getByRole("group", { name: "Try" }).getByRole("option").count();
  expect(n).toBeGreaterThanOrEqual(4);
  expect(n).toBeLessThanOrEqual(6);
  await expect(list.getByRole("group", { name: "Pages" }).getByRole("option", { name: "Compare homes" })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("examples.png") });
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  // The down arrow opens it again, and so does emptying the box after typing.
  await page.keyboard.press("ArrowDown");
  await expect(list).toBeVisible();
  await commandLine(page).fill("r");
  await expect(list).toBeHidden();
  await commandLine(page).fill("");
  await expect(list).toBeVisible();
});

test("an example fills the box on Enter, and the next Enter sends it", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).focus();
  // The arrows wrap: up from the first row is the last page, and back down is the first row again.
  const list = page.getByRole("listbox", { name: "Examples" });
  await page.keyboard.press("ArrowUp");
  await expect(list.getByRole("group", { name: "Pages" }).getByRole("option", { selected: true })).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  // The comparison is the fifth example.
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(commandLine(page)).toHaveValue("Williamsburg vs Bushwick");
  await expect(page).toHaveURL(/explore=1$/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=Williamsburg/);
});

test("every row of the examples fits inside the list and the screen, whole", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bh-recent", JSON.stringify(["is 1 Stuyvesant Oval a good building to rent in, and how much sun does it get in winter?"])));
  for (const [w, h] of [[390, 700], [1024, 700], [1440, 900]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await open(page, "/?explore=1");
    await commandLine(page).focus();
    const list = page.getByRole("listbox", { name: "Examples" });
    await expect(list).toBeVisible();
    const bad = await list.evaluate((el) => {
      const pane = el.parentElement!.getBoundingClientRect();
      const out: string[] = [];
      if (pane.left < 0 || pane.right > innerWidth) out.push(`pane ${pane.left}-${pane.right} of ${innerWidth}`);
      for (const e of el.parentElement!.querySelectorAll<HTMLElement>("[role=option] span, a")) {
        const r = e.getBoundingClientRect();
        // Not drawn at this width (the pages on a phone).
        if (!r.width && !r.height) continue;
        if (r.right > pane.right + 1 || r.left < pane.left - 1) out.push(`${e.textContent} spills`);
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === "hidden") out.push(`${e.textContent} cut`);
      }
      return out;
    });
    expect(bad, `${w}×${h}`).toEqual([]);
  }
});

test("a recent search runs again, and × forgets it", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("bh-recent", JSON.stringify(["Astoria", "rats in Bushwick"])); } });
  await open(page, "/?explore=1");
  await commandLine(page).focus();
  const list = page.getByRole("listbox", { name: "Examples" });
  const recent = list.getByRole("group", { name: "Recent" });
  await expect(recent.getByRole("option")).toHaveText(["Astoria", "rats in Bushwick"]);
  // An example already in the recent searches is not offered twice.
  await expect(list.getByRole("option", { name: /^Astoria/ })).toHaveCount(1);
  await recent.locator('[data-remove="rats in Bushwick"]').dispatchEvent("mousedown");
  await expect(recent.getByRole("option")).toHaveText(["Astoria"]);
  // Nothing is chosen on opening: Enter on the empty box runs nothing.
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/explore=1$/);
  // The box is empty, so Delete forgets the chosen recent search.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Delete");
  await expect(list.getByRole("group", { name: "Recent" })).toHaveCount(0);
});

test("a ZIP code alone opens its page", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).fill("10001");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/\/z\/10001$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ZIP 10001");
});

test("an address inside a question opens its building", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).fill("is 1 Stuyvesant Oval a good building to rent in?");
  await commandLine(page).press("Enter");
  // A judgment question answers with a verdict first (QA-74), then the evidence and the building's page.
  const verdict = page.getByRole("region", { name: "Is it a good building to rent in" });
  await expect(verdict.getByRole("heading", { level: 2 })).toHaveText(/^(Mostly yes|Mixed|Think twice|Hard to say): /, { timeout: 30_000 });
  await expect(verdict.getByRole("heading", { level: 2 })).not.toContainText(/NaN|undefined|HPD/);
  // The chips and the legend are about the building, not citywide rent (QA-86).
  const chips = page.getByRole("group", { name: "The question, as chips" });
  await expect(chips).toContainText("building records");
  await expect(chips).toContainText("1 Stuyvesant Oval, Manhattan");
  await expect(chips).not.toContainText(/rent change|all five boroughs/);
  await expect(page.getByRole("region", { name: "Legend and timeline" })).toContainText("Verdict:");
  await verdict.getByRole("link", { name: /Every record for/ }).click();
  await expect(page).toHaveURL(/\/b\/1009720001\?a=1\+Stuyvesant\+Oval/);
});

test("a sunlight question opens the building's sun view on the shortest day", async ({ page }) => {
  await open(page, "/?explore=1");
  // The search box says it can answer this before anyone asks.
  await expect(commandLine(page)).toHaveAttribute("placeholder", /sunlight/);
  await commandLine(page).fill("how much sun does 1 Stuyvesant Oval get?");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/\/b\/1009720001.*#sunlight$/);
  await expect(page.getByRole("button", { name: "Sunlight", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Dec 21" })).toHaveAttribute("aria-pressed", "true");
});

test("Enter on an address before the suggestions arrive still opens it", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).fill("1 Stuyvesant Oval");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/\/b\/1009720001/);
});

test("Enter on an address after the suggestions arrive opens the highlighted one (QA-125)", async ({ page }) => {
  await open(page, "/?explore=1");
  await commandLine(page).fill("1 Stuyvesant Oval");
  await expect(page.getByRole("option", { name: /1 Stuyvesant Oval/i }).first()).toBeVisible({ timeout: 15_000 });
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/\/b\/1009720001/, { timeout: 15_000 });
});

test("a first visit opens on the guide: one open box, asked exactly as typed (ADR 0027)", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await expect(guide).toBeVisible();
  // The workspace's controls stay out of the way until asked for.
  await expect(commandLine(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Table" })).toBeHidden();
  await page.screenshot({ path: "test-results/home-guide.png" });
  // A tap on an example only fills the box, ready to edit; the button sends it.
  await guide.getByRole("button", { name: /^Is Bushwick safe\?/ }).click();
  await expect(guideBox(guide)).toHaveValue(/Is Bushwick safe\?/i);
  await expect(guideBox(guide)).toBeFocused();
  await expect(page).not.toHaveURL(/q=/);
  await guide.getByRole("button", { name: /Get the answer/ }).click();
  await expect(page).toHaveURL(/q=Is\+Bushwick\+safe/);
  await expect(guide).toBeHidden();
  await expect(commandLine(page)).toHaveValue(/Is Bushwick safe\?/i);
});

test("a question from the guide opens as the answer on its own; Explore the data opens the workspace (ADR 0029)", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await guideBox(guide).fill("is Bushwick safe");
  await guide.getByRole("button", { name: /Get the answer/ }).click();
  await expect(page).toHaveURL(/simple=1/);
  const bar = page.getByRole("navigation", { name: "This answer" });
  await expect(bar).toBeVisible();
  // No sidebar, no chips, no timeline: the command line, the map and the answer.
  await expect(page.getByRole("navigation", { name: "Layers" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "The question, as chips" })).toHaveCount(0);
  await expect(commandLine(page)).toBeVisible();
  // A second question keeps the simple view.
  await commandLine(page).fill("rent in astoria");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/q=rent\+in\+astoria/);
  await expect(page).toHaveURL(/simple=1/);
  await bar.getByRole("button", { name: "Explore the data" }).click();
  await expect(page).toHaveURL(/explore=1/);
  await expect(page).not.toHaveURL(/simple=1/);
  await expect(page.getByRole("group", { name: "The question, as chips" })).toBeVisible();
});

test("Enter on the empty box asks for something to type instead of answering an example (QA-107)", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await guideBox(guide).press("Enter");
  await expect(guide).toContainText("Type one first");
  await expect(page).not.toHaveURL(/q=/);
  await expect(guideBox(guide)).toBeFocused();
});

test("the sunlight example opens the building's sunlight on its own, with everything else one link away (QA-116, QA-118)", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await guide.getByRole("button", { name: /^How much sun does/ }).click();
  await guide.getByRole("button", { name: /Get the answer/ }).click();
  await expect(page).toHaveURL(/\/b\/1009720001\?.*simple=1.*#sunlight$/);
  await expect(page.getByRole("button", { name: "Sunlight", exact: true })).toHaveAttribute("aria-pressed", "true");
  // The address asked stays in the page's link once the home view behind it has settled: it names the page.
  await expect(page).toHaveURL(/[?&]a=1\+Stuyvesant\+Oval\b/);
  await expect(page).not.toHaveURL(/[?&]z=/);
  await expect(page.locator("#sunlight")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Connected records" })).toHaveCount(0);
  await expect(page.locator("#card")).toHaveCount(0);
  await page.getByRole("navigation", { name: "This answer" }).getByRole("link", { name: "Everything about this building" }).click();
  await expect(page).not.toHaveURL(/simple=1/);
  await openGroup(page, "Building");
  await expect(page.locator("#card")).toBeVisible();
});

test("an address typed in the guide opens that home's report", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await guideBox(guide).fill("1 Stuyvesant Oval");
  await guideBox(guide).press("Enter");
  await expect(page).toHaveURL(/\/b\/1009720001\?.*#home-report$/);
});

test("Explore the data opens the full workspace", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("button", { name: "Explore the data" }).click();
  await expect(page).toHaveURL(/explore=1/);
  // A first-timer starts on rent in dollars, not its change after inflation with margins of error.
  await expect(page).toHaveURL(/lens=amount/);
  await expect(commandLine(page)).toBeVisible();
  await expect(page.getByRole("region", { name: "New here" })).toContainText("Every public record about a New York City place");
});

test("a returning visitor finds their recent searches on the home page and in the search box", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bh-recent", JSON.stringify(["rats in Bushwick"])));
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await expect(guide.getByRole("group", { name: "Recent on this device" })).toContainText("rats in Bushwick");
  // Each search can be dropped from the list; with none left the list goes away.
  await guide.getByRole("button", { name: "Remove rats in Bushwick" }).click();
  await expect(guide.getByRole("group", { name: "Recent on this device" })).toHaveCount(0);
  await open(page, "/?explore=1");
  // The workspace has no sidebar until Layers is asked for.
  await expect(page.getByRole("navigation", { name: "Layers" })).toHaveCount(0);
  await commandLine(page).focus();
  await expect(page.getByRole("listbox", { name: "Examples" }).getByRole("group", { name: "Recent" }).getByRole("option").first()).toHaveText("rats in Bushwick");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("a building verdict opens the sheet on it, above the fold (QA-86)", async ({ page }) => {
    await open(page, "/?explore=1");
    await commandLine(page).fill("is 1 Stuyvesant Oval a good building to rent in?");
    await commandLine(page).press("Enter");
    const h = page.getByRole("region", { name: "Is it a good building to rent in" }).getByRole("heading", { level: 2 });
    await expect(h).toHaveText(/^(Mostly yes|Mixed|Think twice|Hard to say): /, { timeout: 30_000 });
    await expect.poll(async () => (await h.boundingBox())?.y ?? 9999).toBeLessThan(400);
  });
  test("a building page's search box is thumb-sized, doesn't zoom the page, and shows no ⌘K", async ({ page }) => {
    await open(page, "/b/1009720001");
    const box = page.getByRole("searchbox", { name: /^Ask about / });
    const [size, height] = await box.evaluate((e) => [getComputedStyle(e).fontSize, e.closest("form")!.getBoundingClientRect().height]);
    expect(size).toBe("16px");
    expect(height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole("search").getByText("⌘K")).toBeHidden();
  });
  test("the map key starts short and folds under 'What is this number?', so the answer comes up sooner", async ({ page }) => {
    await open(page, "/?layers=rent,boro&lens=amount&simple=1&q=rent");
    const legend = page.getByRole("region", { name: "Legend and timeline" });
    await legend.getByRole("button", { name: "Key details" }).click();
    const about = legend.getByRole("button", { name: "What is this number?" });
    await expect(about).toBeVisible({ timeout: 30_000 });
    await expect(legend.getByLabel("Also on the map")).toBeHidden();
    await about.click();
    await expect(legend.getByLabel("Also on the map")).toBeVisible();
  });
  test("a long recent search stays on the screen, cut short instead of running off it", async ({ page }) => {
    const long = "which neighborhoods have the most rat complaints per resident across all five boroughs";
    await page.addInitScript((q) => localStorage.setItem("bh-recent", JSON.stringify([q])), long);
    await open(page, "/");
    const chip = page.getByRole("group", { name: "Recent on this device" }).getByRole("button", { name: long, exact: true });
    await expect(chip).toBeVisible();
    const box = await chip.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 9999)).toBeLessThanOrEqual(390);
  });
  test("a place question from the guide opens with its answer above Add a measure", async ({ page }) => {
    await open(page, "/");
    const guide = page.getByRole("region", { name: "Start here" });
    await guideBox(guide).fill("noise complaints in Bushwick");
    await guideBox(guide).press("Enter");
    const add = page.getByRole("region", { name: "Add a measure" });
    await expect(add).toHaveCount(1, { timeout: 30_000 });
    // The answer follows the answer's own links at once; Add a measure comes after it.
    const next = await page.getByRole("navigation", { name: "This answer" }).evaluate((n) => n.nextElementSibling?.getAttribute("aria-label") ?? "");
    expect(next).not.toBe("Add a measure");
  });
});

test("Back from a question typed on a building page returns to that building", async ({ page }) => {
  await open(page, "/b/1009720001");
  const box = page.getByRole("searchbox", { name: /^Ask about / });
  await box.fill("noise complaints in Bushwick");
  await box.press("Enter");
  await expect(page).toHaveURL(/q=noise/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Back one step" }).first().click();
  await expect(page).toHaveURL(/\/b\/1009720001/, { timeout: 30_000 });
});

test("a shared link with a map position opens the map there, not the guide", async ({ page }) => {
  await open(page, "/?z=15.00/40.7318/-73.9772");
  await expect(page.getByRole("application", { name: /Map of New York City/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Start here" })).toHaveCount(0);
  await expect(page).toHaveURL(/z=15/);
});

test("← Back takes one step back: from an answer to the guide it was asked from", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await guideBox(guide).fill("is Bushwick safe");
  await guideBox(guide).press("Enter");
  await expect(page).toHaveURL(/q=is\+Bushwick\+safe/);
  // Back sits with the answer, not in the top bar by the name and Layers.
  await expect(page.getByRole("banner").getByRole("button", { name: "Back one step" })).toHaveCount(0);
  await page.getByRole("navigation", { name: "This answer" }).getByRole("button", { name: "Back one step" }).click();
  await expect(page.getByRole("region", { name: "Start here" })).toBeVisible();
  await expect(page).not.toHaveURL(/q=/);
});

test("a measure typed in the guide opens it as typed (noise complaints)", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  await guideBox(guide).fill("noise complaints");
  await guideBox(guide).press("Enter");
  await expect(page).toHaveURL(/layers=311/);
});

test("the browser's Back to the home page opens the guide, even with the map moved (QA-150)", async ({ page }) => {
  // This tab showed the guide at this URL before (its map moves wrote z): Back or a reload is not a shared link.
  await page.addInitScript(() => sessionStorage.setItem("bh-guide-at", "?z=10.20%2F40.7000%2F-73.9400"));
  await open(page, "/?z=10.20%2F40.7000%2F-73.9400");
  await expect(page.getByRole("region", { name: "Start here" })).toBeVisible();
});

test("the guide at a zoomed-in URL still shows the city view and its tabs, not a blank map", async ({ page }) => {
  // The city view is drawn from the map picture (zoom 9 to 11); a position past that is set aside.
  await page.addInitScript(() => sessionStorage.setItem("bh-guide-at", "?z=12.10%2F40.6958%2F-73.9747"));
  await open(page, "/?z=12.10%2F40.6958%2F-73.9747");
  await expect(page.getByRole("region", { name: "Start here" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "What the city shows" })).toBeVisible();
});

test("an old changelog link lands on the start page", async ({ page }) => {
  await page.goto("/changelog");
  await expect(page).toHaveURL(/\/$/);
});

test("a note about the typed words sits under the start box and pushes the button down", async ({ page }) => {
  await open(page, "/");
  const guide = page.getByRole("region", { name: "Start here" });
  const box = guideBox(guide);
  await box.fill("32321");
  await box.press("Enter");
  const note = guide.getByRole("status").filter({ hasText: "isn't a New York City ZIP code" });
  await expect(note).toBeVisible();
  const go = guide.getByRole("button", { name: /Get the answer/ });
  const [n, g] = [await note.boundingBox(), await go.boundingBox()];
  expect(n!.y + n!.height).toBeLessThanOrEqual(g!.y);
  await page.screenshot({ path: test.info().outputPath("zip-note.png") });
  await box.fill("3232");
  await expect(note).toBeHidden();
});

for (const [w, h] of [[1024, 600], [1024, 420], [1280, 640], [390, 844], [320, 568]] as const) {
  test(`the start page footer sits below the examples, never over them, at ${w}×${h} (QA-352)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, "/");
    const guide = page.getByRole("region", { name: "Start here" });
    const examples = guide.getByRole("group", { name: "Or start from an example" });
    const footer = guide.locator("dl").last();
    await footer.scrollIntoViewIfNeeded();
    // On a laptop the recent searches and examples scroll in their own box and the footer (with Donate)
    // stays in view; a phone scrolls the page. Either way the list's visible box ends above the footer.
    const list = (await examples.evaluate((e) => {
      let box: Element | null = e;
      // The nearest scrolling box inside the pane: the lists' own box on a laptop, none on a phone.
      while (box && getComputedStyle(box).overflowY === "visible" && box.tagName !== "SECTION") box = box.parentElement;
      if (box?.tagName === "SECTION") box = null;
      const r = (box ?? e).getBoundingClientRect();
      return { y: r.y, height: r.height };
    }));
    const foot = (await footer.boundingBox())!;
    expect(list.y + list.height).toBeLessThanOrEqual(foot.y + 1);
    // With room for the lists' minimum, the footer is on screen without scrolling the pane.
    if (w > 900 && h >= 600) expect(foot.y + foot.height).toBeLessThanOrEqual(h + 1);
    // Every example is whole: none is cut off inside a scrolling box.
    for (const b of await examples.getByRole("button").all()) {
      await b.scrollIntoViewIfNeeded();
      const r = (await b.boundingBox())!;
      const top = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("button")?.textContent ?? "", [r.x + r.width / 2, r.y + r.height / 2]);
      expect(top).toBe(await b.textContent());
    }
  });
}

test("words typed before the page finishes loading stay in the box", async ({ page }) => {
  await offline(page);
  // Hold the scripts back, as a slow phone connection does, while the server's page is already shown.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/\.m?js(\?|$)/, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto("/", { waitUntil: "commit" });
  const box = guideBox(page.getByRole("region", { name: "Start here" }));
  await box.fill("rats in Bushwick");
  release();
  await hydrated(page);
  await expect(box).toHaveValue("rats in Bushwick");
  await box.press("Enter");
  await expect(page).toHaveURL(/q=rats\+in\+Bushwick/);
});
