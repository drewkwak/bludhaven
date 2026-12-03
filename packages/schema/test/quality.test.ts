import { describe, expect, test } from "bun:test";
import { breaksBetween, caveats, CubeFlag, cvOf, decodeDataset, rankable, rankableAt, type DatasetQuality } from "../src";

const q: DatasetQuality = {
  version: 1, checked_at: "2026-11-29T00:00:00Z", latest: "2026-10",
  measures: {
    permits: { breaks: [{ year: 2019, ratio: 17 }], rank_levels: ["zip", "borough", "city"] },
    median_gross_rent: { topcoded: { at: 3501, share: 0.04, uncapped: "pumsrent" }, reliability: { cv_max: 0.3, share_unreliable: 0.035 } },
  },
  issues: [
    { check: "break", severity: "warn", measure: "permits", year: 2019, summary: "DOB NOW" },
    { check: "gap", severity: "info", summary: "2020 missing" },
    { check: "pileup", severity: "hold", measure: "permits", level: "tract", areas: ["36061000100"], summary: "one tract" },
  ],
};

describe("C13 quality", () => {
  test("rankable holds unreliable, held and no-estimate areas, never top-coded ones", () => {
    expect(rankable(0)).toBe(true);
    expect(rankable(CubeFlag.topCoded | CubeFlag.crosswalked)).toBe(true);
    for (const f of [CubeFlag.unreliable, CubeFlag.held, CubeFlag.noEstimate]) expect(rankable(f)).toBe(false);
  });
  test("cv from a 90% margin", () => {
    expect(cvOf(1000, 164.5)).toBeCloseTo(0.1);
    expect(cvOf(0, 10)).toBeNull();
    expect(cvOf(1000, null)).toBeNull();
  });
  test("breaks a span crosses, categories fall back to their headline", () => {
    expect(breaksBetween(q, "permits.plumbing", 2016, 2024).map((b) => b.year)).toEqual([2019]);
    expect(breaksBetween(q, "permits", 2019, 2024)).toEqual([]);
    expect(breaksBetween(undefined, "permits", 2010, 2024)).toEqual([]);
  });
  test("coarse sources rank only at their levels", () => {
    expect(rankableAt(q, "permits", "tract")).toBe(false);
    expect(rankableAt(q, "permits", "zip")).toBe(true);
    expect(rankableAt(q, "median_gross_rent", "tract")).toBe(true);
  });
  test("caveats keep warn and hold for the measure, hold first", () => {
    expect(caveats(q, "permits").map((i) => i.check)).toEqual(["pileup", "break"]);
    expect(caveats(q, "median_gross_rent")).toEqual([]);
  });
  test("a manifest keeps its quality through decoding", () => {
    const m = decodeDataset({
      schema_version: 1, dataset: "dob", version: "v", refreshed_at: "t", source_updated_at: {}, watermark: null, inputs: {},
      years: {}, breaks: {}, cubes: {}, changes: { kind: "publish", summary: "s" }, quality: q,
    });
    expect(m.quality?.measures.permits?.breaks?.[0]?.year).toBe(2019);
    expect(m.quality?.issues).toHaveLength(3);
  });
  const base = {
    schema_version: 1, dataset: "dob", version: "v", refreshed_at: "t", source_updated_at: {}, watermark: null, inputs: {},
    years: {}, breaks: {}, cubes: {}, changes: { kind: "publish", summary: "s" },
  };
  test("an issue with a check or severity this code doesn't know is left out, not fatal", () => {
    const m = decodeDataset({ ...base, quality: { ...q, issues: [...q.issues, { check: "some_new_check", severity: "warn", summary: "new" }, { check: "gap", severity: "loud", summary: "new" }] } });
    expect(m.quality?.issues).toHaveLength(3);
  });
  test("a broken core field still throws", () => {
    expect(() => decodeDataset({ ...base, cubes: "nope" })).toThrow();
  });
});
