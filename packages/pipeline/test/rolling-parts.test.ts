import { describe, expect, test } from "bun:test";
import { POINT_SOURCES } from "../src/sources/points/sources";
import { keepPulled } from "../src/sources/points/pull";
import { PRECINCT_MEASURES } from "../src/sets/precincts";

// A yearly file and a current-period one must share years, so the year just ended is never left to
// a file that has already moved on (NYPD year to date, DOF's rolling twelve months).
describe("yearly and current-period parts", () => {
  const pairs = [
    ...POINT_SOURCES.map((s) => ({ name: s.dataset, parts: s.parts })),
    ...Object.entries(PRECINCT_MEASURES).map(([name, parts]) => ({ name, parts })),
  ].filter(({ parts }) => parts.some((p) => p.rolling));

  test("every rolling source has a yearly part with no end year", () => {
    expect(pairs.map((x) => x.name).sort()).toEqual([
      "arrests",
      "arrests",
      "complaints",
      "crimetypes",
      "nypd",
      "sales",
    ]);
    for (const { parts } of pairs) {
      const yearly = parts.filter((p) => !p.rolling);
      expect(yearly.length).toBeGreaterThan(0);
      for (const p of yearly) expect(p.to).toBeUndefined();
    }
  });

  test("a past year keeps its earlier pull when the current-period file has dropped it", () => {
    expect(keepPulled(120_000, 3_000)).toBe(true);
    expect(keepPulled(120_000, 119_000)).toBe(false);
    expect(keepPulled(0, 0)).toBe(false);
  });
});
