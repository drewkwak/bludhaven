// How long a person waits after each thing they do: for every step of a set of journeys (open a tab,
// follow a link, turn on a map layer, answer a question), the time from the press to the first
// visible change ("ack": anything in the page's body changes) and to the content the step was for
// ("ready"), and whether the press reloaded the whole document. Runs on a throttled phone (the
// Lighthouse mobile profile, as scripts/perf/phone.ts) and on an unthrottled desktop that rests the
// pointer on a link before clicking it, as people do.
//
//   bun scripts/perf/waits.ts <origin> [<origin2>] [--runs N] [--only journey] [--form phone|desktop]
//
// With two origins (staging, then a pull request's preview) each step prints both, side by side.
// Reports only; fails nothing.
import { readdirSync, readFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";

const args = process.argv.slice(2);
const arg = (k: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const origins = args
  .filter((a, i) => /^https?:\/\//.test(a) && !args[i - 1]?.startsWith("--"))
  .map((o) => o.replace(/\/$/, ""));
const RUNS = Number(arg("--runs") ?? 3);
const ONLY = arg("--only");
const FORMS = (arg("--form") ? [arg("--form")!] : ["phone", "desktop"]) as Form[];
if (!origins.length) {
  console.log(
    "usage: bun scripts/perf/waits.ts <origin> [<origin2>] [--runs N] [--only journey] [--form phone|desktop]",
  );
  process.exit(2);
}

type Form = "phone" | "desktop";
const PHONE = { width: 412, height: 823, dpr: 1.75, cpu: 4, rttMs: 150, downKbps: 1638.4, upKbps: 750 };
const UA_PHONE =
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse PierInternal";

// In every document, before the page's own code: the time of the last press (kept across a reload in
// sessionStorage, so a press that reloads the page is still timed from the press) and the first
// change to the body after it.
const PROBE = () => {
  const w: { t0: number; ack: number | null; inp: number; path: string; h1: string } = {
    t0: Number(sessionStorage.getItem("__t0")) || 0,
    ack: null,
    inp: 0,
    path: sessionStorage.getItem("__path") ?? "",
    h1: sessionStorage.getItem("__h1") ?? "",
  };
  (window as unknown as { __w: typeof w }).__w = w;
  const now = () => performance.timeOrigin + performance.now();
  // The page as it was at the press, so a step can wait for the next one: another path and title.
  const press = () => {
    w.t0 = now();
    w.ack = null;
    w.inp = 0;
    w.path = location.pathname;
    w.h1 = document.querySelector("h1")?.textContent ?? "";
    sessionStorage.setItem("__t0", String(w.t0));
    sessionStorage.setItem("__path", w.path);
    sessionStorage.setItem("__h1", w.h1);
  };
  (window as unknown as { __press: () => void }).__press = press;
  for (const e of ["pointerdown", "touchstart", "keydown"])
    addEventListener(e, press, { capture: true, passive: true });
  // The press's own event timing: input delay, handlers and the next frame (what INP counts).
  new PerformanceObserver((l) => {
    for (const e of l.getEntries() as (PerformanceEntry & { interactionId?: number })[])
      if (e.interactionId && performance.timeOrigin + e.startTime >= w.t0 - 50) w.inp = Math.max(w.inp, e.duration);
  }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  // A reloaded document's first paint is its first change.
  if (w.t0) addEventListener("DOMContentLoaded", () => (w.ack ??= now()));
  new MutationObserver((l) => {
    if (!w.t0 || w.ack != null) return;
    for (const m of l) {
      const n = m.target instanceof Element ? m.target : m.target.parentElement;
      if (n && !n.closest("head")) {
        w.ack = now();
        return;
      }
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
};

interface Step {
  name: string;
  /** Only on a phone (the sheet's own controls). */
  phoneOnly?: boolean;
  act: (p: Page, form: Form) => Promise<void>;
  /** True once the step's content is on screen; runs in the page. A function is sent as its source,
   * so it must stand alone; a string is an expression, for checks built from values here. */
  ready: (() => boolean) | string;
}
interface Journey {
  name: string;
  path: string;
  steps: Step[];
}

/** Press a control the way the form does: a tap on a phone; on desktop, rest on it first. */
async function press(p: Page, form: Form, loc: ReturnType<Page["locator"]>) {
  await probe(p);
  const one = loc.filter({ visible: true }).first();
  // A control that isn't on the page fails here, in 3 seconds, rather than at the 5-second evaluate.
  await one.waitFor({ timeout: 3000 });
  // To the middle of its scroller, clear of sticky headers and bars at the edges.
  // Then the middle of its first line box: a control that wraps onto two lines (a link in running
  // text) is pressed where its words start, as a finger would, not at the middle of its bounding box.
  const at = await one.evaluate(
    (e) => {
      e.scrollIntoView({ block: "center" });
      const r = e.getClientRects()[0] ?? e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    undefined,
    { timeout: 5000 },
  );
  if (form === "phone") return p.touchscreen.tap(at.x, at.y);
  await p.mouse.move(at.x, at.y);
  await p.waitForTimeout(300);
  await p.mouse.down();
  await p.mouse.up();
}

// What "ready" means, checked in the page: expressions built from values here, or functions sent as their source.
/** Another page is showing: the path and its title both changed since the press. */
const newPage = (prefix: string) =>
  `(() => { const w = window.__w; return location.pathname.replace(/^\\/es(?=\\/)/, "").startsWith(${JSON.stringify(prefix)}) && location.pathname !== w.path && !!document.querySelector("h1") && document.querySelector("h1").textContent !== w.h1; })()`;
/** Back on the page before: the path and title changed back. */
const backAgain = () => {
  const w = (window as unknown as { __w: { path: string; h1: string } }).__w;
  return location.pathname !== w.path && !!document.querySelector("h1") && document.querySelector("h1")!.textContent !== w.h1;
};
/** A toggle is on, and nothing was fetched for 300 ms after the last thing that arrived. */
const onAndSettled = (name: string) =>
  `(() => { const b = [...document.querySelectorAll("button[aria-pressed]")].find((x) => x.textContent.trim().startsWith(${JSON.stringify(name)}));
     if (b?.getAttribute("aria-pressed") !== "true") return false;
     const t0 = window.__w.t0 - performance.timeOrigin;
     const got = performance.getEntriesByType("resource").filter((e) => e.startTime >= t0);
     const last = Math.max(t0, ...got.map((e) => e.responseEnd));
     return performance.now() - last > 300; })()`;
const tabOn = (name: string) =>
  `(() => { return [...document.querySelectorAll("[role=tab][aria-selected=true]")].some((t) => t.textContent.trim().startsWith(${JSON.stringify(name)})); })()`;
/** The phone's sheet is all the way up and has stopped moving. */
const sheetUp = () => {
  const d = document.getElementById("dossier");
  return !!d && getComputedStyle(d).transform === "none" && !d.getAnimations().length;
};

/** The probe on the page now. The init script adds it to each new document, but a document the browser
 * restores (Back from a reload) or one that loaded while a step was failing can be without it. */
const probe = (p: Page) => p.evaluate(`window.__press || (${PROBE.toString()})()`);

/** A Back press: the probe's press time is set here, since no event reaches the page. */
const back = async (p: Page) => {
  await probe(p);
  await p.evaluate("window.__press()");
  await p.goBack({ waitUntil: "commit" });
};
/** Places linked from a building page's "Where this is" line: the neighborhood, then the tract. */
const headerPlace = 'nav a[href*="/n/"], nav a[href*="/t/"]';

/** Paths default to the published data; `--fixture` uses the e2e fixture's places, for a local preview. */
const FIX = args.includes("--fixture");
// Stuyvesant Town: a rental building, so its page has every tab (a lot without homes has no Rent tab).
const LOT = "1009720001";
const TRACT = FIX ? "36047026900" : "36061007600";

const JOURNEYS: Journey[] = [
  {
    name: "building",
    path: `/b/${LOT}`,
    steps: [
      { name: "tab: Rent", act: (p, f) => press(p, f, p.getByRole("tab", { name: /^Rent/ })), ready: tabOn("Rent") },
      { name: "link: place", act: (p, f) => press(p, f, p.locator(headerPlace)), ready: newPage("/") },
      { name: "Back", act: back, ready: backAgain },
      { name: "link: place again", act: (p, f) => press(p, f, p.locator(headerPlace)), ready: newPage("/") },
      { name: "Back again", act: back, ready: backAgain },
      { name: "tab: Landlord", act: (p, f) => press(p, f, p.getByRole("tab", { name: /^Landlord/ })), ready: tabOn("Landlord") },
    ],
  },
  {
    name: "map",
    path: `/?sel=tract:${TRACT}`,
    steps: [
      { name: "layer: Subway map", act: (p, f) => press(p, f, p.getByRole("button", { name: /^Subway/ })), ready: onAndSettled("Subway") },
      { name: "view: Table", act: (p, f) => press(p, f, p.getByRole("button", { name: "Table", exact: true })), ready: () => !!document.querySelector("table") },
      { name: "view: Map", act: (p, f) => press(p, f, p.getByRole("button", { name: "Map", exact: true })), ready: () => !document.querySelector("main table") },
      // On a phone the side panel is a sheet: raising it is its own press (the field's slow
      // aside#dossier>button taps are here).
      {
        name: "panel: Expand",
        phoneOnly: true,
        act: (p, f) => press(p, f, p.locator("#dossier").getByRole("button", { name: "Expand", exact: true })),
        ready: sheetUp,
      },
      {
        name: "panel: Nominal dollars",
        act: (p, f) => press(p, f, p.locator("#dossier").getByRole("button", { name: "Nominal", exact: true })),
        ready: () => location.search.includes("dollars=nominal"),
      },
      {
        name: "panel: first listed area",
        act: (p, f) =>
          press(p, f, p.locator("#dossier button").filter({ hasText: /\((Bronx|Brooklyn|Manhattan|Queens|Staten Island)\)/ })),
        ready: `!location.search.includes(${JSON.stringify(TRACT)}) && /sel=/.test(location.search)`,
      },
      { name: "link: tract page", act: (p, f) => press(p, f, p.locator('#dossier a[href*="/t/"]')), ready: newPage("/t/") },
    ],
  },
  {
    name: "benefits",
    path: "/benefits",
    steps: [
      {
        name: "+ Child",
        act: (p, f) => press(p, f, p.getByRole("button", { name: "Child", exact: true })),
        ready: () => [...document.querySelectorAll("main input")].some((i) => (i.getAttribute("aria-label") ?? "").startsWith("Child")),
      },
      {
        name: "Continue",
        act: (p, f) => press(p, f, p.getByRole("button", { name: /^Continue/ })),
        ready: () => /Question 2/i.test(document.body.innerText),
      },
    ],
  },
  {
    name: "places",
    path: "/places",
    steps: [{ name: "link: neighborhood", act: (p, f) => press(p, f, p.locator('main a[href*="/n/"]')), ready: newPage("/n/") }],
  },
  {
    // The Spanish pages: their links stay in Spanish and open in place too.
    name: "spanish",
    path: `/es/b/${LOT}`,
    steps: [
      { name: "link: place", act: (p, f) => press(p, f, p.locator(headerPlace)), ready: newPage("/") },
      { name: "Back", act: back, ready: backAgain },
    ],
  },
];

interface Row {
  ack: number | null;
  /** The press's event duration: input delay, handlers and the next frame. */
  inp: number | null;
  ready: number | null;
  reload: boolean;
  requests: number;
  kb: number;
}

/** Steps a form takes: the sheet's own controls are a phone's only. */
const stepsOf = (j: Journey, form: Form) => j.steps.filter((s) => form === "phone" || !s.phoneOnly);

/** Kill the browsers this process started (every process below it; runs are one at a time). Playwright's
 * Browser doesn't expose its process, and connecting to a launched server fails under Bun 1.3. */
function killBrowsers() {
  const parent = new Map<number, number>();
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      // The parent's pid is the 4th field, after the command name in parentheses.
      parent.set(Number(d), Number(readFileSync(`/proc/${d}/stat`, "utf8").split(") ")[1]?.split(" ")[1]));
    } catch {
      // Gone already, or not ours to read.
    }
  }
  const below = (pid: number): boolean => {
    const up = parent.get(pid);
    return up === process.pid || (up !== undefined && up > 1 && below(up));
  };
  for (const pid of parent.keys())
    if (below(pid))
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Exited between the listing and the kill.
      }
}

/** One run of a journey. Rows land in `out` as each step ends, so a run cut short keeps what it measured. */
async function runJourney(origin: string, j: Journey, form: Form, out: Record<string, Row>, until: number): Promise<void> {
  // A page that stops answering can hold any await below, and browser.close() with it. A minute past
  // the run's time the browser is killed: every pending call then fails and the run ends.
  const watchdog = setTimeout(() => {
    console.log(`  ${form} ${j.name}: no answer from the page, browser stopped`);
    killBrowsers();
  }, Math.max(0, until - Date.now()) + 60_000);
  const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
  try {
    const ctx = await browser.newContext(
      form === "phone"
        ? {
            viewport: { width: PHONE.width, height: PHONE.height },
            deviceScaleFactor: PHONE.dpr,
            isMobile: true,
            hasTouch: true,
            userAgent: UA_PHONE,
          }
        : { viewport: { width: 1440, height: 900 } },
    );
    const p = await ctx.newPage();
    if (form === "phone") {
      const cdp = await ctx.newCDPSession(p);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: PHONE.cpu });
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: PHONE.rttMs,
        downloadThroughput: (PHONE.downKbps * 1024) / 8,
        uploadThroughput: (PHONE.upKbps * 1024) / 8,
      });
    }
    await p.addInitScript(PROBE);
    let reqs = 0,
      bytes = 0;
    p.on("request", () => reqs++);
    p.on(
      "response",
      (r) =>
        void r.body().then(
          (b) => (bytes += b.length),
          () => undefined,
        ),
    );
    await p.goto(origin + j.path, { waitUntil: "load", timeout: 90_000 });
    await p.waitForTimeout(form === "phone" ? 6000 : 2500);
    for (const s of stepsOf(j, form)) {
      if (Date.now() > until) {
        console.log(`  ${form} ${j.name}: out of time before ${s.name}`);
        break;
      }
      const origin0 = await p.evaluate(() => performance.timeOrigin).catch(() => 0);
      reqs = 0;
      bytes = 0;
      try {
        await s.act(p, form);
      } catch (e) {
        console.log(`  ${j.name} / ${s.name}: could not press (${String(e).split("\n").filter((l) => /intercepts|Timeout|not/.test(l)).slice(0, 3).join(" | ").slice(0, 300)}); the rest of this run is skipped`);
        out[s.name] = { ack: null, inp: null, ready: null, reload: false, requests: 0, kb: 0 };
        // The next steps start from the page this one should have opened, so they would only fail too.
        break;
      }
      // Poll for the step's content from outside the page, so a reload doesn't lose the wait.
      const limit = Date.now() + (form === "phone" ? 20_000 : 10_000);
      let ready: number | null = null;
      while (Date.now() < limit) {
        const r = await p
          .evaluate<number>(`(() => ((${typeof s.ready === "string" ? s.ready : `(${s.ready.toString()})()`}) ? performance.timeOrigin + performance.now() : 0))()`)
          .catch(() => 0);
        if (r) {
          ready = r;
          break;
        }
        await p.waitForTimeout(25);
      }
      const w = await p
        .evaluate(() => ({
          ...(window as unknown as { __w: { t0: number; ack: number | null; inp: number } }).__w,
          origin: performance.timeOrigin,
        }))
        .catch(() => ({ t0: 0, ack: null, inp: 0, origin: 0 }));
      const row: Row = {
        ack: w.t0 && w.ack ? Math.round(w.ack - w.t0) : null,
        inp: w.inp ? Math.round(w.inp) : null,
        ready: w.t0 && ready ? Math.round(ready - w.t0) : null,
        reload: !!origin0 && w.origin !== origin0,
        requests: reqs,
        kb: Math.round(bytes / 1024),
      };
      out[s.name] = row;
      console.log(
        `  ${form} ${j.name} / ${s.name}: ack ${row.ack} inp ${row.inp} ready ${row.ready}${row.reload ? " RELOAD" : ""} · ${row.requests} req ${row.kb} KB`,
      );
      await p.waitForTimeout(form === "phone" ? 2500 : 1000);
    }
  } finally {
    clearTimeout(watchdog);
    // Closing is bounded too; a browser still open after 10 seconds is killed.
    const closed = await Promise.race([browser.close().then(() => true), new Promise<boolean>((r) => setTimeout(r, 10_000, false))]);
    if (closed === false) killBrowsers();
  }
}

const median = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)]! : null;
};
const fmt = (n: number | null) => (n == null ? "–" : n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${n} ms`);

/** Every run starts within this, so the job reports before its own time limit (40 minutes in CI). */
const DEADLINE = Date.now() + 25 * 60_000;
const lines: string[] = [];
for (const form of FORMS) {
  const head = origins.length > 1 ? origins.map((_, i) => (i ? "after" : "before")) : ["this"];
  lines.push(
    `\n#### ${form === "phone" ? "Phone (4x CPU, slow 4G, taps)" : "Desktop (no throttling, 300 ms hover before each click)"}, median of ${RUNS}\n`,
    `| Journey | Step | ${head.map((h) => `${h}: ack / frame / ready`).join(" | ")} | reload | requests |`,
    `|---|---|${head.map(() => "---|").join("")}---|---|`,
  );
  for (const j of JOURNEYS.filter((x) => !ONLY || x.name === ONLY)) {
    // One origin at a time: two throttled browsers at once would slow each other.
    const per: Record<string, Row>[][] = [];
    for (const o of origins)
      per.push(
        await (async () => {
          const runs: Record<string, Row>[] = [];
          for (let i = 0; i < RUNS; i++) {
            const out: Record<string, Row> = {};
            try {
              // Each run gets 90 seconds and the whole measure DEADLINE; a step started in time finishes.
              if (Date.now() > DEADLINE) {
                console.log(`  ${form} ${j.name} on ${o}: skipped, out of time`);
                break;
              }
              const until = Math.min(DEADLINE, Date.now() + 90_000);
              // A run that is still waiting 30 seconds after its watchdog killed the browser is left behind.
              const left = await Promise.race([
                runJourney(o, j, form, out, until).then(() => false),
                new Promise<boolean>((r) => setTimeout(r, Math.max(0, until - Date.now()) + 90_000, true)),
              ]);
              if (left) {
                console.log(`  ${form} ${j.name} on ${o}: run abandoned`);
                killBrowsers();
              }
            } catch (e) {
              console.log(`  ${form} ${j.name} on ${o}: run failed (${String(e).slice(0, 160)})`);
            }
            runs.push(out);
          }
          return runs;
        })(),
      );
    for (const s of stepsOf(j, form)) {
      const cells = per.map((runs) => {
        const rows = runs.map((r) => r[s.name]).filter((r): r is Row => !!r);
        return `${fmt(median(rows.map((r) => r.ack)))} / ${fmt(median(rows.map((r) => r.inp)))} / ${fmt(median(rows.map((r) => r.ready)))}`;
      });
      const last = per
        .at(-1)!
        .map((r) => r[s.name])
        .filter((r): r is Row => !!r);
      lines.push(
        `| ${j.name} | ${s.name} | ${cells.join(" | ")} | ${last.some((r) => r.reload) ? "yes" : "no"} | ${median(last.map((r) => r.requests)) ?? "–"} |`,
      );
    }
  }
}
const table = [
  `Waits after each press. ack: first visible change; frame: the press's event duration up to the next frame (INP's measure; – under 16 ms); ready: the step's content is on screen.`,
  `Origins: ${origins.join(" → ")}`,
  ...lines,
].join("\n");
console.log(table);
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary)
  await Bun.write(
    summary,
    `${await Bun.file(summary)
      .text()
      .catch(() => "")}\n### Waits\n\n${table}\n`,
  );
process.exit(0);
