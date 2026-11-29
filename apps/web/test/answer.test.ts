import { afterEach, describe, expect, test } from "bun:test";
import { checkHeadline, DEFAULT_SEARCH, parseSearch, type AskAnswer, type ViewSearch } from "@bludhaven/schema";
import { bodyData, layoutOf, localAnswer, modelFollowups, nextViews, spreadRanks, suggestedLayer } from "../src/lib/answer";
import { askQuestion } from "../src/lib/ask";
import type { Frame, Resolved } from "../src/lib/view";
import type { EventFrame } from "../src/lib/eventFrame";

const how = { route: "decision" as const, models: [], cost: 0, ms: 1 };
const answer = (search: Record<string, string | number>, extra: Partial<AskAnswer> = {}): AskAnswer => ({ search, headline: "", assumptions: [], followups: [], how, ...extra });

const area = (value: number | null, change: number | null = null, clear = false) => ({ value, moe: null, top: false, xw: false, change, changeMoe: null, clear, k: 0 });
const fr: Frame = { ids: ["a", "b", "c", "d"], areas: [area(1000, 25, true), area(2000, 0), area(3000, 50, true), area(4000, 10)], breaks: [] };
const r = (lens: "amount" | "change") => ({ info: { entry: { periods: { 2010: "2006–10", 2024: "2020–24" } } }, lens, year: 2024, from: 2010, basis: "real-all" }) as unknown as Resolved;
const s = (p: Partial<ViewSearch> = {}): ViewSearch => ({ ...DEFAULT_SEARCH, lens: "amount", ...p });

describe("answer layouts", () => {
  test("follow the view, not the words", () => {
    expect(layoutOf(answer({}))).toBe("closest");
    expect(layoutOf(answer({ layers: "rent,boro" }, { refusal: "advice" }))).toBe("closest");
    expect(layoutOf(answer({ layers: "rent,boro", lens: "amount", rank: "top" }))).toBe("podium");
    expect(layoutOf(answer({ layers: "rent,boro", lens: "change" }))).toBe("delta");
    expect(layoutOf(answer({ layers: "rent,boro", lens: "amount", steps: "s.nycha~m.rent.around.0" }))).toBe("split");
    expect(layoutOf(answer({ layers: "hpd,boro", focus: "nta:BK0302" }))).toBe("figure");
    expect(layoutOf(answer({ layers: "evictions,boro", steps: "w.rent.vs.change" }))).toBe("scatter");
    expect(layoutOf(answer({ layers: "evictions,boro", steps: "w.rent.top.change" }))).toBe("split");
    expect(layoutOf(answer({ layers: "evictions,boro", steps: "w.rent.top.change" }))).toBe("split");
  });
});

describe("answer numbers come from the frame", () => {
  test("figure: the place against the city, and the city's spread", () => {
    const d = bodyData("figure", { search: s(), r: r("amount"), fr, working: new Set(["a", "b"]) });
    expect(d?.kind).toBe("figure");
    if (d?.kind !== "figure") return;
    expect(d.value).toBe(1500);
    expect(d.refs).toEqual([{ label: "City", value: 2500 }]);
    expect(d.range?.mine).toEqual([1250, 1750]);
    expect(d.areas).toBe(2);
  });
  test("delta: before and now from the change, median change against the city", () => {
    const d = bodyData("delta", { search: s({ lens: "change" }), r: r("change"), fr, working: new Set(["a", "c"]), placeName: "Here" });
    if (d?.kind !== "delta") throw new Error("not delta");
    expect(d.place.change).toBe(37.5);
    expect(d.place.now).toBe(2000);
    expect(d.place.before).toBe(1400);
    expect(d.city?.change).toBe(17.5);
    expect(d.clear).toBe(1);
    expect(d.from).toBe("2006–10");
  });
  test("podium: the three leaders and how many more are outlined", () => {
    const ranked = ["d", "c", "b", "a"].map((id, i) => ({ id, v: 4000 - i * 1000 }));
    const d = bodyData("podium", { search: s({ rank: "top" }), r: r("amount"), fr, ranked });
    if (d?.kind !== "podium") throw new Error("not podium");
    expect(d.rows.map((x) => x.id)).toEqual(["d", "c", "b"]);
    expect(d.more).toBe(1);
  });
  test("split: two groups side by side", () => {
    const d = bodyData("split", { search: s(), r: r("amount"), fr, groups: [{ label: "Near", ids: new Set(["a"]) }, { label: "Away", ids: new Set(["c", "d"]) }] });
    if (d?.kind !== "split") throw new Error("not split");
    expect(d.groups.map((g) => g.value)).toEqual([1000, 3500]);
  });
  test("scatter: both measures placed by rank, ties spread across the ranks they share", () => {
    const pairs = Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, a: i * 100, b: 1000 - i }));
    const d = bodyData("scatter", { search: s(), r: r("amount"), join: { pairs, rho: -1, level: "tract", a: { kind: "count", label: "evictions" }, b: { kind: "rent", label: "rent change" } } });
    if (d?.kind !== "scatter") throw new Error("not scatter");
    expect(d.points[0]).toMatchObject({ id: "t0", x: 1, y: 0, a: 0, b: 1000 });
    expect(spreadRanks([5, 5, 5, 9], ["c", "a", "b", "d"])).toEqual([2 / 3, 0, 1 / 3, 1]);
    expect([d.yUnit, d.xUnit]).toEqual(["count", "pct"]);
    expect(bodyData("scatter", { search: s(), r: r("amount"), join: { pairs: pairs.slice(0, 5), rho: null, level: "tract", a: { kind: "count", label: "x" }, b: { kind: "count", label: "y" } } })).toBeUndefined();
  });
  test("a count drawn by ZIP code is scoped by ZIP codes", () => {
    const ev = { dataset: "311", level: "zip", year: 2025, period: "2025", unit: "requests", categories: [], years: [2025],
      frame: { ids: ["10451", "10452", "11201"], areas: [area(10), area(30), area(60)], breaks: [] } } as unknown as EventFrame;
    const d = bodyData("figure", { search: s(), r: r("amount"), ev, working: new Set(["10451", "10452"]) });
    if (d?.kind !== "figure") throw new Error("not figure");
    expect(d.value).toBe(40);
    expect(d.share).toBe(0.4);
    expect(d.areaWord).toBe("ZIPs");
  });
  test("nothing to show until the data loads", () => {
    expect(bodyData("figure", { search: s(), r: r("amount") })).toBeUndefined();
    expect(bodyData("podium", { search: s(), r: r("amount"), fr })).toBeUndefined();
  });
});

describe("follow-ups", () => {
  test("views are patches of the same view, at most three", () => {
    const v = nextViews(s({ focus: "nta:BK0302" }), { placeName: "Bed-Stuy", focus: { kind: "nta", borough: "Brooklyn", boroughId: "36047" } });
    expect(v.map((x) => x.label)).toEqual(["Where it's highest in Bed-Stuy", "How rent changed in Bed-Stuy since 2010", "All of Brooklyn"]);
    expect(v[2]!.patch.focus).toBe("borough:36047");
    expect(nextViews(s({ rank: "top" }), {})[0]!.patch.rank).toBe("bottom");
  });
  test("a follow-up view gets a checked headline and no model", () => {
    const a = localAnswer(answer({ layers: "rent,boro" }), "Where it's highest", s({ rank: "top" }));
    expect(checkHeadline(a.headline)).toBeUndefined();
    expect(a.headline).toContain("{top}");
    expect(a.how).toMatchObject({ route: "local", cost: 0, models: [] });
    expect(parseSearch(a.search).rank).toBe("top");
  });
  test("compile's own templates give way to the views", () => {
    const a = answer({ layers: "rent,boro" }, { followups: ["Where in Brooklyn is it highest?", "How has rent changed in Bed-Stuy since 2010?", "Is it near the subway?"], how: { ...how, route: "model" } });
    expect(modelFollowups(a)).toEqual(["Is it near the subway?"]);
  });
  test("a fallback suggestion opens its dataset", () => {
    expect(suggestedLayer("Show violations on the map (HPD Violations)", { hpd: { name: "HPD Violations" }, boro: { name: "Boroughs" } })).toBe("hpd");
    expect(suggestedLayer("Something else", { hpd: { name: "HPD Violations" } })).toBeUndefined();
  });
});

describe("streamed answers", () => {
  const real = globalThis.fetch;
  afterEach(() => { globalThis.fetch = real; });
  test("steps arrive before the answer, split across chunks", async () => {
    const lines = [JSON.stringify({ type: "step", text: "Clef-flash is reading the question" }), JSON.stringify({ type: "answer", answer: answer({ layers: "rent,boro" }) })].join("\n") + "\n";
    const body = new ReadableStream<Uint8Array>({ start(c) { const b = new TextEncoder().encode(lines); c.enqueue(b.slice(0, 17)); c.enqueue(b.slice(17)); c.close(); } });
    globalThis.fetch = (async () => new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8" } })) as unknown as typeof fetch;
    const steps: string[] = [];
    const a = await askQuestion("rent in bed stuy", {}, undefined, false, (x) => steps.push(x));
    expect(steps).toEqual(["Clef-flash is reading the question"]);
    expect(a.q).toBe("rent in bed stuy");
    expect(a.search.layers).toBe("rent,boro");
  });
  test("plain JSON still works", async () => {
    globalThis.fetch = (async () => Response.json(answer({}))) as unknown as typeof fetch;
    expect((await askQuestion("x", {})).search).toEqual({});
  });
  test("an error line ends the stream", async () => {
    globalThis.fetch = (async () => new Response(`${JSON.stringify({ type: "error", title: "Ask is unavailable right now" })}\n`, { headers: { "content-type": "application/x-ndjson" } })) as unknown as typeof fetch;
    expect(askQuestion("x", {})).rejects.toThrow("Ask is unavailable right now");
  });
});
