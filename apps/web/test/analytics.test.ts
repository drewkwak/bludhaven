import { beforeAll, describe, expect, mock, test } from "bun:test";
import { QUESTION_BLOBS, QUESTION_DOUBLES, type AskAnswer } from "@bludhaven/schema";
import { parseEvents } from "../src/features/analytics/shape";
import { shortLink, sourceOf, withoutMarker } from "../src/features/analytics/from";
import { buildReport, clusterIndex, reportHtml, reportMarkdown, terms, type QuestionRec } from "../src/features/analytics/report";

// The server module reads its bindings from cloudflare:workers; here they are recorders.
const written: { q: AnalyticsEngineDataPoint[]; e: AnalyticsEngineDataPoint[] } = { q: [], e: [] };
void mock.module("cloudflare:workers", () => ({
  env: { QUESTIONS: { writeDataPoint: (p: AnalyticsEngineDataPoint) => written.q.push(p) }, EVENTS: { writeDataPoint: (p: AnalyticsEngineDataPoint) => written.e.push(p) } },
}));
let log: typeof import("../src/features/analytics/log.server");
beforeAll(async () => { log = await import("../src/features/analytics/log.server"); });

const answer = (x: Partial<AskAnswer>): AskAnswer => ({ search: {}, headline: "", assumptions: [], followups: [], how: { route: "decision", models: [], cost: 0, ms: 1 }, ...x });

describe("question log", () => {
  test("a row redacts, keeps the place coarse and follows the C12 column order", () => {
    const p = log.questionPoint({ q: "Violations at 350 5th Ave apt 4B, call 212-555-0100", outcome: "answered", route: "decision", place: "bbl:3018250031", models: ["@cf/cloudflare/clef-flash", "meta/muse-ember-1.0"], ms: 900, cost: 0.0003, units: 1 });
    const b = Object.fromEntries(QUESTION_BLOBS.map((k, i) => [k, p.blobs![i]]));
    expect(b.display).toBe("Violations at [address] [unit], call [phone]");
    expect(b.text).toBe("violations at [address] [unit] call [phone]");
    expect(b.place).toBe("");
    expect(b.models).toBe("clef-flash>muse-ember");
    expect(p.doubles).toHaveLength(QUESTION_DOUBLES.length);
    expect(p.indexes).toEqual(["answered"]);
  });

  test("outcomes", () => {
    expect(log.outcomeOf(answer({ refusal: "private_person" }))).toEqual({ outcome: "refused", reason: "private_person" });
    expect(log.outcomeOf(answer({ how: { route: "fallback", models: [], cost: 0, ms: 1 } }), "month")).toEqual({ outcome: "capped", reason: "month" });
    expect(log.outcomeOf(answer({ how: { route: "fallback", models: [], cost: 0, ms: 1 } }), "down")).toEqual({ outcome: "error", reason: "down" });
    expect(log.outcomeOf(answer({ search: { layers: "rent" } }))).toEqual({ outcome: "answered", reason: "" });
    expect(log.outcomeOf(answer({}))).toEqual({ outcome: "unanswered", reason: "no_match" });
  });

  test("the grammar call leaves the place out", () => {
    expect(log.grammarOf({ op: "rank", m: "rent", lens: "change", focus: "nta:BK0302", sel: "tract:36047042500", rank: "top" })).toBe("op=rank;m=rent;lens=change;rank=top");
    expect(log.placeOf({ focus: "nta:BK0302" })).toBe("nta:BK0302");
    expect(log.placeOf({ sel: "tract:36047042500,tract:36047042600" })).toBe("tract:36047042500");
  });

  test("the session hash changes every day and needs a session", async () => {
    const sid = crypto.randomUUID();
    const a = await log.sessionHash(sid, new Date("2026-11-29T10:00:00Z"));
    expect(a).toMatch(/^[0-9a-f]{12}$/);
    expect(await log.sessionHash(sid, new Date("2026-11-29T23:00:00Z"))).toBe(a);
    expect(await log.sessionHash(sid, new Date("2026-11-30T01:00:00Z"))).not.toBe(a);
    expect(await log.sessionHash(undefined)).toBe("");
  });

  test("the events route stores clicks, and typed questions in the log, with no address words", async () => {
    written.q.length = 0;
    written.e.length = 0;
    const body = { p: "/", d: "desktop", e: [
      { k: "view", x: "/t/:id" }, { k: "followup", x: "ask", qid: "0123456789abcdef" },
      { k: "question", path: "parse", q: "rent in Astoria", place: "nta:QN0101" }, { k: "question", path: "address", q: "350 5th Ave" },
    ] };
    const r = await log.eventsResponse(new Request("https://x/api/v1/events", { method: "POST", body: JSON.stringify(body) }));
    expect(r.status).toBe(204);
    expect(written.e.map((p) => p.blobs![0])).toEqual(["view", "followup"]);
    expect(written.q.map((p) => p.blobs![QUESTION_BLOBS.indexOf("display")])).toEqual(["rent in Astoria", "[address]"]);
    expect(written.q[0]!.blobs![QUESTION_BLOBS.indexOf("route")]).toBe("parse");
  });
});

describe("visits by neighborhood (ADR 0030)", () => {
  test("an area visit is stored as a bare neighborhood count, with no session", async () => {
    written.e.length = 0;
    const body = { p: "/b/:id", d: "phone", e: [{ k: "area", x: "nta:MN0502" }] };
    const r = await log.eventsResponse(new Request("https://x/api/v1/events", { method: "POST", body: JSON.stringify(body), headers: { cookie: `bh_s=${crypto.randomUUID()}` } }));
    expect(r.status).toBe(204);
    const [p] = written.e;
    expect(p!.blobs![0]).toBe("area");
    expect(p!.blobs![3]).toBe("nta:MN0502");
    expect(p!.blobs![5]).toBe("");
  });

  test("the beacon refuses anything finer than a neighborhood", () => {
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "area", x: "nta:BK0302" }] })).toBeTruthy();
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "area", x: "tract:36047042500" }] })).toBeUndefined();
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "area", x: "bbl:1008350041" }] })).toBeUndefined();
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "area" }] })).toBeUndefined();
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "area", x: "nta:BK0302", qid: "0123456789abcdef" }] })).toBeUndefined();
  });

  test("the report ranks neighborhoods and keeps them out of the click list", () => {
    const ev = (detail: string, w: number) => ({ kind: "area", route: "/t/:id", detail, qid: "", w });
    const r = buildReport({ questions: [], events: [ev("nta:BK0302", 2), ev("nta:MN0502", 5), ev("nta:BK0302", 1)], vitals: [], now: Date.now() });
    expect(r.product.areas).toEqual([{ nta: "MN0502", n: 5 }, { nta: "BK0302", n: 3 }]);
    expect(r.product.events.some((x) => x.kind === "area")).toBe(false);
    expect(reportHtml(r)).toContain('<a href="/n/MN0502">MN0502</a>');
    expect(reportMarkdown(r)).toContain("- MN0502: 5");
  });
});

describe("events beacon", () => {
  test("accepts what the app sends and refuses the rest", () => {
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "view", x: "/" }] })).toBeTruthy();
    expect(parseEvents({ p: "/t/36047042500", d: "desktop", e: [{ k: "view" }] })).toBeUndefined();
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "click" }] })).toBeUndefined();
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "drill", qid: "nope" }] })).toBeUndefined();
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "question", path: "parse", q: "x".repeat(301) }] })).toBeUndefined();
    expect(parseEvents({ p: "/", d: "desktop", e: [{ k: "question", path: "parse", q: "x", place: "bbl:1" }] })).toBeUndefined();
    expect(parseEvents({ p: "/", d: "desktop", e: [] })).toBeUndefined();
  });
});

describe("report", () => {
  const now = Date.parse("2026-11-29T12:00:00Z");
  const day = 86_400_000;
  const q = (text: string, outcome: string, at: number, session = "s1", extra: Partial<QuestionRec> = {}): QuestionRec => ({
    text, display: text, outcome, route: "decision", reason: outcome === "refused" ? "no_data" : outcome === "unanswered" ? "no_match" : "", template: "", grammar: "op=rank;m=rent",
    session, qid: "", ms: 800, cost: 0.0003, w: 1, at, ...extra,
  });
  const qs: QuestionRec[] = [
    ...["a", "b", "c", "d"].map((s) => q("rent in astoria", "answered", now - day, s, { qid: `q${s}` })),
    q("noise complaints in astoria", "answered", now - 2 * day),
    ...["a", "b", "c"].map((s) => q("bike lanes near prospect park", "unanswered", now - day, s)),
    q("bike lanes prospect park", "unanswered", now - day, "d"),
    q("school ratings in park slope", "refused", now - day),
    ...["a", "b", "c", "d"].map((s) => q("bike lanes in queens", "answered", now - 3 * day, s)),
    q("rent in astoria", "answered", now - 10 * day),
  ];

  test("top questions, trending terms, support-next clusters and rates", () => {
    const r = buildReport({ questions: qs, events: [{ kind: "followup", route: "/", detail: "ask", qid: "qa", w: 1 }, { kind: "view", route: "/", detail: "/", qid: "", w: 5 }], vitals: [], now });
    expect(r.totals.questions).toBe(14);
    expect(r.top[0]).toEqual({ q: "rent in astoria", n: 4, outcome: "answered" });
    expect(r.supportNext[0]!.title).toBe("bike lanes near prospect park");
    expect(r.supportNext[0]!.n).toBe(4);
    expect(r.supportNext[0]!.sessions).toBe(4);
    expect(r.trending.some((t) => t.term === "bike lanes" && t.isNew)).toBe(true);
    expect(r.totals.followupRate).toBeGreaterThan(0);
    expect(r.product.views).toEqual([{ route: "/", n: 5 }]);
    expect(reportMarkdown(r)).toContain("## What to support next");
    expect(reportHtml(r)).toContain("bike lanes near prospect park");
    expect(reportHtml(undefined)).toContain("No report yet");
  });

  test("the page escapes question text", () => {
    const r = buildReport({ questions: [q("<script>x</script>", "unanswered", now - day)], events: [], vitals: [], now });
    expect(reportHtml(r)).not.toContain("<script>x");
  });

  test("clusters by vectors when given, else by words", () => {
    expect(clusterIndex(["a b", "c d", "e f"], [[1, 0], [0.99, 0.05], [0, 1]])).toEqual([0, 0, 1]);
    expect(clusterIndex(["bike lanes near prospect park", "bike lanes prospect park", "school ratings"])).toEqual([0, 0, 1]);
  });

  test("terms drop stop words and tags", () => {
    expect(terms("how many evictions near [address] in 2024")).toEqual(["evictions"]);
  });
});

describe("where a visit came from", () => {
  test("pier.nyc/ig sends to the home page, marked; other paths are left alone", () => {
    expect(shortLink(new URL("https://pier.nyc/ig"))).toBe("https://pier.nyc/?from=ig");
    expect(shortLink(new URL("https://pier.nyc/ig/"))).toBe("https://pier.nyc/?from=ig");
    expect(shortLink(new URL("https://pier.nyc/igloo"))).toBeUndefined();
    expect(shortLink(new URL("https://pier.nyc/help"))).toBe("https://pier.nyc/benefits");
    expect(shortLink(new URL("https://pier.nyc/help/?lang=es"))).toBe("https://pier.nyc/benefits?lang=es");
    expect(shortLink(new URL("https://pier.nyc/helpers"))).toBeUndefined();
    expect(shortLink(new URL("https://pier.nyc/"))).toBeUndefined();
  });

  test("the marker wins; otherwise the referring host only, never the page", () => {
    expect(sourceOf("?from=ig", "https://www.google.com/search?q=x", "pier.nyc")).toBe("ig");
    expect(sourceOf("", "https://www.google.com/search?q=heat", "pier.nyc")).toBe("site:google.com");
    expect(sourceOf("", "https://l.instagram.com/?u=https%3A%2F%2Fpier.nyc", "pier.nyc")).toBe("site:instagram.com");
    expect(sourceOf("", "https://lm.facebook.com/l.php", "pier.nyc")).toBe("site:facebook.com");
  });

  test("no referrer is a direct visit; this site and odd referrers count as nothing", () => {
    expect(sourceOf("", "", "pier.nyc")).toBe("direct");
    expect(sourceOf("", "https://pier.nyc/b/1009720001", "pier.nyc")).toBeUndefined();
    expect(sourceOf("", "https://www.pier.nyc/", "pier.nyc")).toBeUndefined();
    expect(sourceOf("", "not a url", "pier.nyc")).toBeUndefined();
    expect(sourceOf("?from=other", "", "pier.nyc")).toBe("direct");
  });

  test("the marker comes off the address bar and nothing else does", () => {
    expect(withoutMarker("https://pier.nyc/?from=ig")).toBe("/");
    expect(withoutMarker("https://pier.nyc/?from=ig&q=rats#top")).toBe("/?q=rats#top");
    expect(withoutMarker("https://pier.nyc/?q=rats")).toBeUndefined();
  });

  test("the server keeps a from event", () => {
    expect(parseEvents({ p: "/", d: "phone", e: [{ k: "from", x: "ig" }, { k: "from", x: "site:google.com" }] })?.e.length).toBe(2);
  });
});
