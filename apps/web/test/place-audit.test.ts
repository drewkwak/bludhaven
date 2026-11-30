import { describe, expect, test } from "bun:test";
import type { AcsSet } from "@bludhaven/schema";
import { noRate } from "../src/lib/placeVerdict";
import { shareText } from "../src/features/dossier/stand";
import { lastFullYear } from "../src/lib/lastFullYear";
import { mergeLots } from "../src/features/dossier/placeLots";

// The neighborhood and tract accuracy audit (qa/place-audit.md): general rules, no place names.
describe("place audit fixes", () => {
  const acs = {
    fields: ["population", "housing_units"],
    tract: {},
    zip: {},
    nta: { MN0502: [23000, 500, 15000, 200], BK0101: [300, 50, 150, 30], BK0102: [60000, 900, 30000, 400] },
    jobs: { source: "t", year: 2022, tract: {}, nta: { MN0502: 230000, BK0102: 20000 }, zip: {}, city: { nyc: 1 } },
  } as unknown as AcsSet;

  test("a place with no rate per resident says why (cause J)", () => {
    expect(noRate("Central Park", ["MN6491"], acs)).toMatch(/^Few or no people live in Central Park/);
    expect(noRate("Tiny", ["BK0101"], acs)).toMatch(/^Only about 300 people live in Tiny/);
    expect(noRate("Midtown", ["MN0502"], acs)).toMatch(/^Midtown has about 10 jobs for every resident/);
    expect(noRate("Elsewhere", ["BK0102"], acs)).toMatch(/^There aren't records/);
  });

  test("percentile words never say 100% or 0% (cause D)", () => {
    expect(shareText(99.98, 2185, "tracts")).toBe("Among the highest 1% of 2,185 tracts");
    expect(shareText(0.3, 2185, "tracts")).toBe("Among the lowest 1% of 2,185 tracts");
    expect(shareText(99.9, 2185, "tracts", "Faster", "Slower")).toBe("Among the fastest 1% of 2,185 tracts");
    expect(shareText(82.4, 196, "neighborhoods")).toBe("Higher than 82% of 196 neighborhoods");
    // Rounded like standSentence, so the two never differ by one (spot-check, Nov 30).
    expect(shareText(91.6, 196, "neighborhoods")).toBe("Higher than 92% of 196 neighborhoods");
    expect(shareText(35.6, 196, "neighborhoods")).toBe("Lower than 64% of 196 neighborhoods");
    expect(shareText(20, 196, "neighborhoods")).toBe("Lower than 80% of 196 neighborhoods");
  });

  test("counts read the last whole year of the event data, not the rent survey's (cause N)", () => {
    expect(lastFullYear([{ years: [2023, 2024, 2025, 2026], partialYear: 2026 }, { years: [2024, 2025] }])).toBe(2025);
    expect(lastFullYear([])).toBeUndefined();
  });

  test("a neighborhood's homes and busiest buildings come from its tracts (cause P)", () => {
    const m = mergeLots([
      {
        lots: 10,
        units: 100,
        top: [
          ["1", "A", 20, 5, 9],
          ["2", "B", 10, 0, 40],
        ],
      },
      { lots: 5, units: 50, top: [["3", "C", 30, 12, 15]] },
    ]);
    expect(m.lots).toBe(15);
    expect(m.units).toBe(150);
    expect(m.top.map((x) => x[0])).toEqual(["3", "1", "2"]);
  });
});
