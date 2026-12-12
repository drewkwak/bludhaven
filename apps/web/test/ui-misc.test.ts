import { describe, afterEach, expect, test } from "bun:test";
import { afterPaint } from "../src/lib/afterPaint";
import { afterPress } from "../src/lib/afterPress";
import { arrival } from "../src/lib/useArrived";
import { Glob } from "bun";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { MARK, MARK_BOXES } from "@bludhaven/ui/brand";
import { differences } from "../src/lib/differences";
import type { RankCell } from "../src/lib/profile";
import { binHex } from "@bludhaven/schema";
import { dotsKey, hexKey } from "../src/lib/encoding";
import { classOf, hexBreaks, hexView } from "../src/lib/hexView";
import { hashTarget } from "../src/lib/hashLanding";
import { routeHref } from "../src/lib/instantLinks";
import { listedDatasets } from "../src/lib/listed";
import { factsOf } from "../src/features/money/gift";
import { forgetMe, inNyc, locateMe } from "../src/lib/myLocation";
import { PAINT_FIRST_MAX_MS, paintFirstScript } from "../src/lib/paintFirst";
import { toSiteOrigin } from "../src/lib/siteOrigin";
import { isChunkError, reloadOnce } from "../src/lib/staleChunk";
import { sideways } from "../src/lib/swipe";
import { isRedundant, placeTip, TIP_EDGE, TIP_GAP } from "../src/lib/tipPlace";
import { unavailable } from "../src/lib/unavailable";
import { withAsked } from "../src/lib/viewState";
import { CASES } from "../evals/search/cases";
import { GOALS, exampleOf } from "../src/features/guide/goals";

describe("after-paint", () => {
  const g = globalThis as Record<string, unknown>;
  const frames: (() => void)[] = [];
  afterEach(() => {
    delete g.requestAnimationFrame;
    delete g.cancelAnimationFrame;
    frames.length = 0;
  });
  const fakeFrames = () => {
    g.requestAnimationFrame = (f: () => void) => frames.push(f);
    g.cancelAnimationFrame = (id: number) => {
      frames[id - 1] = () => {};
    };
  };

  test("runs after the next frame, not before it", async () => {
    fakeFrames();
    const ran: string[] = [];
    afterPaint(() => ran.push("map"));
    expect(ran).toEqual([]);
    frames.forEach((f) => f());
    expect(ran).toEqual([]);
    await new Promise((r) => setTimeout(r, 1));
    expect(ran).toEqual(["map"]);
  });

  test("a cancelled run never happens, before or after its frame", async () => {
    fakeFrames();
    const ran: string[] = [];
    afterPaint(() => ran.push("old"))();
    const cancel = afterPaint(() => ran.push("late"));
    frames.forEach((f) => f());
    cancel();
    afterPaint(() => ran.push("new"));
    frames.slice(2).forEach((f) => f());
    await new Promise((r) => setTimeout(r, 1));
    expect(ran).toEqual(["new"]);
  });

  test("without frames (the server), it runs at once", () => {
    const ran: string[] = [];
    afterPaint(() => ran.push("now"));
    expect(ran).toEqual(["now"]);
  });
});

describe("afterPress", () => {
  function fakeWindow() {
    const on = new Map<string, Set<(e: Event) => void>>();
    const frames: (() => void)[] = [];
    const timers: { at: number; f: () => void }[] = [];
    let now = 0;
    const w = {
      addEventListener: (t: string, f: (e: Event) => void) => void (on.get(t) ?? on.set(t, new Set()).get(t)!).add(f),
      removeEventListener: (t: string, f: (e: Event) => void) => void on.get(t)?.delete(f),
      requestAnimationFrame: (f: () => void) => frames.push(f),
      setTimeout: (f: () => void, ms = 0) => timers.push({ at: now + ms, f }),
    };
    return {
      w: w as never,
      fire: (t: string) => [...(on.get(t) ?? [])].forEach((f) => f({ type: t } as Event)),
      frame: () => frames.splice(0).forEach((f) => f()),
      tick: (ms: number) => {
        now += ms;
        for (const x of timers.splice(0)) {
          if (x.at <= now) x.f();
          else timers.push(x);
        }
      },
    };
  }
  const settled = async (p: Promise<void>) => {
    let done = false;
    void p.then(() => (done = true));
    await Promise.resolve();
    await Promise.resolve();
    return done;
  };

  describe("afterPress", () => {
    test("with no press, the work starts after the next paint", async () => {
      const f = fakeWindow();
      const p = afterPress({ current: false }, f.w);
      expect(await settled(p)).toBe(false);
      f.frame();
      f.tick(0);
      expect(await settled(p)).toBe(true);
    });

    test("during a tap, the work waits for its click and a paint", async () => {
      const f = fakeWindow();
      const pressing = { current: true };
      const p = afterPress(pressing, f.w);
      f.frame();
      f.tick(0);
      expect(await settled(p)).toBe(false);
      f.fire("pointerup");
      f.fire("click");
      expect(pressing.current).toBe(false);
      f.frame();
      f.tick(0);
      expect(await settled(p)).toBe(true);
    });

    test("a press that never ends holds the work back at most a second", async () => {
      const f = fakeWindow();
      const p = afterPress({ current: true }, f.w);
      f.tick(999);
      f.frame();
      expect(await settled(p)).toBe(false);
      f.tick(1);
      f.frame();
      f.tick(0);
      expect(await settled(p)).toBe(true);
    });
  });
});

describe("arrival", () => {
  describe("a value that may still be loading (QA-465)", () => {
    test("waits for the value, or gives up after the wait", async () => {
      const a = arrival<string>();
      const late = a.get(1000);
      a.set("places");
      expect(await late).toBe("places");
      expect(await a.get(1000)).toBe("places");
      expect(await arrival<string>().get(5)).toBeUndefined();
    });
  });
});

describe("borderShorthand", () => {
  const ROOT = join(import.meta.dir, "../../..");
  const SHORTHAND =
    /\bborder(?:Top|Bottom|Left|Right|Inline|InlineStart|InlineEnd|Block|BlockStart|BlockEnd)?\s*:\s*(?:\{[^}]*)?[`"'][^`"']*\s(?:solid|dashed|dotted|double)\b/;

  test("no multi-value border shorthands in StyleX styles", () => {
    const hits: string[] = [];
    for (const dir of ["apps/web/src", "packages"]) {
      for (const f of new Glob("**/*.{ts,tsx}").scanSync(join(ROOT, dir))) {
        if (f.includes("node_modules") || f.includes(".gen.")) continue;
        const src = readFileSync(join(ROOT, dir, f), "utf8");
        if (!src.includes("stylex.create")) continue;
        src.split("\n").forEach((line, i) => {
          if (SHORTHAND.test(line)) hits.push(`${dir}/${f}:${i + 1}`);
        });
      }
    }
    expect(hits).toEqual([]);
  });
});

describe("brand-boxes", () => {
  describe("MARK_BOXES", () => {
    const n = (v: number) => Math.round(v * 100) / 100;
    const d = ([x, y, w, h]: readonly [number, number, number, number]) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
    test("deck and pilings above the water are the ink", () =>
      expect([MARK_BOXES.deck, ...MARK_BOXES.piles].map(d).join("")).toBe(MARK.paths.fg));
    test("the waterline is the accent", () => expect(d(MARK_BOXES.water)).toBe(MARK.paths.ice));
    test("pilings under the water run deeper further out", () => {
      expect(MARK_BOXES.deep.map(d).join("")).toBe(MARK.paths.deep);
      const h = MARK_BOXES.deep.map((b) => b[3]);
      expect(h[0]! < h[1]! && h[1]! < h[2]!).toBe(true);
    });
  });
});

describe("button-padding", () => {
  const SIZE =
    /\b(padding|paddingInline|paddingLeft|paddingRight|paddingInlineStart|paddingInlineEnd|paddingBlock|minHeight|height|gap|borderRadius): \{ default: null\b/;

  test("styles mixed with the shared button look never reset its padding or size to nothing", async () => {
    const bad: string[] = [];
    for await (const f of new Glob("apps/web/src/**/*.tsx").scan(".")) {
      const src = await Bun.file(f).text();
      if (!src.includes("part.btn")) continue;
      src.split("\n").forEach((l, i) => {
        if (SIZE.test(l)) bad.push(`${f}:${i + 1}: ${l.trim()}`);
      });
    }
    expect(bad).toEqual([]);
  });
});

describe("dev-config-deps", () => {
  const CONFIG_LOADS = [
    "src/lib/gtfsrt.ts",
    "src/features/dossier/viewcode.ts",
    "src/features/subway/live.server.ts",
  ];

  test("modules the dev config loads never import the compiled messages", () => {
    for (const file of CONFIG_LOADS)
      expect(readFileSync(resolve(import.meta.dir, "..", file), "utf8")).not.toContain("paraglide");
  });
});

describe("differences", () => {
  const c = (pc: number, pr: number | null = null): RankCell => [pc, pr, 0, null, 0];
  test("largest gaps first, rate percentile over count, small gaps and missing datasets left out", () => {
    const a = { noise: c(90, 95), rats: c(50), permits: c(10), only: c(99), archived: c(100) };
    const b = { noise: c(40, 20), rats: c(45), permits: c(80), archived: c(0) };
    const out = differences([a, b], (ds) => ds !== "archived");
    expect(out.map((d) => d.ds)).toEqual(["noise", "permits"]);
    expect(out[0]).toEqual({ ds: "noise", pcts: [95, 20], gap: 75, hi: 0 });
    expect(out[1]!.hi).toBe(1);
  });
});

describe("encoding", () => {
  test("hex breaks rise strictly and leave the top class to the top 2%", () => {
    const vs = Array.from({ length: 1000 }, (_, i) => i + 1);
    const b = hexBreaks(vs);
    expect(b.length).toBe(6);
    for (let i = 1; i < b.length; i++) expect(b[i]!).toBeGreaterThan(b[i - 1]!);
    expect(vs.filter((v) => classOf(v, b) === 6).length).toBeLessThanOrEqual(25);
  });

  test("hex breaks stay distinct when most cells hold one event", () => {
    const b = hexBreaks([...Array(900).fill(1), ...Array(100).fill(2), 50]);
    expect(new Set(b).size).toBe(b.length);
    expect(hexBreaks([])).toEqual([]);
  });

  test("hexKey finds the category's file, or the dataset's, or nothing", () => {
    const m = { files: { "hex.250": "a.json", "hex.250.noise": "b.json" } } as never;
    expect(hexKey(m)).toBe("hex.250");
    expect(hexKey(m, "noise")).toBe("hex.250.noise");
    expect(hexKey(m, "heat")).toBeUndefined();
    expect(hexKey(undefined)).toBeUndefined();
  });

  test("dotsKey finds a category's dots only when the pipeline wrote them (few enough places)", () => {
    const m = { files: { "hex.250.tobacco": "a.json", "dots.tobacco": "b.json" } } as never;
    expect(dotsKey(m, "tobacco")).toBe("dots.tobacco");
    expect(dotsKey(m)).toBeUndefined();
    expect(dotsKey(m, "noise")).toBeUndefined();
  });

  test("hexView reads one year and drops empty cells", () => {
    const f = binHex(
      [
        [-73.99, 40.73, 3, 0],
        [-73.9, 40.85, 4, 1],
      ],
      250,
      ["2024", "2025"],
    );
    const v = hexView(f, "hex.250", 2025, "2025")!;
    expect(v.fc.features.length).toBe(1);
    expect(v.fc.features[0]!.properties.v).toBe(4);
    expect(hexView(f, "hex.250", 2019, "2019")).toBeUndefined();
  });
});

describe("hashLanding", () => {
  const doc = (ids: string[]) => ({
    getElementById: (id: string) => (ids.includes(id) ? ({ id } as unknown as HTMLElement) : null),
  });

  test("a plain section id names its element; anything else names none", () => {
    expect(hashTarget("#stabilized", doc(["stabilized"]))?.id).toBe("stabilized");
    expect(hashTarget("#lane-hpdviol", doc(["strip"]))).toBeNull();
    expect(hashTarget("", doc(["stabilized"]))).toBeNull();
    expect(hashTarget("#a b", doc(["a b"]))).toBeNull();
    expect(hashTarget("#1abc", doc(["1abc"]))).toBeNull();
  });
});

describe("instant-links", () => {
  const router = {
    getMatchedRoutes: (p: string) =>
      [
        [],
        {},
        /^\/(?:b\/\d+|n\/\w+|t\/\d+|z\/\d+|compare|places|benefits)?$/.test(p)
          ? { id: p === "/" ? "/" : "/page" }
          : undefined,
      ] as const,
  };
  const here = new URL("https://example.test/b/1008350041");
  const go = (href: string, at = here, locale = "en") => routeHref(href, at, router, locale);

  describe("which links open in place", () => {
    test("another page of the app", () => {
      expect(go("/n/MN0501")).toBe("/n/MN0501");
      expect(go("https://example.test/t/36061007600?x=1#rent")).toBe("/t/36061007600?x=1#rent");
      expect(go("/?sel=tract:36061007600")).toBe("/?sel=tract:36061007600");
    });
    test("the same building on another lot remounts as its own page", () => {
      expect(go("/b/1009720001")).toBe("/b/1009720001");
    });
    test("other sites, files and data load as the browser would", () => {
      expect(go("https://data.cityofnewyork.us/d/gpmc-yuvp")).toBeNull();
      expect(go("/api/v1/vitals")).toBeNull();
      expect(go("/pub/manifest.json")).toBeNull();
      expect(go("/sitemap.xml")).toBeNull();
      expect(go("/og/b/1008350041.png")).toBeNull();
      expect(go("mailto:someone@example.test")).toBeNull();
    });
    test("a section of the page already open scrolls instead", () => {
      expect(go("#facts")).toBeNull();
      expect(go("/b/1008350041#rent")).toBeNull();
    });
    test("a path the app has no page for gets the server's answer", () => {
      expect(go("/nope/1")).toBeNull();
    });
    test("a link into another language reloads, so every string switches", () => {
      expect(go("/es/b/1008350041")).toBeNull();
      const es = new URL("https://example.test/es/b/1008350041");
      expect(go("/es/n/MN0501", es, "es")).toBe("/es/n/MN0501");
      expect(go("/n/MN0501", es, "es")).toBeNull();
    });
  });
});

describe("listed", () => {
  const at = "2026-12-01T00:00:00Z";
  const root: Record<string, { refreshed_at: string; paused?: boolean }> = {
    rent: { refreshed_at: at },
    hpd: { refreshed_at: at },
    geo: { refreshed_at: at },
    around: { refreshed_at: at },
    old: { refreshed_at: at, paused: true },
    tiles: { refreshed_at: at },
  };
  const names: Record<string, string> = { rent: "Rent", hpd: "HPD", geo: "Geo", around: "Around", old: "Old" };

  describe("listedDatasets", () => {
    test("leaves out plumbing, paused and unnamed datasets", () => {
      expect(
        listedDatasets(root, (k) => !!names[k])
          .map(([k]) => k)
          .sort(),
      ).toEqual(["hpd", "rent"]);
    });
    test("the donate page counts the same datasets", () => {
      expect(factsOf(root, (k) => names[k]).datasets).toBe(listedDatasets(root, (k) => !!names[k]).length);
    });
  });
});

describe("myLocation", () => {
  const fix = (lon: number, lat: number) =>
    ({
      getCurrentPosition: (ok: PositionCallback) =>
        ok({ coords: { longitude: lon, latitude: lat } } as GeolocationPosition),
    }) as unknown as Geolocation;
  const denied = {
    getCurrentPosition: (_: PositionCallback, no: PositionErrorCallback) => no({ code: 1 } as GeolocationPositionError),
  } as unknown as Geolocation;

  test("inside the five boroughs", () => {
    expect(inNyc(-73.9857, 40.7484)).toBe(true);
    expect(inNyc(-74.15, 40.58)).toBe(true);
    expect(inNyc(-118.24, 34.05)).toBe(false);
  });

  test("a fix in the city is kept; outside or denied gives null", async () => {
    expect(await locateMe(fix(-73.99, 40.73))).toEqual({ lon: -73.99, lat: 40.73 });
    expect(await locateMe(fix(-71.06, 42.36))).toBeNull();
    expect(await locateMe(denied)).toBeNull();
    expect(await locateMe(undefined)).toBeNull();
    forgetMe();
  });
});

describe("paint-first", () => {
  test("the entry and its chunks are fetched after the lead picture and first paint, with the page's nonce", () => {
    const code = paintFirstScript(
      "/assets/index-AB12.js",
      ["/assets/index-AB12.js", "/assets/routes-CD34.js", "/assets/routes-CD34.js"],
      "n0+/=",
    )!;
    expect(code).toContain(`import("/assets/index-AB12.js")`);
    expect(code).toContain(`["/assets/index-AB12.js","/assets/routes-CD34.js"]`);
    expect(code).toContain(`l.nonce="n0+/="`);
    expect(code).toContain("first-contentful-paint");
    expect(code).toContain("img[fetchpriority=high]");
    expect(code).toContain(`setTimeout(go,${PAINT_FIRST_MAX_MS})`);
    // A form sent before the app takes over is held, then sent again.
    expect(code).toContain(`addEventListener("submit",`);
    expect(code).toContain("__reactProps$");
    expect(code).toContain("requestSubmit()");
    // It parses as a script.
    expect(() => new Bun.Transpiler({ loader: "js" }).transformSync(code)).not.toThrow();
  });

  test("only this site's hashed files are named", () => {
    expect(paintFirstScript("https://elsewhere.test/x.js", [], "n")).toBeUndefined();
    expect(paintFirstScript('/assets/a.js"),alert(1)//', [], "n")).toBeUndefined();
    expect(paintFirstScript("/assets/a.js", ["/assets/b.js", "//elsewhere.test/c.js", "/assets/../d.js"], "n")).toContain(
      `["/assets/b.js"]`,
    );
  });
});

describe("site-origin", () => {
  const site = "https://example.org";

  test("another custom hostname redirects to SITE_ORIGIN, keeping the path and query", () => {
    expect(toSiteOrigin(new URL("https://www.example.org/b/1?x=1"), site)).toBe("https://example.org/b/1?x=1");
  });

  test("SITE_ORIGIN itself, workers.dev and local hosts are served as they are", () => {
    expect(toSiteOrigin(new URL("https://example.org/b/1"), site)).toBeUndefined();
    expect(toSiteOrigin(new URL(`https://app-staging.someone${".workers.dev"}/`), site)).toBeUndefined();
    expect(toSiteOrigin(new URL("http://localhost:5180/"), site)).toBeUndefined();
    expect(toSiteOrigin(new URL("https://www.example.org/"), undefined)).toBeUndefined();
  });
});

describe("staleChunk", () => {
  test("a chunk that is gone after a deploy is recognized in every browser's words", () => {
    expect(
      isChunkError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/QueryPanel-DCuYg3sq.js")),
    ).toBe(true);
    expect(isChunkError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkError(new TypeError("error loading dynamically imported module: https://x/assets/a.js"))).toBe(true);
    expect(isChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
  });

  test("it reloads once, and not again within 30 seconds", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    let n = 0;
    expect(reloadOnce(1_000_000, store, () => n++)).toBe(true);
    expect(reloadOnce(1_010_000, store, () => n++)).toBe(false);
    expect(reloadOnce(1_040_001, store, () => n++)).toBe(true);
    expect(n).toBe(2);
  });
});

describe("swipe", () => {
  const wheel = (deltaX: number, deltaY: number, ctrlKey = false) => ({ deltaX, deltaY, ctrlKey }) as WheelEvent;

  describe("a sideways swipe is the browser's Back, not a map move", () => {
    test("mostly sideways, no pinch", () => {
      expect(sideways(wheel(-40, 3))).toBe(true);
      expect(sideways(wheel(30, 0))).toBe(true);
    });
    test("scrolls, diagonals and pinches stay with the map", () => {
      expect(sideways(wheel(2, 40))).toBe(false);
      expect(sideways(wheel(20, 15))).toBe(false);
      expect(sideways(wheel(-40, 0, true))).toBe(false);
      expect(sideways(wheel(0, 0))).toBe(false);
    });
  });
});

describe("tips", () => {
  const at = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });

  describe("placeTip", () => {
    test("centres under the control when there is room", () => {
      const p = placeTip(at(500, 15, 40, 32), [120, 24], [1440, 900]);
      expect(p).toEqual({ x: 460, y: 15 + 32 + TIP_GAP, above: false });
    });

    test("shifts left to stay inside the window at the right edge (the theme switch)", () => {
      for (const vw of [1440, 1280, 1024]) {
        const p = placeTip(at(vw - 48, 15, 32, 32), [160, 24], [vw, 800]);
        expect(p.x + 160).toBe(vw - TIP_EDGE);
        expect(p.x).toBeGreaterThanOrEqual(TIP_EDGE);
      }
    });

    test("shifts right at the left edge", () => {
      expect(placeTip(at(2, 15, 20, 20), [200, 24], [1024, 800]).x).toBe(TIP_EDGE);
    });

    test("flips above when it would run past the bottom", () => {
      const p = placeTip(at(300, 770, 40, 24), [120, 24], [1024, 800]);
      expect(p.above).toBe(true);
      expect(p.y).toBe(770 - TIP_GAP - 24);
    });
  });

  describe("isRedundant", () => {
    test("drops a hint that repeats the label", () => {
      expect(isRedundant("Ask (⌘↵)", "Ask ⌘↵")).toBe(true);
      expect(isRedundant("Share", " share ")).toBe(true);
      expect(isRedundant("", "anything")).toBe(true);
    });
    test("keeps a hint that adds something, or the whole of a cut-off label", () => {
      expect(isRedundant("Switch to light mode", "")).toBe(false);
      expect(isRedundant("Donate to keep Pier free", "Donate")).toBe(false);
      expect(isRedundant("Flatbush Avenue", "Flatbush Avenue", true)).toBe(false);
    });
  });
});

describe("unavailable", () => {
  const page = (path: string) => new Request(`https://example.test${path}`, { headers: { accept: "text/html,*/*" } });

  describe("unavailable", () => {
    test("a page gets a scriptless 503 page with a retry link and its own policy", async () => {
      const r = unavailable(
        page("/b/1009720001?x=1"),
        new URL("https://example.test/b/1009720001?x=1"),
        new Error("boom"),
      );
      expect(r.status).toBe(503);
      expect(r.headers.get("retry-after")).toBe("30");
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
      const html = await r.text();
      expect(html).toContain('href="/b/1009720001?x=1"');
      expect(html).not.toContain("<script");
    });
    test("Spanish pages answer in Spanish", async () => {
      const html = await unavailable(page("/es/n/BK0302"), new URL("https://example.test/es/n/BK0302"), "x").text();
      expect(html).toContain('lang="es"');
    });
    test("data and API requests get a plain 503", () => {
      for (const path of ["/pub/manifest.json", "/api/v1/search"]) {
        const r = unavailable(page(path), new URL(`https://example.test${path}`), "x");
        expect(r.status).toBe(503);
        expect(r.headers.get("content-type")).toStartWith("text/plain");
      }
    });
  });
});

describe("with-asked", () => {
  test("a workspace view a question opened keeps the question in its link", () => {
    const href = withAsked("/?layers=help,boro&z=15.5/40.7359/-73.9911", "Free help near Union Square");
    const u = new URL(href, "https://x.test");
    expect(u.pathname).toBe("/");
    expect(u.searchParams.get("q")).toBe("Free help near Union Square");
    expect(u.searchParams.get("layers")).toBe("help,boro");
    expect(u.searchParams.get("z")).toBe("15.5/40.7359/-73.9911");
  });

  test("a hash and an existing question are kept as they are", () => {
    expect(withAsked("/?layers=asp#spot", "street cleaning on Broadway")).toMatch(
      /^\/\?layers=asp&q=street\+cleaning\+on\+Broadway#spot$/,
    );
    expect(withAsked("/?q=rent+in+astoria", "something else")).toBe("/?q=rent+in+astoria");
  });

  test("pages outside the workspace and empty words are left alone", () => {
    expect(withAsked("/b/1008350041#home-report", "350 5th Ave")).toBe("/b/1008350041#home-report");
    expect(withAsked("/s/the-building-not-the-block", "heat complaints in my building")).toBe("/s/the-building-not-the-block");
    expect(withAsked("/?layers=help", "  ")).toBe("/?layers=help");
  });
});

describe("start-examples", () => {
  test("each start-page example is a golden search", () => {
    const golden = new Set(CASES.map((c) => c.q));
    for (const g of GOALS) expect(golden.has(exampleOf(g)), exampleOf(g)).toBe(true);
  });
});

describe("optimize-deps", () => {
  const root = resolve(import.meta.dir, "../../..");
  const SKIP = /^(@bludhaven\/|node:|cloudflare:|virtual:|@tanstack\/react-start|maplibre-gl\/dist\/)/;
  const TYPE_ONLY = /^import\s+type\s/;

  test("every client dependency is in optimizeDeps.include", async () => {
    const cfg = await Bun.file(resolve(import.meta.dir, "../vite.config.ts")).text();
    const list = /OPTIMIZE = \[([\s\S]*?)\]/.exec(cfg)![1]!;
    const included = new Set([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]!));
    const missing = new Set<string>();
    const dirs = ["apps/web/src", "packages/map/src", "packages/charts/src", "packages/ui/src", "packages/schema/src", "packages/catalog/src"];
    for (const d of dirs)
      for await (const f of new Glob(`${d}/**/*.{ts,tsx}`).scan(root)) {
        if (f.includes("server") || f.endsWith(".gen.ts")) continue;
        for (const line of (await Bun.file(resolve(root, f)).text()).split("\n")) {
          if (TYPE_ONLY.test(line.trim())) continue;
          const m = /^\s*(?:(?:import|export)\b|\}).*\bfrom "([^"./][^"]*)"|^\s*import "([^"./][^"]*)"|\bimport\("([^"./][^"]*)"\)/.exec(line);
          const spec = m?.[1] ?? m?.[2] ?? m?.[3];
          if (!spec || SKIP.test(spec)) continue;
          const pkg = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]!;
          if (!included.has(spec) && !included.has(pkg)) missing.add(spec);
        }
      }
    expect([...missing]).toEqual([]);
  });
});
