import { parseSearch } from "@bludhaven/schema";
import { describe, expect, test } from "bun:test";
import type { AskCatalog, AskDataset } from "../../src/ask/catalog";
import { compile, rentGuard, yearOutside } from "../../src/ask/compile";
import { comparedPlaces, decide, nychaWords, shortlist, type RunAI } from "../../src/ask/decide";
import { parseQuestion } from "../../src/lib/parse";
import { CASES, type Case } from "./cases";
import { caseProblems, grade } from "./grade";

const ds = (id: string, kind: "rent" | "count", categories: { key: string; label: string }[] = []): AskDataset =>
  ({ id, name: id, noun: id === "rent" ? "median rent" : "things", kind, levels: ["tract", "nta"], years: [2000, 2024], categories, words: [] });
const datasets = [ds("rent", "rent"), ds("dcwp", "count", [{ key: "trd", label: "Tobacco Retail Dealer" }, { key: "ecd", label: "Electronic Cigarette Dealer" }]), ds("evictions", "count"), { ...ds("311x", "count", [{ key: "noise", label: "Noise" }]), levels: ["tract", "nta", "zip"] }, { ...ds("zips", "count"), levels: ["zip"] }];
const cat: AskCatalog = {
  version: "test", datasets, byId: new Map(datasets.map((d) => [d.id, d])),
  places: {
    tract: {},
    nta: { BK0301: ["Bedford-Stuyvesant (West)", "Brooklyn", 0, 0], BK0302: ["Bedford-Stuyvesant (East)", "Brooklyn", 0, 0], BK0401: ["Bushwick (West)", "Brooklyn", 0, 0] },
    borough: { "36047": ["Brooklyn", 0, 0], "36005": ["Bronx", 0, 0] },
  },
};
const view = (spec: Parameters<typeof compile>[1], q: string) => {
  const c = compile(cat, spec, q);
  if (!c.ok) throw new Error(c.error);
  return { search: c.search, headline: c.headline };
};
const byQ = (q: string) => CASES.find((c) => c.q === q)!;

describe("Ask-3 grading", () => {
  test("noise311 counts for noise, but only for all hours", () => {
    const n311 = { ...ds("noise311", "count", [{ key: "day", label: "Day" }, { key: "night", label: "Night" }]), levels: ["tract", "nta", "zip"] };
    const both: AskCatalog = { ...cat, datasets: [...datasets, n311], byId: new Map([...datasets, n311].map((d) => [d.id, d])) };
    const c = byQ("noise complaints in Bushwick, Brooklyn");
    const q = (spec: Parameters<typeof compile>[1]) => { const r = compile(both, spec, c.q); if (!r.ok) throw new Error(r.error); return { search: r.search, headline: r.headline }; };
    expect(grade(both, c, q({ dataset: "noise311", place: "bushwick" })).ok).toBe(true);
    expect(grade(both, c, q({ dataset: "noise311", cat: "night", place: "bushwick" })).ok).toBe(false);
    expect(grade(both, c, q({ dataset: "311x", cat: "noise", place: "bushwick" })).ok).toBe(true);
  });

  test("there are 192 cases with unique ids (170 from the Ask plan, 22 narrower record sets)", () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(192);
  });
  test("a right view passes, a wrong field fails with a reason", () => {
    const c = byQ("smoke shops in Bed-Stuy");
    expect(grade(cat, c, view({ dataset: "dcwp", cat: "trd", place: "bed stuy" }, c.q)).ok).toBe(true);
    const wrong = grade(cat, c, view({ dataset: "dcwp", cat: "ecd", place: "bed stuy" }, c.q));
    expect(wrong.ok).toBe(false);
    expect(wrong.why[0]).toContain("cat");
    expect(grade(cat, c, view({ dataset: "dcwp", cat: "trd", place: "bed stuy", rank: "top" }, c.q)).why[0]).toContain("rank");
    // One half of a split neighborhood still counts.
    expect(grade(cat, c, { ...view({ dataset: "dcwp", cat: "trd" }, c.q), search: { ...view({ dataset: "dcwp", cat: "trd" }, c.q).search, focus: "nta:BK0302" } }).ok).toBe(true);
  });
  test("a compare view passes when the asked place is any of the selected places", () => {
    const c = byQ("smoke shops in Bed-Stuy");
    const both = view({ dataset: "dcwp", cat: "trd", places: ["Bushwick (West)", "Bedford-Stuyvesant (West)"] }, c.q);
    expect(grade(cat, c, both).ok).toBe(true);
    const other = view({ dataset: "dcwp", cat: "trd", places: ["Brooklyn", "Bronx"] }, c.q);
    expect(grade(cat, c, other).ok).toBe(false);
  });
  test("refusals and alternates", () => {
    const pizza = byQ("best pizza in NY");
    expect(grade(cat, pizza, { refusal: "advice" }).ok).toBe(true);
    expect(grade(cat, pizza, { refusal: "no_data" }).ok).toBe(true);
    expect(grade(cat, pizza, { refusal: "outside_nyc" }).ok).toBe(false);
    expect(grade(cat, byQ("rent in Hoboken"), view({ dataset: "rent" }, "rent in Hoboken")).ok).toBe(false);
  });
  test("an unbound number fails even when the view is right", () => {
    const c = byQ("evictions in Brooklyn in 2019");
    const v = view({ dataset: "evictions", place: "brooklyn", year: 2019 }, c.q);
    expect(grade(cat, c, v).ok).toBe(true);
    expect(grade(cat, c, { ...v, headline: "Evictions in {place} hit 4,000" }).unboundNumber).toBe(true);
  });
  test("cases the catalog cannot pose are reported, not graded", () => {
    expect(caseProblems(cat, byQ("shootings in Brownsville")).length).toBeGreaterThan(0);
    expect(caseProblems(cat, byQ("smoke shops in Bed-Stuy"))).toEqual([]);
  });
  test("the decision path runs end to end on a stub model", async () => {
    const run: RunAI = async (_m, input) => {
      const qs = Object.keys((input as { questions: Record<string, unknown> }).questions);
      const answers: Record<string, unknown> = {};
      for (const k of qs) answers[k] = ({ kind: { choice: "data", probabilities: { data: 0.9 } }, dataset: { choice: "dcwp", probabilities: { dcwp: 0.9 } }, cat: { choice: "trd", probabilities: { trd: 0.8 } } } as Record<string, unknown>)[k] ?? { choice: "none", probabilities: { none: 0.9 } };
      return { answers, usage: { prompt_tokens: 100 } };
    };
    const c: Case = byQ("smoke shops in Bed-Stuy");
    const d = await decide(run, cat, c.q);
    const r = compile(cat, d.spec!, c.q);
    expect(r.ok && grade(cat, c, { search: r.search, headline: r.headline }).ok).toBe(true);
  });
  test("follow-ups, CJK and an NYC place called outside NYC go to the small model", async () => {
    const stub = (kind: string): RunAI => async () => ({ answers: { kind: { choice: kind, probabilities: { [kind]: 0.9 } } }, usage: {} });
    expect((await decide(stub("data"), cat, "show evictions instead", "q=rent+in+bushwick")).unsure).toBe("follow-up");
    expect((await decide(stub("data"), cat, "布鲁克林的驱逐案件")).unsure).toBe("non-Latin script");
    expect((await decide(stub("outside_nyc"), cat, "smoke shops in Bushwick")).unsure).toContain("NYC place");
    expect((await decide(stub("outside_nyc"), cat, "rent in Hoboken")).refusal).toBe("outside_nyc");
  });
  test("joins: both datasets, checked, with our own template", () => {
    const c = byQ("evictions in neighborhoods where rent rose the most");
    const r = compile(cat, { dataset: "evictions", join: { dataset: "rent", lens: "change", cmp: "top" }, headline: "Evictions soar where rent rose" }, c.q);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.search.steps).toBe("w.rent.top.change");
    expect(r.headline).toBe("{inValue} things per tract in tracts where rent rose the most, vs {outValue} elsewhere in {place} ({period}).");
    expect(r.assumptions.join(" ")).toContain("top fifth");
    expect(grade(cat, c, { search: r.search, headline: r.headline }).ok).toBe(true);
    // Only one of the two datasets now fails, and a refusal does too.
    expect(grade(cat, c, view({ dataset: "evictions" }, c.q)).why[0]).toContain("no join");
    expect(grade(cat, c, { refusal: "no_data" }).ok).toBe(false);
    // A join on a single-dataset case is a stray join.
    expect(grade(cat, byQ("evictions in Brooklyn in 2019"), view({ dataset: "evictions", place: "brooklyn", year: 2019, join: { dataset: "dcwp", cmp: "any" } }, "x")).ok).toBe(false);
  });
  test("the compiler refuses joins the app cannot draw", () => {
    const err = (j: Parameters<typeof compile>[1]) => { const r = compile(cat, j, "q"); return r.ok ? "" : r.error; };
    expect(err({ dataset: "evictions", join: { dataset: "nope", cmp: "top" } })).toContain("unknown join dataset");
    expect(err({ dataset: "evictions", join: { dataset: "evictions", cmp: "top" } })).toContain("two different");
    expect(err({ dataset: "dcwp", cat: "trd", join: { dataset: "dcwp", cat: "ecd", cmp: "any" } })).toBe("");
    expect(err({ dataset: "evictions", join: { dataset: "rent", cmp: "any" } })).toContain("every tract has rent");
    expect(err({ dataset: "evictions", join: { dataset: "311x", cat: "heat", cmp: "any" } })).toContain("not a category");
    expect(err({ dataset: "evictions", join: { dataset: "zips", cmp: "top" } })).toContain("no level in common");
    // A ZIP-only dataset joins another at ZIP codes when both publish them.
    const z = compile(cat, { dataset: "zips", join: { dataset: "311x", cat: "noise", cmp: "vs" } }, "liquor vs noise");
    expect(z.ok && z.search.level).toBe("zip");
    expect(z.ok && z.assumptions.join(" ")).toContain("Joined by ZIP code");
    expect(err({ dataset: "rent", nycha: "around", join: { dataset: "evictions", cmp: "top" } })).toContain("not both");
    const vs = compile(cat, { dataset: "311x", cat: "noise", place: "bed stuy", join: { dataset: "dcwp", cmp: "vs" } }, "noise vs smoke shops in bed stuy");
    expect(vs.ok && vs.headline).toBe("Noise things and things by tract in {place}: {corr} rank correlation.");
  });
  test("public housing relations from the words", () => {
    expect(nychaWords("rent away from public housing in Brooklyn")).toBe("outside");
    expect(nychaWords("shootings near public housing")).toBe("around");
    expect(nychaWords("rent inside NYCHA developments")).toBe("inside");
    expect(nychaWords("compare rent near and away from NYCHA")).toBe("compare");
  });
  test("Clef sends a two-dataset question to the small model", async () => {
    const run: RunAI = async () => ({ answers: { kind: { choice: "data", probabilities: { data: 0.9 } }, join: { choice: "two", probabilities: { two: 0.8 } }, dataset: { choice: "evictions", probabilities: { evictions: 0.9 } } }, usage: {} });
    expect((await decide(run, cat, "evictions where rent rose")).unsure).toContain("join");
  });
  test("one apartment always refuses; a rent question never becomes sales", async () => {
    const never: RunAI = async () => { throw new Error("no model should run"); };
    expect((await decide(never, cat, "how much is the rent for apartment 4B at 120 Broadway")).refusal).toBe("no_data");
    expect((await decide(never, cat, "rent in unit #12C", "q=rent")).refusal).toBe("no_data");
    expect((await decide(never, cat, "rent in buildings with 4 units")).refusal).toBeUndefined();
    const big: AskCatalog = { ...cat, byId: new Map([...cat.byId, ["dof-condominium-comparable-5", ds("dof-condominium-comparable-5", "count")], ["sales", ds("sales", "count")]]) };
    const r = compile(big, { dataset: "dof-condominium-comparable-5", rank: "top", lens: "change" }, "where in Staten Island are rents highest");
    expect(r.ok && grade(big, byQ("where in Staten Island are rents highest"), { search: r.search, headline: r.headline }).why.filter((w) => !w.startsWith("place"))).toEqual([]);
    const s = compile(big, { dataset: "sales" }, "condo sales near rentals");
    expect(s.ok && s.search.layers).toBe("sales,boro");
  });
  test("a named kind of complaint never stays on plain 311", () => {
    const big: AskCatalog = { ...cat, byId: new Map([...cat.byId, ["311", { ...ds("311", "count"), levels: ["zip"] }]]) };
    const r = compile(big, { dataset: "311", rank: "top", place: "bronx" }, "which bronx neighborhoods had the most noise complaints last year");
    expect(r.ok && parseSearch(r.search).layers[0]).toBe("311x");
    expect(r.ok && r.search.cat).toBe("noise");
    const all = compile(big, { dataset: "311", place: "bronx" }, "how many 311 requests in the bronx");
    expect(all.ok && parseSearch(all.search).layers[0]).toBe("311");
  });
  test("a catalog over 255 datasets still fits the decision model, and its failure falls through", async () => {
    const many = [...datasets, ...Array.from({ length: 400 }, (_, i) => ds(`t2x${i}`, "count"))];
    const big: AskCatalog = { ...cat, datasets: many, byId: new Map(many.map((d) => [d.id, d])) };
    const { list } = shortlist(big, "evictions in the Bronx");
    expect(list.length).toBeLessThanOrEqual(254);
    expect(list.map((d) => d.id)).toContain("rent");
    expect(list.some((d) => d.id.startsWith("t2x"))).toBe(false);
    const failing: RunAI = async () => { throw new Error("3030: Dictionary should have at most 255 items"); };
    expect((await decide(failing, big, "evictions in the Bronx")).unsure).toContain("decision model failed");
  });
  test("a day and night split is only asked about when the question says when", async () => {
    const n311 = { ...ds("noise311", "count", [{ key: "day", label: "Day" }, { key: "night", label: "Night" }, { key: "unknown", label: "Unknown" }]), levels: ["tract", "nta", "zip"] };
    const both: AskCatalog = { ...cat, datasets: [...datasets, n311], byId: new Map([...datasets, n311].map((d) => [d.id, d])) };
    let calls = 0;
    const run: RunAI = async (_m, input) => {
      calls++;
      const qs = Object.keys((input as { questions: Record<string, unknown> }).questions);
      const all: Record<string, unknown> = { kind: { choice: "data", probabilities: { data: 0.9 } }, dataset: { choice: "noise311", probabilities: { noise311: 0.9 } }, cat: { choice: "night", probabilities: { night: 0.9 } } };
      return { answers: Object.fromEntries(qs.map((k) => [k, all[k] ?? { choice: "none", probabilities: { none: 0.9 } }])), usage: {} };
    };
    expect((await decide(run, both, "noise complaints in Bushwick")).spec?.cat).toBeUndefined();
    expect(calls).toBe(1);
    expect((await decide(run, both, "noise complaints at night in Bushwick")).spec?.cat).toBe("night");
    expect(calls).toBe(3);
  });
  test("a stray ranking is dropped when the question has no ranking word", async () => {
    const run: RunAI = async (_m, input) => {
      const qs = Object.keys((input as { questions: Record<string, unknown> }).questions);
      const all: Record<string, unknown> = { kind: { choice: "data", probabilities: { data: 0.9 } }, dataset: { choice: "evictions", probabilities: { evictions: 0.9 } }, rank: { choice: "top", probabilities: { top: 0.8 } } };
      return { answers: Object.fromEntries(qs.map((k) => [k, all[k] ?? { choice: "none", probabilities: { none: 0.9 } }])), usage: {} };
    };
    expect((await decide(run, cat, "evictions in the Bronx")).spec?.rank).toBeUndefined();
    expect((await decide(run, cat, "where are the most evictions")).spec?.rank).toBe("top");
  });
});

describe("context the models dropped", () => {
  test("a start year with change words is a change, even when the view it edits was an amount", () => {
    const r = compile(cat, { dataset: "rent", place: "bushwick", from: 2010, lens: "amount" }, "what about since 2010");
    expect(r.ok && parseSearch(r.search).lens).toBe("change");
    const plain = compile(cat, { dataset: "rent", place: "bushwick", from: 2010, lens: "amount" }, "rent in bushwick from 2010 to 2020");
    expect(plain.ok && parseSearch(plain.search).lens).toBe("amount");
  });
  test("rent is rent, not affordable housing, unless the question says so", () => {
    expect(rentGuard({ dataset: "affordable", nycha: "inside" }, "rent inside NYCHA developments").dataset).toBe("rent");
    expect(rentGuard({ dataset: "affordable" }, "affordable rent lotteries in the Bronx").dataset).toBe("affordable");
  });
  test("a year the dataset doesn't cover is caught, unless it may be a joined dataset's", () => {
    expect(yearOutside(cat, { dataset: "evictions" }, "evictions in 2026")).toBe(2026);
    expect(yearOutside(cat, { dataset: "evictions" }, "evictions in 2022")).toBeUndefined();
    expect(yearOutside(cat, { dataset: "evictions", join: { dataset: "rent", cmp: "vs" } }, "evictions vs rent in 2026")).toBeUndefined();
  });
});

describe("a dataset asked over time", () => {
  test("with no start year reads the last five full years, and says so", () => {
    const r = compile(cat, { dataset: "evictions", place: "bushwick" }, "how have evictions changed in bushwick");
    if (!r.ok) throw new Error(r.error);
    expect(parseSearch(r.search).from).toBe(2018);
    expect(r.assumptions).toContain("Since 2018, as the question names no start year");
    const plain = compile(cat, { dataset: "evictions" }, "evictions in the bronx");
    if (!plain.ok) throw new Error(plain.error);
    expect(parseSearch(plain.search).from).toBeUndefined();
    const named = compile(cat, { dataset: "evictions", from: 2015 }, "evictions since 2015");
    if (named.ok) expect(parseSearch(named.search).from).toBe(2015);
  });
});

describe("places side by side", () => {
  test("compile opens them as a compare, at the neighborhood level", () => {
    const r = compile(cat, { dataset: "rent", places: ["Bedford-Stuyvesant (West)", "Bushwick (West)"], headline: "{value} in {place}" }, "rent in bed stuy west vs bushwick west");
    if (!r.ok) throw new Error(r.error);
    const v = parseSearch(r.search);
    expect(v.sel).toEqual(["nta:BK0301", "nta:BK0401"]);
    expect(v.level).toBe("nta");
    expect(v.focus).toBeUndefined();
    expect(r.headline).toBe("Median rent, side by side ({period}).");
    expect(compile(cat, { dataset: "rent", places: ["brooklyn", "bushwick (west)"] }, "q").ok).toBe(false);
    expect(compile(cat, { dataset: "rent", places: ["brooklyn", "bronx"], rank: "top" }, "q").ok).toBe(false);
  });
  test("decide reads compare words: neighborhoods from the parser, else boroughs", () => {
    expect(comparedPlaces("queens vs brooklyn, which has more evictions?", parseQuestion("queens vs brooklyn", cat.places), cat.places)).toBeUndefined();
    const boros = comparedPlaces("brooklyn vs bronx evictions", parseQuestion("brooklyn vs bronx evictions", cat.places), cat.places);
    expect(boros).toEqual(["Brooklyn", "Bronx"]);
    expect(comparedPlaces("evictions in brooklyn and the bronx", parseQuestion("x", cat.places), cat.places)).toBeUndefined();
    expect(comparedPlaces("compare nycha in brooklyn vs bronx", parseQuestion("x", cat.places), cat.places)).toBeUndefined();
  });
});

describe("the small model's loop", () => {
  test("a rejected answer on the last step still gets its repair call", async () => {
    const { modelLoop } = await import("../../src/ask/loop");
    let n = 0;
    const call = (name: string, args: unknown) => ({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${n}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }], usage: {} });
    const run: RunAI = async () => {
      n++;
      if (n < 5) return call("find_datasets", { words: "rats" });
      if (n === 5) return call("answer", { dataset: "evictions", cat: "made-up" });
      return call("answer", { dataset: "evictions", place: "bushwick" });
    };
    const r = await modelLoop(run, cat, "evictions in bushwick");
    expect(r.compiled?.ok).toBe(true);
    expect(n).toBe(6);
  });

  test("a headline about {top} is a ranking even when rank was left out", async () => {
    const { modelLoop } = await import("../../src/ask/loop");
    const run: RunAI = async () => ({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "a", type: "function", function: { name: "answer", arguments: JSON.stringify({ dataset: "evictions", headline: "Evictions are highest in {top}" }) } }] } }], usage: {} });
    const r = await modelLoop(run, cat, "where are the most evictions");
    expect(r.compiled?.ok && parseSearch(r.compiled.search).rank).toBe("top");
  });
});
