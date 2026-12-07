// Questions go to Ask, which picks among the built-in answers found by the question's words
// (lib/askFit, lib/askFits, ask/decide pickFit). Offline: which text reads as a question, the quick
// word check used when Ask can't run, the plain-words descriptions Ask chooses among, and the pick
// itself with a scripted decision model.
import { describe, expect, test } from "bun:test";
import type { EntityRef, Query } from "@bludhaven/schema";
import { answerFits, questionShaped, timeAsked } from "../src/lib/askFit";
import { describeHref, describeQuery, entityNamer, offered, overTimeOf, viewWords } from "../src/lib/askFits";
import { subwayHref, sunHref, thenHref } from "../src/lib/askLocal";
import { lotSection } from "../src/lib/lotSection";
import { gradeFit } from "../evals/ask/fits";
import { FIT_P, pickFit, type RunAI } from "../src/ask/decide";

const rank = (dataset: string, cat?: string): Query => ({
  op: "rank",
  entities: [],
  time: { kind: "latest" },
  norm: { kind: "raw" },
  measures: [cat ? { dataset, cat } : { dataset }],
});
const hvi = rank("environment", "hvi");

describe("questionShaped", () => {
  test.each([
    "which year had the most no-heat complaint?",
    "can I park my car here",
    "is Bushwick safe",
    "how old are the buildings with the most heat complaints",
    "where are the food pantries in the Bronx",
    "rats in Bushwick?",
    "¿dónde hay comida gratis?",
    "cuál es el barrio más caro",
  ])("a question: %s", (q) => expect(questionShaped(q)).toBe(true));
  test.each([
    "350 5th Ave",
    "Bed-Stuy",
    "rats in Bushwick",
    "Empire State Building",
    "11211 rent",
    "Flushing Main St",
    "noise complaints",
    "joe's pizza",
  ])("a search: %s", (q) => expect(questionShaped(q)).toBe(false));
});

describe("timeAsked", () => {
  test.each([
    "which year had the most no-heat complaint?",
    "what year were no heat complaints highest",
    "when did heat complaints peak",
    "which month has the most noise complaints",
    "how many evictions were there each year",
    "heat complaints by year",
    "¿en qué año hubo más quejas de calefacción?",
  ])("asks when: %s", (q) => expect(timeAsked(q)).toBe(true));
  test.each([
    "which neighborhood has the most heat complaints",
    "where is summer heat most dangerous",
    "is Bushwick safe",
    "what are the most common complaints in Astoria",
  ])("asks where or what: %s", (q) => expect(timeAsked(q)).toBe(false));
});

describe("answerFits", () => {
  test("a ranking of places doesn't answer which year", () => {
    expect(answerFits("which year had the most no-heat complaint?", hvi)).toBe(false);
    expect(answerFits("which month has the most noise complaints", rank("311x", "noise"), "311x")).toBe(false);
  });
  test("an index that shares a word doesn't answer a question counting complaints", () => {
    expect(answerFits("which zip codes have the most no heat complaints", hvi, "311x")).toBe(false);
    // The per-building set is built from the records themselves.
    expect(answerFits("which buildings have the most open violations", rank("buildings", "open"), "hpd")).toBe(true);
  });
  test("the same subject, asked where, fits", () => {
    expect(answerFits("which neighborhoods have the most noise complaints", rank("311x", "noise"), "311x")).toBe(true);
    expect(answerFits("where is summer heat most dangerous", hvi)).toBe(true);
    expect(answerFits("which precincts have the most noise complaints", rank("precincts", "311x.noise"), "311x")).toBe(
      true,
    );
  });
  test("an answer over time fits a question about time", () => {
    const series: Query = {
      op: "trend",
      entities: [{ kind: "nta", id: "BK0101" }],
      time: { kind: "series" },
      norm: { kind: "raw" },
      measures: [{ dataset: "311x", cat: "heat-hot-water" }],
    };
    expect(answerFits("how many heat complaints each year in Greenpoint", series, "311x")).toBe(true);
  });
});

describe("descriptions", () => {
  test("a ranking of precincts or intersections says so", () => {
    const r = (dataset: string, cat: string): Query => ({ op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: [{ dataset, cat }] });
    expect(describeQuery(r("precincts", "shootings"))).toMatch(/^Ranks police precincts .*shooting incidents\) per resident \(per capita\)/);
    expect(describeQuery(r("intersections", "ped"))).toMatch(/^Ranks street intersections/);
  });
  test("a subway crime ranking is by station or line, never by neighborhood", () => {
    const sc = (cat: string): Query => ({ op: "rank", entities: [{ kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "subwaycrime", cat }] });
    expect(describeQuery(sc("station-count-major"))).toMatch(/^Ranks subway stations .*most first/);
    expect(describeQuery(sc("line-low-major"))).toMatch(/^Ranks subway lines .*safest/);
    expect(describeQuery(sc("station-rate-violent"))).not.toMatch(/neighborhood/);
  });
  test("say what each answer is about and how it answers", () => {
    expect(describeQuery(hvi)).toMatch(/^Ranks neighborhoods by .*Heat Vulnerability Index/);
    expect(describeHref("/?layers=asp,boro&focus=nta:MN0603")).toMatch(/alternate side parking/);
    expect(describeHref("/benefits")).toMatch(/benefits/);
  });

  test("a building page opened at a section says that section and the address asked", () => {
    expect(describeHref(sunHref("1008350041", "350 5th Ave"))).toMatch(/sunlight.*at 350 5th Ave$/i);
    expect(describeHref(thenHref("1008350041"))).toMatch(/aerial/);
    expect(describeHref(subwayHref("1008350041"))).toMatch(/subway/);
    expect(describeHref("/b/1008350041")).toMatch(/report/);
    expect(describeHref("/compare?e=x&n=350+5th+Ave&at=flood")).toMatch(/flood.*at 350 5th Ave$/);
    expect(describeHref("/compare?e=x&n=350+5th+Ave%7C1+Stuyvesant+Oval")).toMatch(/at 350 5th Ave and 1 Stuyvesant Oval$/);
  });

  test("one building's own answers say what they show and name the address asked", () => {
    const lotQ = (cat: string): Query => ({ op: "records", entities: [{ kind: "lot", id: "1008350041" }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "buildings", cat }] });
    const at = (e: EntityRef) => (e.kind === "lot" ? "350 5th Ave" : undefined);
    expect(describeQuery(lotQ("rats"), at)).toMatch(/^Rat inspections on one building's block.* at 350 5th Ave$/);
    expect(describeQuery(lotQ("lane-hpdviol"), at)).toMatch(/HPD violations, year by year/);
    expect(describeQuery(lotQ("owner"), at)).toMatch(/^Who owns one building at 350 5th Ave$/);
    for (const cat of ["rats", "work", "heat", "verdict", "owner", "sale", "open", "lane-litig"]) expect(describeQuery(lotQ(cat))).not.toMatch(/records in a building/);
  });

  test("an area answer to a question about an address is named as that address's area (QA-381)", () => {
    const q: Query = { op: "compare", entities: [{ kind: "nta", id: "MN0501" }, { kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: [{ dataset: "311x", cat: "noise" }] };
    const nta = (id: string) => (id === "MN0501" ? "Midtown South" : undefined);
    expect(describeQuery(q, entityNamer("350 5th Ave", undefined, nta))).toMatch(/^How Midtown South \(the area around 350 5th Ave\) compares with the city/);
    expect(describeQuery(q, entityNamer(undefined, undefined, nta))).toMatch(/^How Midtown South compares/);
    expect(entityNamer(undefined, "Empire State Building", nta)({ kind: "lot", id: "1008350041" })).toBe("Empire State Building");
    expect(entityNamer("350 5th Ave", undefined, nta)({ kind: "tract", id: "36061007600" })).toBe("the census tract around 350 5th Ave");
  });

  test("a list of places near an address says which places, not its dataset's name", () => {
    const list = (dataset: string, cat: string): Query => ({ op: "records", entities: [{ kind: "tract", id: "36061007600" }], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset, cat }] });
    const near = entityNamer("350 5th Ave", undefined, () => undefined);
    expect(describeQuery(list("kinds", "kind-school"), near)).toBe("Every school (a kind of place) in the census tract around 350 5th Ave, as numbered dots on the map");
    expect(describeQuery(list("restaurants", "all"), near)).toMatch(/^Restaurants, each with its latest inspection grade in the census tract around 350 5th Ave/);
    for (const cat of ["closed", "best", "pests", "failing"]) expect(describeQuery(list("restaurants", cat))).not.toMatch(/records/);
  });

  test("a place against the city says it answers whether it is more or less than typical", () => {
    const q: Query = { op: "compare", entities: [{ kind: "nta", id: "MN0501" }, { kind: "city", id: "nyc" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "residents" }, measures: [{ dataset: "311x", cat: "noise" }] };
    expect(describeQuery(q, () => "Midtown South")).toMatch(/^How Midtown South compares with the city on .*noise.*more or less than typical per resident$/);
  });

  test("every section a building question opens is described", () => {
    for (const q of ["who owns it", "was it sold", "is it rent stabilized", "internet providers", "violations", "the building next door", "what did it look like in 1924"])
      expect(describeHref(`/b/1008350041#${lotSection(q)}`)).not.toMatch(/report: its problems/);
    expect(viewWords({ layers: ["311x", "boro"], cat: "heat-hot-water", rank: "top" }, undefined)).toMatch(
      /^Ranks neighborhoods by .*heat hot water/,
    );
  });
});

describe("pickFit", () => {
  const scripted =
    (choice: string, p: number): RunAI =>
    async () => ({
      answers: { fits: { choice, probabilities: { [choice]: p } } },
      usage: { prompt_tokens: 10, completion_tokens: 2 },
    });
  test("a confident pick names the built-in answer", async () => {
    const r = await pickFit(scripted("a1", 0.8), "can I park my car here", [
      "A map of rats",
      "A map of alternate side parking rules at a spot",
    ]);
    expect(r.fit).toBe(1);
  });
  test("none, a weak pick or an index out of range leaves it to Ask", async () => {
    expect(
      (await pickFit(scripted("none", 0.9), "which year had the most no-heat complaints", [describeQuery(hvi)])).fit,
    ).toBeUndefined();
    expect((await pickFit(scripted("a0", FIT_P - 0.1), "q", ["x"])).fit).toBeUndefined();
    expect((await pickFit(scripted("a5", 0.9), "q", ["x"])).fit).toBeUndefined();
  });
  test("the options are the page's descriptions and none", async () => {
    let seen: Record<string, string> = {};
    await pickFit(
      async (_m, input) => {
        seen = (input as { questions: { fits: { criteria: Record<string, string> } } }).questions.fits.criteria;
        return {};
      },
      "q",
      ["first", "second"],
    );
    expect(Object.keys(seen)).toEqual(["a0", "a1", "none"]);
  });
  test("two fitting answers that split the odds still pick the likelier one", async () => {
    const split: RunAI = async () => ({
      answers: { fits: { choice: "a1", probabilities: { a0: 0.35, a1: 0.4, none: 0.25 } } },
      usage: { prompt_tokens: 10, completion_tokens: 2 },
    });
    expect((await pickFit(split, "how noisy is Bushwick at night", ["x", "y"])).fit).toBe(1);
    const none: RunAI = async () => ({
      answers: { fits: { choice: "none", probabilities: { a0: 0.3, a1: 0.25, none: 0.45 } } },
      usage: { prompt_tokens: 10, completion_tokens: 2 },
    });
    expect((await pickFit(none, "q", ["x", "y"])).fit).toBeUndefined();
  });
});

describe("offered", () => {
  const b = (words: string, overTime: boolean) => ({ words, overTime });
  test("a question about when is only offered answers over time", () => {
    const list = [b("Ranks places by heat complaints", false), b("Heat complaints year by year", true)];
    expect(offered("which year had the most heat complaints", list).map((x) => x.words)).toEqual([
      "Heat complaints year by year",
    ]);
    expect(offered("which neighborhoods have the most heat complaints", list)).toHaveLength(2);
  });
  test("the map's own reading is offered only when the panel's answer doesn't fit", () => {
    const panel = { words: "Lists individual buildings with the most violations", overTime: false, ok: true };
    const map = { words: "Ranks neighborhoods by violations", overTime: false, reading: true };
    expect(offered("which buildings have the most violations", [panel, map])).toEqual([panel]);
    expect(offered("which buildings have the most violations", [{ ...panel, ok: false }, map])).toEqual([map]);
    expect(offered("where is it hottest", [map])).toEqual([map]);
  });
  test("an answer that fails the word check isn't offered beside one that passes", () => {
    const hvi = { words: "Ranks neighborhoods by Heat Vulnerability Index", overTime: false, ok: false };
    const calls = { words: "Ranks neighborhoods by 311 heat hot water", overTime: false, ok: true, reading: true };
    expect(offered("which areas get the most 311 heat calls", [hvi, calls])).toEqual([calls]);
    expect(offered("which areas get the most 311 heat calls", [hvi])).toEqual([]);
  });
});

describe("gradeFit", () => {
  const c = {
    q: "q",
    lang: "en" as const,
    want: { builtin: /heat hot water/, recipe: ["rate"], view: /heat-hot-water/, not: /Heat Vulnerability/ },
  };
  test("grades what was shown", () => {
    expect(gradeFit(c, ["Ranks by Heat Vulnerability Index"], { fit: 0, search: {} })).toMatch(/showed/);
    expect(gradeFit(c, ["Ranks by heat hot water"], { fit: 0, search: {} })).toBeUndefined();
    expect(gradeFit(c, [], { search: { layers: "311x,boro", cat: "heat-hot-water" } })).toBeUndefined();
    expect(gradeFit(c, [], { search: {} })).toMatch(/no built-in/);
  });
});

describe("overTimeOf", () => {
  test("a ranking of places becomes the same counts year by year, citywide or in its borough", () => {
    const rank: Query = { op: "rank", entities: [], time: { kind: "latest" }, norm: { kind: "raw" }, measures: [{ dataset: "noise311" }] };
    expect(overTimeOf(rank)).toMatchObject({ op: "trend", entities: [{ kind: "city" }], time: { kind: "series" }, measures: [{ dataset: "noise311" }] });
    expect(overTimeOf({ ...rank, entities: [{ kind: "borough", id: "3" }] })?.entities).toEqual([{ kind: "borough", id: "3" }]);
    expect(overTimeOf({ ...rank, measures: [{ dataset: "buildings", cat: "open" }] })).toBeUndefined();
    expect(overTimeOf({ ...rank, op: "trend" })).toBeUndefined();
    expect(describeQuery(overTimeOf(rank)!)).toMatch(/year by year/);
  });
});
