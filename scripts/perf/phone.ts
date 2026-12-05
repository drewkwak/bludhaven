// Core Web Vitals on a throttled mid-range phone, with real taps: what Lighthouse's navigation run
// cannot see (INP needs interactions, and the map only starts on intent). Playwright drives Chromium
// at a Moto G Power's screen, 4x slower CPU and Lighthouse's slow 4G, opens each page, waits for it to
// settle, then taps, types and pans like a person; a PerformanceObserver in the page records LCP and
// its element, every layout shift and what moved, every interaction's latency and target, and long
// tasks. Each page runs three times; the table shows the median and the worst run's culprits.
//
//   bun scripts/perf/phone.ts <origin>            (CI: .github/workflows/phone-vitals.yml)
//   bun scripts/perf/phone.ts <origin> --runs 1 --only map
//
// Thresholds are Google's "good" lines (LCP 2.5 s, INP 200 ms, CLS 0.1). This reports; it fails nothing.
import { chromium, type Page } from "@playwright/test";

const origin = (process.argv[2] ?? "").replace(/\/$/, "");
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const RUNS = Number(arg("--runs") ?? 3);
const ONLY = arg("--only");
if (!/^https?:\/\//.test(origin)) {
  console.log("usage: bun scripts/perf/phone.ts <origin> [--runs N] [--only name]");
  process.exit(2);
}

/** Lighthouse's mobile profile: Moto G Power, slow 4G, 4x CPU. */
const PHONE = { width: 412, height: 823, dpr: 1.75, cpu: 4, rttMs: 150, downKbps: 1638.4, upKbps: 750 };
const UA =
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse PierInternal";

interface Probe {
  ttfb: number;
  /** Server time spent reading published files (Server-Timing pub), ms. */
  pub: number;
  /** The page's Server-Timing (lib/timing.server.ts). */
  server: string;
  fcp: number;
  lcp: number;
  lcpEl: string;
  cls: number;
  shifts: { v: number; at: number; els: string[] }[];
  inp: number;
  inpEl: string;
  inputs: { type: string; ms: number; el: string; at: number }[];
  tbt: number;
  longest: number;
  /** Where the main thread went in frames over 50 ms: script source and function, summed, slowest first. */
  blame: { at: string; ms: number; n: number }[];
  jsKB: number;
  totalKB: number;
}

// Runs in the page before anything else: buffered observers for everything the table needs.
const OBSERVE = () => {
  const w = window as unknown as { __v: Record<string, unknown> };
  const name = (n: Node | null | undefined): string => {
    const e = n instanceof Element ? n : n?.parentElement;
    if (!e) return "?";
    const id = e.id ? `#${e.id}` : "";
    const aria = e.getAttribute("aria-label");
    const text = (e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    const parent = e.parentElement
      ? e.parentElement.tagName.toLowerCase() + (e.parentElement.id ? `#${e.parentElement.id}` : "") + " > "
      : "";
    return `${parent}${e.tagName.toLowerCase()}${id}${aria ? `[${aria}]` : ""}${text ? ` "${text}"` : ""}`;
  };
  const v = (w.__v = { lcp: 0, lcpEl: "", shifts: [] as unknown[], inputs: [] as unknown[], long: [] as number[][], blame: {} as Record<string, [number, number]> });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries() as (PerformanceEntry & { element?: Element })[]) {
      v.lcp = e.startTime;
      v.lcpEl = name(e.element);
    }
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries() as (PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
      sources?: { node?: Node; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[];
    })[])
      if (!e.hadRecentInput)
        v.shifts.push({
          v: e.value,
          at: Math.round(e.startTime),
          // What moved, and from where to where (y and height, CSS px): the cause sits above it.
          els: (e.sources ?? [])
            .map(
              (s) =>
                `${name(s.node)} y ${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)} h ${Math.round(s.previousRect.height)}→${Math.round(s.currentRect.height)}`,
            )
            .slice(0, 3),
        });
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries() as (PerformanceEntry & { interactionId?: number; target?: Node })[])
      if (e.interactionId)
        v.inputs.push({
          id: e.interactionId,
          type: e.name,
          ms: e.duration,
          el: name(e.target),
          at: Math.round(e.startTime),
        });
  }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) v.long.push([e.startTime, e.duration]);
  }).observe({ type: "longtask", buffered: true });
  // Long animation frames name the scripts that ran in them: which chunk and function held the thread.
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & {
        scripts: { invoker: string; sourceURL: string; sourceFunctionName: string; duration: number; forcedStyleAndLayoutDuration: number }[];
      })[])
        for (const sc of e.scripts) {
          const file = (sc.sourceURL || "").split("/").pop()?.replace(/-[\w-]{8}\.js$/, ".js") || "?";
          const k = `${file} ${sc.sourceFunctionName || "(anonymous)"} via ${sc.invoker.slice(0, 40)}`;
          const b = (v.blame[k] ??= [0, 0]);
          b[0] += sc.duration;
          b[1]++;
        }
    }).observe({ type: "long-animation-frame", buffered: true });
  } catch {
    // Not in this browser: the table goes without it.
  }
};

const READ = () => {
  const v = (
    window as unknown as {
      __v: {
        lcp: number;
        lcpEl: string;
        shifts: { v: number; at: number; els: string[] }[];
        inputs: { id: number; type: string; ms: number; el: string; at: number }[];
        long: number[][];
        blame: Record<string, [number, number]>;
      };
    }
  ).__v;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
  // CLS: the largest session window (gaps under 1 s, windows under 5 s).
  let cls = 0,
    win = 0,
    first = -1,
    last = -1;
  for (const s of v.shifts) {
    if (first >= 0 && s.at - last < 1000 && s.at - first < 5000) win += s.v;
    else {
      win = s.v;
      first = s.at;
    }
    last = s.at;
    cls = Math.max(cls, win);
  }
  // INP: with fewer than 50 interactions, the slowest one.
  const by = new Map<number, { type: string; ms: number; el: string; at: number }>();
  for (const i of v.inputs) if (!by.has(i.id) || by.get(i.id)!.ms < i.ms) by.set(i.id, i);
  const inputs = [...by.values()].sort((a, b) => b.ms - a.ms);
  const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  const kb = (rs: PerformanceResourceTiming[]) => Math.round(rs.reduce((a, r) => a + (r.transferSize || 0), 0) / 1024);
  const tbt = v.long.filter(([t]) => t! >= fcp).reduce((a, [, d]) => a + Math.max(0, d! - 50), 0);
  return {
    ttfb: Math.round(nav?.responseStart ?? 0),
    pub: Math.round((nav?.serverTiming ?? []).find((x) => x.name === "pub")?.duration ?? 0),
    server: (nav?.serverTiming ?? [])
      .map(
        (x) => `${x.name}${x.duration ? ` ${Math.round(x.duration)}` : ""}${x.description ? ` ${x.description}` : ""}`,
      )
      .join(", "),
    fcp: Math.round(fcp),
    lcp: Math.round(v.lcp),
    lcpEl: v.lcpEl,
    cls: Math.round(cls * 1000) / 1000,
    shifts: v.shifts.filter((s) => s.v >= 0.005),
    inp: Math.round(inputs[0]?.ms ?? 0),
    inpEl: inputs[0] ? `${inputs[0].type} ${inputs[0].el}` : "",
    inputs: inputs.slice(0, 5),
    tbt: Math.round(tbt),
    longest: Math.round(Math.max(0, ...v.long.map(([, d]) => d!))),
    blame: Object.entries(v.blame)
      .map(([at, [ms, n]]) => ({ at, ms: Math.round(ms), n }))
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 6),
    jsKB: kb(res.filter((r) => r.initiatorType === "script" || /\.m?js(\?|$)/.test(r.name))),
    totalKB: kb(res) + Math.round((nav?.transferSize ?? 0) / 1024),
  };
};

const settle = (p: Page, ms: number) => p.waitForTimeout(ms);
/** Tap the command line, type a question a letter at a time, then clear it. */
async function ask(p: Page, q: string) {
  const box = p
    .locator("[role=combobox]:visible, input[type=text]:visible, input[type=search]:visible, input:not([type]):visible")
    .first();
  if (!(await box.count())) {
    console.log(`no text box on ${p.url()}`);
    return;
  }
  await box.tap({ timeout: 5000 }).catch(() => undefined);
  await settle(p, 600);
  await p.keyboard.type(q, { delay: 120 });
  await settle(p, 1500);
  await p.keyboard.press("Escape");
  await settle(p, 800);
}
async function scroll(p: Page) {
  for (let i = 0; i < 4; i++) {
    await p.mouse.wheel(0, 700);
    await settle(p, 500);
  }
}
/** Tap the middle of the map (it starts), drag it, pinch-zoom by wheel, then tap two areas to select
 * them: a selection loads the area's yearly counts, the tap people make most once the map is up. */
async function panMap(p: Page) {
  const map = p.locator("canvas, [aria-label='Map'], main img").first();
  const b = (await map.boundingBox().catch(() => null)) ?? { x: 0, y: 120, width: PHONE.width, height: 400 };
  const cx = b.x + b.width / 2,
    cy = b.y + Math.min(b.height, 500) / 2;
  await p.touchscreen.tap(cx, cy);
  await settle(p, 4000);
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  await p.mouse.move(cx - 120, cy + 60, { steps: 8 });
  await p.mouse.up();
  await settle(p, 2000);
  await p.mouse.wheel(0, -400);
  await settle(p, 3000);
  for (const [dx, dy] of [[-60, -40], [70, 30]] as const) {
    await p.touchscreen.tap(cx + dx, cy + dy);
    await settle(p, 2500);
  }
}

const PAGES: { name: string; path: string; act: (p: Page) => Promise<void> }[] = [
  {
    name: "home",
    path: "/",
    act: async (p) => {
      await ask(p, "rent in bushwick");
      // An example question: the tap that opens the workspace.
      await p
        .getByText("Is Bushwick safe?")
        .first()
        .tap({ timeout: 5000 })
        .catch(() => undefined);
      await settle(p, 6000);
    },
  },
  {
    name: "building",
    path: "/b/1009720001",
    act: async (p) => {
      await scroll(p);
      await ask(p, "permits");
    },
  },
  {
    name: "neighborhood",
    path: "/n/BK0302",
    act: async (p) => {
      await scroll(p);
      await ask(p, "crime");
    },
  },
  { name: "map", path: "/?layers=asp,subwaymap,trafficcams,boro", act: panMap },
];

async function measure(path: string, act: (p: Page) => Promise<void>, shot?: string): Promise<Probe> {
  const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
  try {
    const ctx = await browser.newContext({
      viewport: { width: PHONE.width, height: PHONE.height },
      deviceScaleFactor: PHONE.dpr,
      isMobile: true,
      hasTouch: true,
      userAgent: UA,
    });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: PHONE.cpu });
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: PHONE.rttMs,
      downloadThroughput: (PHONE.downKbps * 1024) / 8,
      uploadThroughput: (PHONE.upKbps * 1024) / 8,
    });
    await p.addInitScript(OBSERVE);
    console.log(`  opening ${path}`);
    await p.goto(origin + path, { waitUntil: "load", timeout: 90_000 });
    console.log(`  loaded ${path}`);
    await settle(p, 6000);
    if (shot) await p.screenshot({ path: `${shot}-loaded.png` });
    await act(p);
    if (shot) await p.screenshot({ path: `${shot}-after.png` });
    return (await p.evaluate(READ)) as Probe;
  } finally {
    await browser.close();
  }
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const out = process.env.PHONE_OUT ?? ".";
const rows: string[] = [];
const notes: string[] = [];
const all: Record<string, Probe[]> = {};
for (const pg of PAGES.filter((x) => !ONLY || x.name === ONLY)) {
  const runs: Probe[] = [];
  for (let i = 0; i < RUNS; i++) {
    try {
      const t0 = performance.now();
      // A run that hangs (a page that never loads, a tap that never lands) is dropped, not waited on.
      const r = await Promise.race([
        measure(pg.path, pg.act, i === 0 ? `${out}/${pg.name}` : undefined),
        new Promise<never>((_, no) => setTimeout(() => no(new Error("run took over 3 minutes")), 180_000)),
      ]);
      runs.push(r);
      console.log(
        `${pg.name} run ${i + 1}: TTFB ${r.ttfb} (${r.server}) LCP ${r.lcp} (${r.lcpEl}) INP ${r.inp} (${r.inpEl}) CLS ${r.cls} TBT ${r.tbt}, ${Math.round((performance.now() - t0) / 1000)} s`,
      );
    } catch (e) {
      console.log(`${pg.name} run ${i + 1} failed: ${String(e).slice(0, 300)}`);
    }
  }
  all[pg.name] = runs;
  if (!runs.length) {
    rows.push(`| ${pg.name} | failed | | | | | | | | |`);
    continue;
  }
  const m = (k: keyof Probe) => median(runs.map((r) => r[k] as number));
  const mark = (v: number, good: number, poor: number) => (v <= good ? "good" : v <= poor ? "needs work" : "poor");
  rows.push(
    `| ${pg.name} | ${m("ttfb")} | ${m("pub")} | ${m("fcp")} | ${m("lcp")} ${mark(m("lcp"), 2500, 4000)} | ${m("inp")} ${mark(m("inp"), 200, 500)} | ${m("cls").toFixed(3)} ${mark(m("cls"), 0.1, 0.25)} | ${m("tbt")} | ${m("longest")} | ${m("jsKB")} / ${m("totalKB")} |`,
  );
  const worst = (k: keyof Probe) => runs.reduce((a, b) => ((b[k] as number) > (a[k] as number) ? b : a));
  notes.push(`**${pg.name}** \`${pg.path}\``);
  notes.push(`- LCP element: ${worst("lcp").lcpEl}`);
  // The slowest first byte's Server-Timing: app and read time, and which files were biggest and slowest.
  notes.push(`- slowest TTFB ${worst("ttfb").ttfb} ms: ${worst("ttfb").server || "no Server-Timing"}`);
  notes.push(
    `- slowest inputs: ${
      worst("inp")
        .inputs.map((i) => `${i.ms} ms ${i.type} on ${i.el}`)
        .join(" · ") || "none over 16 ms"
    }`,
  );
  notes.push(
    `- main thread (worst TBT run): ${
      worst("tbt")
        .blame.map((b) => `${b.ms} ms ${b.at}${b.n > 1 ? ` ×${b.n}` : ""}`)
        .join(" · ") || "no long frames"
    }`,
  );
  const sh = worst("cls").shifts;
  notes.push(
    `- shifts: ${sh.length ? sh.map((s) => `${s.v.toFixed(3)} at ${s.at} ms (${s.els.join(", ")})`).join(" · ") : "none"}`,
  );
}
const table = [
  `Throttled phone: ${PHONE.width}x${PHONE.height} @${PHONE.dpr}x, ${PHONE.cpu}x CPU, ${PHONE.rttMs} ms RTT, ${Math.round(PHONE.downKbps)} kbps down. Median of ${RUNS}. ms unless noted.`,
  "",
  "| Page | TTFB | Server reads | FCP | LCP | INP | CLS | TBT | Longest task | JS / total KB |",
  "|---|---|---|---|---|---|---|---|---|---|",
  ...rows,
  "",
  ...notes,
].join("\n");
console.log(table);
await Bun.write(`${out}/phone.json`, JSON.stringify(all, null, 1));
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary)
  await Bun.write(
    summary,
    `${await Bun.file(summary)
      .text()
      .catch(() => "")}\n### Phone vitals\n\n${table}\n`,
  );
process.exit(0); // a dropped run can leave a browser open
