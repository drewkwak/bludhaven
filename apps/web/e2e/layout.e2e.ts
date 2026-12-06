import { expect, test, type Locator, type Page } from "@playwright/test";
import { mapReady, open } from "./helpers";

// Laptop widths. A 14-inch MacBook (1512 × 982) once pushed Flat/3D off the map footer: its readouts
// grew until they overlapped. Each width is checked with nothing selected and with a tract selected
// (the selection adds readouts).
const SIZES = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1512, height: 982 },
];
const STATES = [
  { name: "nothing selected", path: "/?explore=1" },
  { name: "a tract selected", path: "/?sel=tract:36047026900" },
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
          n.getAttribute("aria-label") ?? n.textContent.trim().slice(0, 40),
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
          `strip-${size.width}-${state.path === "/?explore=1" ? "home" : "sel"}.png`,
        );
      });

      test("the top bar fits, and no chip in it is cut off", async ({
        page,
      }) => {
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
        // Wait for the dossier itself, not its loading skeleton.
        await expect(side).toContainText(state.path === "/?explore=1" ? "New York City" : "Census tract 269");
        const sb = await side.boundingBox();
        expect(sb!.x + sb!.width).toBeLessThanOrEqual(size.width + 0.5);
        expect(sb!.y + sb!.height).toBeLessThanOrEqual(size.height + 0.5);
        expect(await clipped(side)).toEqual([]);
        // No screenshot here: the dossier's words change with the data, and the place pages already
        // compare them. The checks above are what keep the panel inside the window.
      });

      test("no side panel scrolls sideways", async ({ page }) => {
        await open(page, state.path);
        const side = page.getByRole("complementary", { name: "Dossier" });
        await expect(side).toContainText(state.path === "/?explore=1" ? "New York City" : "Census tract 269");
        // A long finding caveat once made the Brief, and so the whole dossier, wider than the window.
        // Whatever findings are published, their notes are made long here.
        await page.evaluate(() => {
          for (const n of document.querySelectorAll<HTMLElement>('[aria-label="Brief"] li div > span'))
            n.textContent = "Inspections follow complaints and city programs such as rat mitigation zones, not a survey of rats. ".repeat(3);
        });
        for (const panel of [side]) {
          if (!(await panel.isVisible())) continue;
          // scrollWidth counts content past the edge even where the panel hides it.
          const [sw, cw] = await panel.evaluate((el) => [el.scrollWidth, el.clientWidth]);
          expect(sw, "content wider than the panel").toBeLessThanOrEqual(cw + 1);
        }
      });
    });
  }
}

// At laptop widths the "City-wide this year" box once covered the home map, and the measure
// tabs wrapped under it. The tabs stay on one row at every laptop width, and nothing is drawn over
// the middle of the map.
for (const size of [...SIZES, { width: 1920, height: 1080 }]) {
  test(`the home map's measure tabs stay on one row at ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, "/");
    const tabs = page.getByRole("radiogroup", { name: "What the city shows" }).getByRole("radio");
    await expect(tabs.first()).toBeVisible();
    const tops = await tabs.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size, `tab tops ${tops.join(",")}`).toBe(1);
    const covered = await page.evaluate(() => {
      let stage = document.querySelector('[role="radiogroup"][aria-label="What the city shows"]');
      while (stage && !stage.querySelector("canvas")) stage = stage.parentElement;
      const canvas = stage?.querySelector("canvas");
      if (!canvas) return "no canvas";
      const r = canvas.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      // The map's own overlays (tabs, readout, key) are marked data-ui; none may sit on its middle.
      for (const n of stage!.querySelectorAll<HTMLElement>("[data-ui] *")) {
        const b = n.getBoundingClientRect();
        if (b.width && b.left <= x && x <= b.right && b.top <= y && y <= b.bottom)
          return n.getAttribute("aria-label") ?? n.textContent?.slice(0, 40) ?? n.tagName;
      }
      return "";
    });
    expect(covered).toBe("");
  });
}

test.describe("phone, 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  for (const [name, path] of [["the home page", "/"], ["the landing workspace", "/?explore=1"], ["a building page", "/b/1009720001"]] as const)
  test(`${name} doesn't scroll sideways`, async ({ page }) => {
    await open(page, path);
    await page.waitForTimeout(800);
    const wide = await page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      const out: string[] = [];
      for (const n of document.querySelectorAll<HTMLElement>("body *")) {
        const r = n.getBoundingClientRect();
        if (r.width && r.right > W + 1) {
          let hidden = false;
          for (let p: HTMLElement | null = n; p; p = p.parentElement) if (getComputedStyle(p).position === "fixed") hidden = true;
          for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === "hidden" || o === "clip" || o === "auto" || o === "scroll") { const pr = p.getBoundingClientRect(); if (pr.right <= W + 1) { hidden = true; break; } } }
          if (!hidden) out.push(`${n.tagName}.${(n.getAttribute("aria-label") ?? n.className.toString()).slice(0, 40)} → ${Math.round(r.right)} [${(n.textContent ?? "").slice(0, 30)}] in ${n.parentElement?.tagName}.${n.parentElement?.getAttribute("aria-label") ?? ""}`);
        }
      }
      return { sw: document.documentElement.scrollWidth, W, out: out.slice(0, 12) };
    });
    expect(wide.out, JSON.stringify(wide)).toEqual([]);
    expect(wide.sw).toBeLessThanOrEqual(wide.W);
  });

  test("swiping up on the peeking sheet opens it, so the Brief is reachable without Expand", async ({ page }) => {
    // QA re-test 5: the home page doesn't scroll, and the peeking sheet ignored swipes.
    await open(page, "/?explore=1");
    const sheet = page.getByRole("complementary", { name: "Dossier" });
    const expand = sheet.getByRole("button", { name: "Expand", exact: true });
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    const box = (await sheet.boundingBox())!;
    const x = box.x + box.width / 2, y = 844 - 60;
    await sheet.dispatchEvent("touchstart", { touches: [{ identifier: 1, clientX: x, clientY: y }] });
    await sheet.dispatchEvent("touchmove", { touches: [{ identifier: 1, clientX: x, clientY: y - 80 }] });
    await expect(sheet.getByRole("button", { name: "Collapse", exact: true })).toHaveAttribute("aria-expanded", "true");
  });

  test("pulled all the way up, the sheet reads as a layer over the map, and a tap above it lowers it", async ({ page }) => {
    // Fully up it once covered the screen in the page's own color, and only the grab line said it was a drawer.
    await open(page, "/?explore=1");
    const sheet = page.getByRole("complementary", { name: "Dossier" });
    await sheet.getByRole("button", { name: "Expand", exact: true }).click();
    await expect(sheet.getByRole("button", { name: "Collapse", exact: true })).toHaveAttribute("aria-expanded", "true");
    await page.waitForTimeout(500);
    const box = (await sheet.boundingBox())!;
    expect(box.y).toBeGreaterThan(844 * 0.2);
    const [bg, under] = await page.evaluate(() => [
      getComputedStyle(document.getElementById("dossier")!).backgroundColor,
      getComputedStyle(document.body).backgroundColor,
    ]);
    expect(bg).not.toBe(under);
    await page.mouse.click(195, box.y / 2);
    await expect(sheet.getByRole("button", { name: "Expand", exact: true })).toHaveAttribute("aria-expanded", "false");
  });

  test("the map gets most of the screen; the key starts short and opens with Key details", async ({ page }) => {
    await open(page, "/?explore=1");
    const map = (await page.getByRole("application").boundingBox())!;
    // Explore's three chip rows and a top bar with room around its touch row (60 px) leave the map
    // about 38% of the screen; the plain map view leaves it more.
    expect(map.height).toBeGreaterThan(844 * 0.38);
    await expect(page.getByRole("button", { name: "Play years" })).toBeHidden();
    await page.getByRole("button", { name: "Key details" }).click();
    await expect(page.getByRole("button", { name: "Play years" })).toBeVisible();
    await page.getByRole("button", { name: "Less" }).click();
    await expect(page.getByRole("button", { name: "Play years" })).toBeHidden();
  });

  test("the key's play controls sit above the peeking sheet, not under it (QA-216)", async ({ page }) => {
    await open(page, "/?explore=1");
    await page.getByRole("button", { name: "Key details" }).click();
    const play = (await page.getByRole("button", { name: "Play years" }).boundingBox())!;
    const sheet = (await page.getByRole("complementary", { name: "Dossier" }).boundingBox())!;
    expect(play.y + play.height).toBeLessThanOrEqual(sheet.y);
  });

  test("the compare page has ← Back, and its header stays on the screen (QA-217)", async ({ page }) => {
    await open(page, "/b/1009720001");
    await page.evaluate(() => location.assign("/compare?e=lot:1009720001&at=flood&m=home"));
    const back = page.getByRole("button", { name: "Back one step" });
    await expect(back).toBeVisible();
    const W = await page.evaluate(() => document.documentElement.clientWidth);
    for (const el of [back, page.getByRole("link", { name: "Search the city" }), page.getByRole("heading", { level: 1 })]) {
      const r = (await el.boundingBox())!;
      expect(r.x + r.width).toBeLessThanOrEqual(W);
    }
    await back.click();
    await expect(page).toHaveURL(/\/b\/1009720001/);
  });

  test("a building page's column fits the phone", async ({ page }) => {
    // QA-39: the page grid's implicit column grew to its widest child, so the lede, the actions and
    // the report card's answers ran off the right edge inside a panel that hid them.
    await open(page, "/b/1009720001");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const W = await page.evaluate(() => document.documentElement.clientWidth);
    for (const el of [page.getByRole("heading", { level: 1 }), page.getByRole("link", { name: "Compare with another home" })]) {
      const r = await el.boundingBox();
      expect(r!.x + r!.width).toBeLessThanOrEqual(W);
    }
  });
});

// The workspace header once kept the logo in a column as wide as the side pane, leaving a wide gap
// before the search box, while the question chips and the data date were cut off. The search box
// starts right after the logo, and no visible text in the header is clipped at laptop widths.
for (const width of [1150, 1280, 1440, 1920]) {
  test(`the workspace header wastes no room and cuts no text at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "/?explore=1");
    const box = page.getByRole("search").first();
    await expect(box).toBeVisible();
    const { gap, cut } = await page.evaluate(() => {
      const form = document.querySelector('[role="search"]')!;
      const header = form.closest('[role="banner"], header')!;
      const logo = header.querySelector('a[href$="/"] svg')!.getBoundingClientRect();
      // The search well is the form's parent, which holds the box and its chips.
      const well = form.parentElement!.getBoundingClientRect();
      const cut = [...header.querySelectorAll<HTMLElement>("*")]
        .filter((e) => {
          if (e.children.length || !e.textContent?.trim()) return false;
          const st = getComputedStyle(e);
          // Screen-reader-only text is 1 px wide on purpose.
          if (e.getBoundingClientRect().width <= 1 || st.overflow === "visible") return false;
          return e.scrollWidth > e.clientWidth + 1;
        })
        .map((e) => e.textContent.trim().slice(0, 40));
      return { gap: Math.round(well.left - logo.right), cut };
    });
    expect(gap, "logo to search box").toBeLessThanOrEqual(18);
    expect(cut).toEqual([]);
  });
}

// The logo once sat 8 to 16 px apart between the home page, the map and the report pages, so it jumped
// on every move between them. It sits in the same place on every page, on a laptop and on a phone.
const LOGO_PAGES = ["/", "/?explore=1", "/b/1009720001", "/places", "/catalog", "/privacy", "/compare", "/findings", "/donate", "/benefits", "/restaurant-grades"];
for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`the logo sits in the same place on every page at ${size.width} px`, async ({ page }) => {
    // Eleven pages in one test (the check compares them), each waiting for the network to settle on a
    // CI runner drawing the map in software: 60 s ran out at 1440 px. Ten seconds a page.
    test.setTimeout(LOGO_PAGES.length * 10_000);
    await page.setViewportSize(size);
    const at: Record<string, string> = {};
    for (const path of LOGO_PAGES) {
      await open(page, path);
      // The logo is the first Pier mark on the page (on the home page it isn't a link: it is already home).
      const logo = page.getByRole("img", { name: "Pier", exact: true }).first();
      await expect(logo).toBeVisible();
      const b = (await logo.boundingBox())!;
      at[path] = [b.x, b.y, b.width, b.height].map((n) => Math.round(n)).join(",");
    }
    expect(new Set(Object.values(at)).size, JSON.stringify(at)).toBe(1);
  });
}

// The map's top bar keeps Donate and Share in view and puts the rest (the other language, light or
// dark mode, Privacy) behind one ⋯ button, so the search box keeps the room. The list opens from the
// keyboard, Escape closes it and gives focus back, and on a phone the button sits inside the bar.
for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`the ⋯ menu in the map's top bar opens and closes from the keyboard at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, "/?explore=1");
    const more = page.getByRole("button", { name: "More", exact: true }).filter({ visible: true });
    await expect(more).toHaveCount(1);
    const b = (await more.boundingBox())!;
    expect(b.y, "inside the top of the screen").toBeGreaterThanOrEqual(0);
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("link", { name: "Español" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Privacy" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Light|Dark) mode$/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(more).toBeFocused();
    await expect(page.getByRole("link", { name: "Privacy" })).toHaveCount(0);
  });
}

// The legend's "What is this number?" once wrapped to three lines inside its pill on laptop widths,
// over the color key's "none" swatch. It stays one line, or becomes the round "?" alone, and never
// overlaps the color key.
for (const width of [900, 1024, 1280, 1440, 1920]) {
  test(`the legend's help button stays one line and clear of the color key at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await open(page, "/?explore=1");
    const help = page.getByRole("button", { name: "What is this number?" });
    await expect(help).toBeVisible();
    const b = (await help.boundingBox())!;
    expect(b.height, "one line").toBeLessThanOrEqual(32);
    const ramp = (await page.getByLabel(/^Classes|^Clases/).first().boundingBox()) ?? null;
    if (ramp) expect(b.x, "right of the color key").toBeGreaterThanOrEqual(ramp.x + ramp.width);
  });
}

// A pill is only ever one line. "+ Add a measure to <a long neighborhood name>" once wrapped to two
// inside its pill on a place's panel, which the map-only check above never opened. Every pill on the
// map, a place with a measure, a place with rent, a building page, compare and places is one line,
// on laptops and on a phone. The place is the longest neighborhood name in the fixture.
const PILL_PAGES = ["/?explore=1", "/?explore=1&focus=nta:MN0191&layers=bedbugs,boro", "/?explore=1&focus=nta:MN0191", "/?explore=1&focus=nta:BK0301&layers=bedbugs,boro", "/b/1009720001", "/compare", "/places"];
// One test per page and size: seven pages at 1920 px in one test, each waiting for the network to
// settle on a CI runner drawing the map in software, ran into the 60 s test timeout.
for (const size of [{ width: 900, height: 850 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }])
  for (const path of PILL_PAGES)
    test(`no pill wraps to a second line at ${size.width} px on ${path}`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page, path);
      // Lazy panels (Add a measure, the answer) settle after the first paint.
      await page.waitForTimeout(800);
      const tall = await page.evaluate(() => {
        const one = 46;
        return [...document.querySelectorAll<HTMLElement>("body *")]
          .filter((e) => {
            const st = getComputedStyle(e);
            const r = e.getBoundingClientRect();
            if (!r.width || st.visibility === "hidden" || parseFloat(st.borderTopLeftRadius) < 100) return false;
            // A round icon is as tall as it is wide; a pill is wider than tall, one line high.
            return r.height > one && r.width > r.height;
          })
          .map((e) => `${e.textContent?.trim().slice(0, 40)} (${Math.round(e.getBoundingClientRect().height)} px)`);
      });
      expect(tall).toEqual([]);
    });

// On a phone a page's top bar once squeezed its search box beside a cut-off breadcrumb ("Business…",
// "Search th"). The bar is the logo, the search box and the theme switch; the box takes nearly
// half the screen, its hint fits whole, and nothing in the bar or the line under it is cut off.
const PHONE_BAR_PAGES = ["/biz/90000001", "/b/1009720001", "/n/BK0301", "/t/36047026900", "/z/10001", "/places"];
for (const width of [390, 360]) {
  test(`a page's top bar on a ${width} px phone gives the search box the room and cuts nothing`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const bad: string[] = [];
    for (const path of PHONE_BAR_PAGES) {
      await open(page, path);
      const form = page.getByRole("banner").getByRole("search");
      await expect(form).toBeVisible();
      bad.push(
        ...(await page.evaluate(
          ({ path, width }) => {
            const out: string[] = [];
            const form = document.querySelector<HTMLElement>('header [role="search"]')!;
            // The box people see is the form's well (the form inside it holds the input and its buttons).
            const well = form.parentElement;
            const box = !well || well.tagName === "HEADER" ? form : well;
            if (box.getBoundingClientRect().width < width * 0.45) out.push(`${path}: search box ${Math.round(box.getBoundingClientRect().width)} px`);
            const input = form.querySelector("input")!;
            const st = getComputedStyle(input);
            const c = document.createElement("canvas").getContext("2d")!;
            c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
            if (c.measureText(input.placeholder).width > input.clientWidth) out.push(`${path}: hint "${input.placeholder}" cut off`);
            const bar = form.closest("header")!;
            for (const e of [...bar.querySelectorAll<HTMLElement>("*"), ...(bar.nextElementSibling?.tagName === "NAV" ? bar.nextElementSibling.querySelectorAll<HTMLElement>("*") : [])]) {
              if (e.children.length || !e.textContent?.trim()) continue;
              const es = getComputedStyle(e);
              if (e.getBoundingClientRect().width <= 1 || es.overflow === "visible") continue;
              if (e.scrollWidth > e.clientWidth + 1) out.push(`${path}: "${e.textContent.trim().slice(0, 30)}" cut off`);
            }
            return out;
          },
          { path, width },
        )),
      );
    }
    expect(bad).toEqual([]);
  });
}
