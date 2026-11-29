import { describe, expect, test } from "bun:test";
import {
  latestYear,
  precinctName,
  rankPrecincts,
  type PrecinctSet,
} from "../src/lib/precincts";

const set: PrecinctSet = {
  precincts: {},
  counts: {
    complaints: {
      "75": { "2024": { F: 10, M: 20 }, "2025": { F: 30, M: 30 } },
      "22": { "2025": { F: 1 } },
      "1": { "2025": { F: 5, M: 5 } },
    },
    shootings: { "75": { "2025": 4 } },
  },
  tract_pct: { a: "75", b: "75", c: "1", d: "22" },
};
const pop: Record<string, number> = { a: 6000, b: 6000, c: 5000, d: 10 };

describe("precinct ranks", () => {
  test("rates per 1,000 residents summed from tracts", () => {
    const r = rankPrecincts(set, (t) => pop[t] ?? null, "complaints", 2025);
    expect(r).toEqual([
      { id: "75", n: 60, residents: 12000, per1000: 5 },
      { id: "1", n: 10, residents: 5000, per1000: 2 },
    ]);
    expect(
      rankPrecincts(set, (t) => pop[t] ?? null, "complaints", 2025, "F")[0]!.n,
    ).toBe(30);
    expect(
      rankPrecincts(set, (t) => pop[t] ?? null, "shootings", 2025)[0]!.n,
    ).toBe(4);
  });
  test("the latest full year and the names", () => {
    expect(latestYear(set, "complaints", new Date(2026, 5, 1))).toBe(2025);
    expect(precinctName("75")).toBe("75th Precinct");
    expect(precinctName("1")).toBe("1st Precinct");
    expect(precinctName("112")).toBe("112th Precinct");
    expect(precinctName("13")).toBe("13th Precinct");
  });
});
