import { describe, expect, test } from "bun:test";
import {
  biasAsked,
  byMotive,
  cityByYear,
  hateAsked,
  hateQuery,
  hateYears,
  keysOf,
  motiveLabel,
  precinctsOf,
  rankHate,
} from "../src/lib/hate";

const set = {
  counts: {
    hate: {
      "5": {
        "2023": { asian: 4, jewish: 1 },
        "2024": { asian: 2 },
        "2025": { asian: 3, "male-homosexual-gay": 1 },
        "2026": { asian: 1 },
      },
      "109": { "2023": { asian: 1 }, "2024": { asian: 1 }, "2025": { jewish: 2 } },
      "66": { "2023": { jewish: 6 }, "2024": { jewish: 5 }, "2025": { jewish: 7, transgender: 1 } },
    },
  },
  tract_pct: { "36061000100": "5", "36081000200": "109", "36047000300": "66" },
};
const now = new Date("2026-06-01");

describe("hate searches", () => {
  test("hate crimes are asked by name, never by 'I hate'", () => {
    for (const q of [
      "asian hate crimes",
      "anti-Asian attacks",
      "antisemitic incidents",
      "attacks against asians in flushing",
      "crímenes de odio",
    ])
      expect(hateAsked(q)).toBe(true);
    for (const q of ["i hate rats in bushwick", "crime in harlem", "asian restaurants in flushing"])
      expect(hateAsked(q)).toBe(false);
  });
  test("the motive in everyday words", () => {
    expect(biasAsked("anti-Asian hate crimes")).toBe("asian");
    expect(biasAsked("antisemitic incidents")).toBe("jewish");
    expect(biasAsked("anti-gay hate crimes")).toBe("lgbtq");
    expect(biasAsked("hate crimes in queens")).toBeUndefined();
  });
  test("the query names the motive and the place", () => {
    expect(hateQuery("asian hate crimes")?.measures).toEqual([{ dataset: "precincts", cat: "hate_asian" }]);
    expect(hateQuery("hate crimes", [{ kind: "borough", id: "36081" }])?.entities).toEqual([
      { kind: "borough", id: "36081" },
    ]);
  });
});

describe("hate counts", () => {
  test("a group covers every key holding one of its words", () => {
    expect(keysOf(set, "lgbtq").sort()).toEqual(["male-homosexual-gay", "transgender"]);
    expect(keysOf(set, undefined).length).toBe(4);
  });
  test("years on file and the latest full one", () => {
    expect(hateYears(set, now)).toEqual({ years: [2023, 2024, 2025, 2026], last: 2025 });
  });
  test("the city's count by year and by motive", () => {
    expect(cityByYear(set, ["asian"], [2023, 2024, 2025])).toEqual([
      { year: 2023, n: 5 },
      { year: 2024, n: 3 },
      { year: 2025, n: 3 },
    ]);
    expect(byMotive(set, 2025)[0]).toEqual({ key: "jewish", n: 9 });
  });
  test("precincts by count, small counts left out, the rate per 100,000 a year beside", () => {
    const rows = rankHate(set, () => 10000, ["asian"], [2023, 2024, 2025]);
    expect(rows.map((r) => r.id)).toEqual(["5"]);
    expect(rows[0]).toEqual({ id: "5", n: 9, residents: 10000, per100k: 30 });
  });
  test("a place's precincts by how many of its tracts each holds", () => {
    expect(precinctsOf(set, ["36081000200", "36061000100", "36081000200"])).toEqual(["109", "5"]);
  });
});

test("a motive's query reads back from its own URL", async () => {
  const { parseQuery, serializeQuery } = await import("@bludhaven/schema");
  for (const q of ["anti-Asian hate crimes", "antisemitic incidents", "hate crimes"]) {
    const query = hateQuery(q)!;
    expect(parseQuery(serializeQuery(query) as Record<string, unknown>)?.measures).toEqual(query.measures);
  }
});

test("NYPD's motive names read as a list label", () => {
  expect(motiveLabel("Anti-Lgbt (Mixed Group)")).toBe("Anti-LGBT (mixed group)");
  expect(motiveLabel("60 Yrs And Older")).toBe("60 years and older");
  expect(motiveLabel("Anti-Asian")).toBe("Anti-Asian");
});
