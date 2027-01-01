// What the browser's events beacon actually carries (QA-154): the page view and the neighborhood,
// nothing finer, and a beacon the server accepts whole.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { parseEvents } from "../src/features/analytics/shape";

const sent: string[] = [];
const listeners: Record<string, (() => void)[]> = {};
let track: typeof import("../src/features/analytics/track");

// The fake browser globals are removed afterwards: bun runs every test file in one process, and a
// leftover `window` makes later files' modules believe they run in a browser.
const FAKED = ["window", "location", "matchMedia", "addEventListener", "navigator"] as const;
const before = new Map(FAKED.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
afterAll(() => {
  for (const [k, d] of before) {
    if (d) Object.defineProperty(globalThis, k, d);
    else delete (globalThis as Record<string, unknown>)[k];
  }
});

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.window = g;
  g.location = { pathname: "/b/1009720001" };
  g.matchMedia = () => ({ matches: false });
  g.addEventListener = (k: string, f: () => void) => {
    (listeners[k] ??= []).push(f);
  };
  Object.defineProperty(globalThis, "navigator", {
    value: {
      sendBeacon: (_u: string, body: string) => {
        sent.push(body);
        return true;
      },
    },
    configurable: true,
  });
  track = await import("../src/features/analytics/track");
});

const hide = () => {
  for (const f of listeners.pagehide ?? []) f();
};

test("a building page's beacon names the neighborhood and nothing finer, and passes the server's check", () => {
  sent.length = 0;
  track.trackView("/b/1009720001");
  track.trackArea("MN0601");
  hide();
  expect(sent).toHaveLength(1);
  const body = JSON.parse(sent[0]!);
  expect(sent[0]).not.toContain("1009720001");
  const ok = parseEvents(body);
  expect(ok?.p).toBe("/b/:id");
  expect(ok?.d).toBe("desktop");
  expect(ok?.l).toBe("en");
  // The view carries the tab's random visit id; the area count carries none, so it joins nothing.
  const ids = ok?.e.map((e) => ("qid" in e ? e.qid : undefined)) ?? [];
  expect(ids[0]).toMatch(/^[a-f0-9]{16}$/);
  expect(ids[1]).toBeUndefined();
  expect(ok?.e.map((e) => ("qid" in e ? { ...e, qid: "id" } : e))).toEqual([
    { k: "view", x: "/b/:id", qid: "id" },
    { k: "area", x: "nta:MN0601" },
  ]);
  expect(ok?.dropped).toEqual([]);
});

test("anything that isn't a neighborhood code is never sent", () => {
  sent.length = 0;
  for (const bad of ["36061004400", "1009720001", "mn0601", "MN0601; drop", ""]) track.trackArea(bad);
  hide();
  expect(sent).toHaveLength(0);
});

test("a detail with spaces or other characters is cleaned in the browser, so the server keeps it", () => {
  sent.length = 0;
  track.track("worth", "shown:311.Noise - Residential");
  hide();
  const body = JSON.parse(sent[0]!);
  expect(body.e[0].x).toBe("shown:311.Noise_-_Residential");
  expect(parseEvents(body)?.dropped).toEqual([]);
});

test("a question about a neighborhood made of several keeps the first, so the server keeps it", () => {
  sent.length = 0;
  track.trackQuestion("parse", "rent in Park Slope", "nta:BK0602+BK0603");
  track.trackQuestion("parse", "rent near here", "nta:not a code");
  hide();
  const body = JSON.parse(sent[0]!);
  expect(body.e.map((x: { place?: string }) => x.place)).toEqual(["nta:BK0602", undefined]);
  expect(parseEvents(body)?.dropped).toEqual([]);
});

test("the server drops one bad event and keeps the rest of the beacon", () => {
  const b = parseEvents({
    p: "/b/:id",
    d: "desktop",
    e: [
      { k: "view", x: "/b/:id" },
      { k: "worth", x: "shown:has space" },
      { k: "area", x: "nta:BK0302" },
    ],
  });
  expect(b?.e.map((x) => x.k)).toEqual(["view", "area"]);
  expect(b?.dropped).toEqual(["worth"]);
});

test("the beacon carries the page's site language, and the server keeps only the site's languages", () => {
  const g = globalThis as Record<string, unknown>;
  const was = g.location;
  g.location = { pathname: "/zh-hant/b/1009720001" };
  sent.length = 0;
  track.track("how");
  hide();
  g.location = was;
  const body: unknown = JSON.parse(sent[0] ?? "null");
  const ok = parseEvents(body);
  expect(ok?.p).toBe("/b/:id");
  expect(ok?.l).toBe("zh-hant");
  // An unknown language is left off; the beacon still counts.
  const odd = parseEvents({ p: "/b/:id", d: "phone", l: "fr", e: [{ k: "how" }] });
  expect(odd?.l).toBeUndefined();
  expect(odd?.e).toHaveLength(1);
});

test("the language offer's answers pass the server's check; anything else is dropped", () => {
  const b = parseEvents({
    p: "/",
    d: "phone",
    e: [{ k: "langoffer", x: "shown:zh-hans" }, { k: "langoffer", x: "yes:es" }, { k: "langoffer", x: "no:zh-hant" }, { k: "langoffer", x: "yes:fr" }, { k: "langoffer" }],
  });
  expect(b?.e.map((e) => ("x" in e ? e.x : ""))).toEqual(["shown:zh-hans", "yes:es", "no:zh-hant"]);
  expect(b?.dropped).toEqual(["langoffer", "langoffer"]);
});
