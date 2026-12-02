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
  "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse";

// In every document, before the page's own code: the time of the last press (kept across a reload in
// sessionStorage, so a press that reloads the page is still timed from the press) and the first
// change to the body after it.
const PROBE = () => {
  const w: { t0: number; ack: number | null; inp: number } = {
    t0: Number(sessionStorage.getItem("__t0")) || 0,
    ack: null,
    inp: 0,
  };
  (window as unknown as { __w: typeof w }).__w = w;
  const now = () => performance.timeOrigin + performance.now();
  const press = () => {
    w.t0 = now();
    w.ack = null;
    w.inp = 0;
    sessionStorage.setItem("__t0", String(w.t0));
  };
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
  act: (p: Page, form: Form) => Promise<void>;
  /** True once the step's content is on screen; runs in the page. */
  ready: () => boolean;
}
interface Journey {
  name: string;
  path: string;
  steps: Step[];
}

/** Press a control the way the form does: a tap on a phone; on desktop, rest on it first. */
async function press(p: Page, form: Form, loc: ReturnType<Page["locator"]>) {
  await loc.scrollIntoViewIfNeeded({ timeout: 5000 });
  if (form === "phone") return loc.tap({ timeout: 5000 });
  await loc.hover({ timeout: 5000 });
  await p.waitForTimeout(300);
  await loc.click({ timeout: 5000 });
}
const h1Is = (re: string) => () => new RegExp(re).test(document.querySelector("h1")?.textContent ?? "");

const JOURNEYS: Journey[] = [
  {
    name: "building",
    path: "/b/1008350041",
    steps: [
      {
        name: "tab: Rent",
        act: (p, f) => press(p, f, p.getByRole("tab", { name: "Rent", exact: true })),
        ready: () =>
          document.querySelector("[role=tabpanel]")?.getAttribute("aria-label") === "Rent" ||
          !!document.querySelector("[role=tab][aria-selected=true]")?.textContent?.startsWith("Rent"),
      },
      {
        name: "link: neighborhood",
        act: (p, f) => press(p, f, p.locator("header nav a").first()),
        ready: h1Is("Midtown"),
      },
      {
        name: "Back",
        act: async (p) => {
          await p.evaluate(() => {
            const t = performance.timeOrigin + performance.now();
            (window as unknown as { __w: { t0: number; ack: null } }).__w.t0 = t;
            (window as unknown as { __w: { ack: null } }).__w.ack = null;
            sessionStorage.setItem("__t0", String(t));
          });
          await p.goBack({ waitUntil: "commit" });
        },
        ready: h1Is("Empire State"),
      },
      {
        name: "link: tract",
        act: (p, f) => press(p, f, p.locator('header nav a[href*="/t/"]').first()),
        ready: h1Is("Tract"),
      },
      {
        name: "link: ZIP",
        act: (p, f) => press(p, f, p.locator('main a[href*="/z/"]').first()),
        ready: h1Is("ZIP"),
      },
    ],
  },
  {
    name: "map",
    path: "/?sel=tract:36061007600",
    steps: [
      {
        name: "layer: Parking rules",
        act: (p, f) => press(p, f, p.getByRole("button", { name: /Parking rules/ }).first()),
        ready: () => /Street cleaning/.test(document.body.innerText),
      },
      {
        name: "layer: Subway",
        act: (p, f) => press(p, f, p.getByRole("button", { name: /^Subway/ }).first()),
        ready: () => /stations/.test(document.body.innerText),
      },
      {
        name: "panel: Nominal dollars",
        act: (p, f) => press(p, f, p.locator("#dossier").getByRole("button", { name: "Nominal", exact: true })),
        ready: () => location.search.includes("dollars=nominal"),
      },
      {
        name: "panel: first listed area",
        act: (p, f) =>
          press(
            p,
            f,
            p
              .locator("#dossier button")
              .filter({ hasText: /\((Bronx|Brooklyn|Manhattan|Queens|Staten Island)\)/ })
              .first(),
          ),
        ready: () => !location.search.includes("36061007600"),
      },
      {
        name: "view: Table",
        act: (p, f) => press(p, f, p.getByRole("button", { name: "Table", exact: true })),
        ready: () => !!document.querySelector("table"),
      },
      {
        name: "link: tract page",
        act: (p, f) => press(p, f, p.locator('a[href*="/t/36061007600"]').first()),
        ready: h1Is("Tract 76"),
      },
    ],
  },
  {
    name: "benefits",
    path: "/benefits",
    steps: [
      {
        name: "+ Child",
        act: (p, f) => press(p, f, p.getByRole("button", { name: "+ Child" })),
        ready: () => /Child/.test(document.querySelector("main")?.innerText ?? ""),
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
    steps: [
      {
        name: "link: neighborhood",
        act: (p, f) => press(p, f, p.locator('main a[href^="/n/"]').first()),
        ready: () => location.pathname.startsWith("/n/") && !!document.querySelector("h1"),
      },
    ],
  },
  {
    name: "spanish",
    path: "/b/1008350041",
    steps: [
      {
        name: "switch to Español",
        act: (p, f) =>
          press(
            p,
            f,
            p
              .locator('a[hreflang="es"], a[href^="/es/"]')
              .filter({ hasText: /Español|ES/ })
              .first(),
          ),
        ready: () => document.documentElement.lang === "es" && !!document.querySelector("h1"),
      },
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

async function runJourney(origin: string, j: Journey, form: Form): Promise<Record<string, Row>> {
  const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
  const out: Record<string, Row> = {};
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
    for (const s of j.steps) {
      const origin0 = await p.evaluate(() => performance.timeOrigin).catch(() => 0);
      reqs = 0;
      bytes = 0;
      try {
        await s.act(p, form);
      } catch (e) {
        console.log(`  ${j.name} / ${s.name}: could not press (${String(e).split("\n")[0]!.slice(0, 120)})`);
        out[s.name] = { ack: null, inp: null, ready: null, reload: false, requests: 0, kb: 0 };
        continue;
      }
      // Poll for the step's content from outside the page, so a reload doesn't lose the wait.
      const limit = Date.now() + (form === "phone" ? 20_000 : 10_000);
      let ready: number | null = null;
      while (Date.now() < limit) {
        const r = await p
          .evaluate<number>(`(() => ((${s.ready.toString()})() ? performance.timeOrigin + performance.now() : 0))()`)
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
    await browser.close();
  }
  return out;
}

const median = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)]! : null;
};
const fmt = (n: number | null) => (n == null ? "–" : n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${n} ms`);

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
            try {
              runs.push(
                await Promise.race([
                  runJourney(o, j, form),
                  new Promise<never>((_, no) => setTimeout(() => no(new Error("over 4 minutes")), 240_000)),
                ]),
              );
            } catch (e) {
              console.log(`  ${form} ${j.name} on ${o}: run failed (${String(e).slice(0, 160)})`);
            }
          }
          return runs;
        })(),
      );
    for (const s of j.steps) {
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
  `Waits after each press. ack: first visible change; frame: the press's event duration up to the next frame (INP's measure); ready: the step's content is on screen.`,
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
