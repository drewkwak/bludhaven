// The performance pieces that are plain code: the client's manifest shape check (which replaced
// Effect's decoder in the browser) and the static-import scan the first-view budget (G15) walks.
import { expect, test } from "bun:test";
import { asDataset } from "../src/lib/data";
import { staticImports } from "../../../scripts/gates/imports";

test("asDataset passes a manifest through and rejects anything else", () => {
  const m = { schema_version: 1, dataset: "hpd", version: "v", cubes: {} };
  expect(asDataset(m)).toBe(m as never);
  for (const bad of [null, "x", {}, { dataset: "hpd" }, { dataset: 1, cubes: {} }, { dataset: "hpd", cubes: null }]) expect(() => asDataset(bad)).toThrow();
});

test("staticImports finds static chunk imports and skips dynamic ones", () => {
  const code = `import{a as b,c}from"./index-AB12.js";import"./side-CD34.js";export{x}from"./re-EF56.js";` +
    `const L=()=>import("./lazy-GH78.js");import*as ns from'./ns-IJ90.js'\nimport { d } from "./spaced-KL12.js";`;
  expect(staticImports(code).sort()).toEqual(["index-AB12.js", "ns-IJ90.js", "re-EF56.js", "side-CD34.js", "spaced-KL12.js"]);
});

test("Server-Timing counts reads, kept files and the isolate's first request", async () => {
  const { keptHit, timedRead, withTiming } = await import("../src/lib/timing.server");
  const page = () =>
    withTiming(async () => {
      await Promise.all([timedRead(async () => ({ size: 2048 })), timedRead(async () => ({ size: 1024 }))]);
      keptHit();
      return new Response("ok");
    });
  const first = (await page()).headers.get("server-timing")!;
  expect(first).toContain(`desc="2 reads, 3 KB, 1 kept, 0 edge"`);
  expect(first).toMatch(/^app;dur=[\d.]+, pub;dur=[\d.]+/);
  expect(first).toContain("isolate;desc=cold");
  expect((await page()).headers.get("server-timing")).toContain("isolate;desc=warm");
  // A response with fixed headers (a redirect) is copied, not dropped.
  const moved = await withTiming(() => Response.redirect("https://example.test/", 302));
  expect(moved.status).toBe(302);
  expect(moved.headers.get("server-timing")).toContain("0 reads");
});

test("the vitals beacon takes the server's isolate state, and lab browsers send none", async () => {
  const { isRobot, parseBeacon } = await import("../src/features/perf/shape");
  const m = [{ n: "TTFB", v: 120, r: "good", t: "navigate" }];
  expect(parseBeacon({ p: "/t/:id", d: "desktop", m, s: "cold" })?.s).toBe("cold");
  expect(parseBeacon({ p: "/t/:id", d: "desktop", m })).toBeDefined();
  expect(parseBeacon({ p: "/t/:id", d: "desktop", m, s: "hot" })).toBeUndefined();
  expect(isRobot("Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/133.0 Safari/537.36 Chrome-Lighthouse")).toBe(true);
  expect(isRobot("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/133.0 Safari/537.36")).toBe(true);
  expect(isRobot("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15")).toBe(false);
});

test("a slow tap is reported by the kind of control and area, never its words or record ids", async () => {
  const { parseBeacon } = await import("../src/features/perf/shape");
  const { scriptName, targetLabel } = await import("../src/features/perf/target");
  // A tiny element tree: closest() walks up to the first ancestor whose tag or role is in the selector.
  type El = { tagName: string; id?: string; role?: string; parent?: El };
  type Like = { tagName: string; id?: string; getAttribute(n: string): string | null; closest(sel: string): Like | null };
  const make = (e: El): Like => ({
    tagName: e.tagName.toUpperCase(),
    id: e.id,
    getAttribute: (n: string) => (n === "role" ? (e.role ?? null) : null),
    closest(sel: string) {
      for (let x: El | undefined = e; x; x = x.parent) {
        const names = sel.split(",");
        if (names.includes(x.tagName) || (x.role && names.includes(`[role=${x.role}]`))) return make(x);
      }
      return null;
    },
  });
  const panel: El = { tagName: "aside", id: "panel" };
  const svg: El = { tagName: "svg", parent: { tagName: "button", parent: panel } };
  expect(targetLabel(make(svg))).toBe("aside#panel>button");
  const canvas: El = { tagName: "canvas", parent: { tagName: "div", role: "application", parent: { tagName: "main", id: "lot-1009720001" } } };
  expect(targetLabel(make(canvas))).toBe("application>canvas");
  // An id with digits (a record) is dropped.
  expect(targetLabel(make({ tagName: "a", parent: { tagName: "nav", id: "bbl-1009720001" } }))).toBe("nav>a");
  expect(targetLabel(null)).toBeUndefined();
  expect(scriptName("https://example.test/assets/RentMap-C0ygYNBJ.js")).toBe("RentMap");
  expect(scriptName("")).toBeUndefined();
  const m = [{ n: "INP", v: 320, r: "needs-improvement", t: "navigate", a: { el: "application>canvas", i: 12, p: 90, d: 218, sc: "RentMap" } }];
  expect(parseBeacon({ p: "/", d: "phone", m })?.m[0]?.a?.el).toBe("application>canvas");
  expect(parseBeacon({ p: "/", d: "phone", m: [{ ...m[0], a: { ...m[0]!.a, el: "350 5th Ave" } }] })).toBeUndefined();
});

test("a layout shift is reported by what moved and the route it happened on", async () => {
  const { parseBeacon } = await import("../src/features/perf/shape");
  const { shiftLabel } = await import("../src/features/perf/target");
  type El = { tagName: string; id?: string; parent?: El };
  type Like = { tagName: string; id?: string; parentElement: Like | null; getAttribute(n: string): string | null; closest(sel: string): Like | null };
  // One object per element, so identity checks work as in the DOM.
  const seen = new Map<El, Like>();
  const make = (e: El): Like => {
    const had = seen.get(e);
    if (had) return had;
    const like: Like = {
      tagName: e.tagName.toUpperCase(),
      id: e.id,
      get parentElement() {
        return e.parent ? make(e.parent) : null;
      },
      getAttribute: () => null,
      closest(sel: string) {
        for (let x: El | undefined = e; x; x = x.parent) if (sel.split(",").includes(x.tagName)) return make(x);
        return null;
      },
    };
    seen.set(e, like);
    return like;
  };
  const main: El = { tagName: "main" };
  const img: El = { tagName: "img", parent: { tagName: "section", parent: { tagName: "div", parent: main } } };
  expect(shiftLabel(make(img))).toBe("main>section>img");
  expect(shiftLabel(make({ tagName: "div", parent: main }))).toBe("main>div");
  expect(shiftLabel(make({ tagName: "p", parent: { tagName: "aside", id: "dossier" } }))).toBe("aside#dossier>p");
  expect(shiftLabel(null)).toBeUndefined();

  const m = [{ n: "CLS", v: 180, r: "needs-improvement", t: "navigate", a: { el: "main>section>img", w: "/n/:id" } }];
  expect(parseBeacon({ p: "/", d: "phone", m })?.m[0]?.a).toEqual({ el: "main>section>img", w: "/n/:id" });
  // The route is a shape, never an address; a shift carries no timings.
  expect(parseBeacon({ p: "/", d: "phone", m: [{ ...m[0], a: { el: "main>div", w: "/n/BK0301" } }] })).toBeUndefined();
  expect(parseBeacon({ p: "/", d: "phone", m: [{ ...m[0], a: { el: "main>div", i: 1 } }] })).toBeUndefined();
  // A tap names its route too, and stays valid without one.
  const tap = { n: "INP", v: 320, r: "poor", t: "navigate", a: { el: "aside#dossier>button", i: 1, p: 2, d: 3 } };
  expect(parseBeacon({ p: "/b/:id", d: "phone", m: [{ ...tap, a: { ...tap.a, w: "/" } }] })?.m[0]?.a).toMatchObject({ w: "/" });
  expect(parseBeacon({ p: "/b/:id", d: "phone", m: [tap] })).toBeDefined();
  // Causes go with their metric only.
  expect(parseBeacon({ p: "/", d: "phone", m: [{ ...tap, n: "LCP" }] })).toBeUndefined();
});

test("a tap whose paint waited while the page was hidden is not counted as a slow tap", async () => {
  const { hiddenDuring } = await import("../src/features/perf/target");
  expect(hiddenDuring(1000, 9000, [4000])).toBe(true);
  expect(hiddenDuring(1000, 1300, [4000])).toBe(false);
  expect(hiddenDuring(5000, 5200, [4000])).toBe(false);
  expect(hiddenDuring(1000, 1300, [])).toBe(false);
});
