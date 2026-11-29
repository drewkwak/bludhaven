import { describe, expect, test } from "bun:test";
import type { AskCatalog, AskDataset } from "../../src/ask/catalog";
import { compile } from "../../src/ask/compile";
import { decide, shortlist, type RunAI } from "../../src/ask/decide";
import { CASES, type Case } from "./cases";
import { caseProblems, grade } from "./grade";

const ds = (id: string, kind: "rent" | "count", categories: { key: string; label: string }[] = []): AskDataset =>
  ({ id, name: id, noun: id === "rent" ? "median rent" : "things", kind, levels: ["tract", "nta"], years: [2000, 2024], categories, words: [] });
const datasets = [ds("rent", "rent"), ds("dcwp", "count", [{ key: "trd", label: "Tobacco Retail Dealer" }, { key: "ecd", label: "Electronic Cigarette Dealer" }]), ds("evictions", "count")];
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
  test("there are 170 cases with unique ids", () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(170);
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
