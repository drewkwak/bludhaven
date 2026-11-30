// The quality step's checks (ADR 0019), each threshold against the case it exists for.
import { describe, expect, test } from "bun:test";
import { CubeFlag, NO_VALUE, type Cube } from "@bludhaven/schema";
import { detectCap, extremeMedians, gaps, isCoarse, isStale, pileups, reportingBreaks, spikes, unreliableAreas } from "../src/quality/checks";
import { judgeCube, sameQuality } from "../src/quality/run";

const spread = (n: number, from: number, step: number) => Array.from({ length: n }, (_, i) => from + i * step);

describe("caps", () => {
  test("a mass at the maximum is a cap (ACS rent at $3,501)", () => {
    const vs = [...spread(900, 800, 3), ...Array(40).fill(3501)];
    expect(detectCap(vs)).toEqual({ at: 3501, share: 0.043 });
  });
  test("a natural maximum is not", () => {
    expect(detectCap(spread(900, 800, 3))).toBeUndefined();
    // Small counts tie everywhere.
    expect(detectCap([...Array(300).fill(1), ...Array(50).fill(3)])).toBeUndefined();
  });
});

describe("pileups", () => {
  const city = (top: number) => [...spread(200, 1, 0).map((v, i) => ({ i, v: v * 20 })), { i: 999, v: top }];
  test("one bedbug filing claiming 1.6M units is held", () => {
    expect(pileups(city(1_659_243))).toEqual([999]);
  });
  test("a busy place in a spread-out city is not", () => {
    expect(pileups(city(150))).toEqual([]);
  });
  test("a register with a few dozen places is left alone (markets are where markets are)", () => {
    expect(pileups([{ i: 0, v: 105_000 }, ...spread(36, 1, 0).map((_, i) => ({ i: i + 1, v: 5000 }))])).toEqual([]);
  });
});

describe("medians", () => {
  test("a multi-lot sale listing its whole price on each lot is held", () => {
    const rows = [...spread(300, 500_000, 2000).map((v, i) => ({ i, v })), { i: 999, v: 2_210_000_000 }];
    expect(extremeMedians(rows)).toEqual([999]);
  });
});

describe("bursts", () => {
  test("one year far above its own history and the city", () => {
    const years = [2020, 2021, 2022, 2023, 2024];
    const base = Array.from({ length: 100 }, () => 10);
    const byYear = years.map((y) => base.map((v, i) => (i === 7 && y === 2023 ? 5000 : v)));
    expect(spikes(years, byYear, 100)).toEqual([{ year: 2023, i: 7 }]);
  });
  test("a place that is always busy is not a burst", () => {
    const years = [2020, 2021, 2022, 2023];
    const byYear = years.map(() => Array.from({ length: 100 }, (_, i) => (i === 7 ? 5000 : 10)));
    expect(spikes(years, byYear, 100)).toEqual([]);
  });
});

describe("survey margins", () => {
  test("CV over 30% is unreliable; top-coded areas are skipped", () => {
    const u = unreliableAreas([1000, 1000, 1000], [100, 700, 700], (i) => i === 2);
    expect([...u]).toEqual([1]);
  });
});

describe("time", () => {
  test("DOB NOW: a 12× jump between full years is a reporting break", () => {
    expect(reportingBreaks([{ year: 2017, v: 2400 }, { year: 2018, v: 2600 }, { year: 2019, v: 31_000 }, { year: 2020, v: 29_000 }])).toEqual([{ year: 2019, ratio: 11.92 }]);
  });
  test("small series and normal swings are not", () => {
    expect(reportingBreaks([{ year: 2019, v: 100 }, { year: 2020, v: 900 }])).toEqual([]);
    expect(reportingBreaks([{ year: 2019, v: 1000 }, { year: 2020, v: 600 }])).toEqual([]);
  });
  test("gaps and staleness", () => {
    expect(gaps([2018, 2019, 2022])).toEqual([2020, 2021]);
    expect(isStale(2022, "Daily", 2026)).toBe(true);
    expect(isStale(2025, "Daily", 2026)).toBe(false);
    expect(isStale(2024, "Annually", 2026)).toBe(false);
    expect(isStale(2010, "As needed", 2026)).toBe(false);
  });
  test("county records on five tracts are coarse", () => {
    expect(isCoarse(5, 2327, 8460)).toBe(true);
    expect(isCoarse(400, 2327, 8460)).toBe(false);
  });
});

describe("judgeCube", () => {
  const n = 120;
  const year = (y: number, f: (i: number) => number, moe?: (i: number) => number, flags?: (i: number) => number) => ({
    year: y, value: Uint16Array.from({ length: n }, (_, i) => f(i)), moe: Uint16Array.from({ length: n }, (_, i) => (moe ? moe(i) : NO_VALUE)),
    flags: Uint8Array.from({ length: n }, (_, i) => (flags ? flags(i) : 0)),
  });
  test("holds a pileup in a count and clears bits a rerun no longer finds", () => {
    const cube: Cube = { kind: "series", basis: "nominal", dollarYear: 0, nAreas: n, years: [year(2024, (i) => (i === 3 ? 60000 : 20), undefined, (i) => (i === 9 ? CubeFlag.held : 0))] };
    const v = judgeCube({ unit: "count", measure: "complaints", periods: { 2024: "2024" } }, cube);
    const f = v.flags.get(2024)!;
    expect(f[3]! & CubeFlag.held).toBe(CubeFlag.held);
    expect(f[9]).toBe(0);
    expect(v.changed).toBe(true);
  });
  test("marks wide margins unreliable and keeps the cap", () => {
    const cube: Cube = { kind: "series", basis: "nominal", dollarYear: 0, nAreas: n, years: [year(2024, (i) => (i < 6 ? 3501 : 1000 + i), (i) => (i === 50 ? 900 : 100), (i) => (i < 6 ? CubeFlag.topCoded : 0))] };
    const v = judgeCube({ unit: "usd_month", measure: "median_gross_rent", periods: { 2024: "2020–24" } }, cube);
    expect(v.unreliable).toBe(1);
    expect(v.flags.get(2024)![50]! & CubeFlag.unreliable).toBe(CubeFlag.unreliable);
    expect(v.topcoded).toEqual({ at: 3501, share: 0.05, years: [2024] });
  });
});

test("quality is compared without key order or the check time", () => {
  const a = { version: 1, checked_at: "a", measures: { m: { held: { tract: 1 }, breaks: [] } }, issues: [] };
  const b = { measures: { m: { breaks: [], held: { tract: 1 } } }, issues: [], checked_at: "b", version: 1 };
  expect(sameQuality(a, b)).toBe(true);
});

test("a cube cell never wraps: below zero has no value, above the cell's limit is cut", async () => {
  const { cellOf } = await import("../src/cubes/cell");
  const { CubeFlag, NO_VALUE } = await import("@bludhaven/schema");
  expect(cellOf(-2)).toEqual({ value: NO_VALUE, flags: CubeFlag.noEstimate });
  expect(cellOf(7)).toEqual({ value: 7, flags: 0 });
  expect(cellOf(130_000, 2)).toEqual({ value: 65000, flags: 0 });
  expect(cellOf(1e9).value).toBe(NO_VALUE - 1);
  expect(cellOf(Number.NaN).value).toBe(NO_VALUE);
});

test("the quality step catches a count cube that doesn't add up to its source", async () => {
  const { cubeMismatch } = await import("../src/quality/run");
  const { NO_VALUE } = await import("@bludhaven/schema");
  const cube = (vals: number[]) => ({ kind: "series" as const, basis: "nominal" as const, dollarYear: 0, nAreas: vals.length,
    years: [{ year: 2024, value: Uint16Array.from(vals), moe: new Uint16Array(vals.length).fill(NO_VALUE), flags: new Uint8Array(vals.length) }] });
  // A net loss of 2 written straight into a u16 cell reads as 65,534.
  expect(cubeMismatch({ unit: "units", scale: 1 }, cube([10, 65534]), { pos: 10 })).toEqual({ cube: 65544, source: 10 });
  // Written through cellOf, the loss has no value and the totals agree.
  expect(cubeMismatch({ unit: "units", scale: 1 }, cube([10, NO_VALUE]), { pos: 10 })).toBeNull();
  // Scaled cells round; that is not a mismatch.
  expect(cubeMismatch({ unit: "count", scale: 3 }, cube([33, 34]), { pos: 200 })).toBeNull();
  // Medians don't add up, and a source with no totals isn't judged.
  expect(cubeMismatch({ unit: "usd", scale: 1 }, cube([1, 2]), { pos: 99 })).toBeNull();
  expect(cubeMismatch({ unit: "count", scale: 1 }, cube([1, 2]), undefined)).toBeNull();
});

test("the cube check compares the same year on both sides", async () => {
  const { cubeMismatch } = await import("../src/quality/run");
  const { NO_VALUE } = await import("@bludhaven/schema");
  const yr = (year: number, v: number) => ({ year, value: Uint16Array.from([v]), moe: new Uint16Array(1).fill(NO_VALUE), flags: new Uint8Array(1) });
  const c = { kind: "series" as const, basis: "nominal" as const, dollarYear: 0, nAreas: 1, years: [yr(2025, 5152), yr(2026, 2801)] };
  // The last full year's source total against the last full year's cells, not the partial year's.
  expect(cubeMismatch({ unit: "count", scale: 1 }, c, { pos: 5152 }, 2025)).toBeNull();
  expect(cubeMismatch({ unit: "count", scale: 1 }, c, { pos: 5152 }, 2026)).not.toBeNull();
});

test("the cube check leaves medians and rates alone whatever their unit", async () => {
  const { cubeMismatch } = await import("../src/quality/run");
  const { NO_VALUE } = await import("@bludhaven/schema");
  const c = { kind: "series" as const, basis: "nominal" as const, dollarYear: 0, nAreas: 1, years: [{ year: 2025, value: Uint16Array.from([60]), moe: new Uint16Array(1).fill(NO_VALUE), flags: new Uint8Array(1) }] };
  expect(cubeMismatch({ unit: "kbtu_sqft", scale: 1, measure: "median_site_eui.warehouse" }, c, { pos: 70 }, 2025)).toBeNull();
  expect(cubeMismatch({ unit: "count", scale: 1, measure: "records" }, c, { pos: 70 }, 2025)).not.toBeNull();
});

test("day-of-month heaping: undated reports on the 1st are caught, the calendar's short days are not", async () => {
  const { dayHeaping } = await import("../src/quality/checks");
  const months = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  // 100 records a calendar day: days 29 to 31 come in fewer months, which is not a heap.
  const even = Array.from({ length: 31 }, (_, i) => 100 * months.filter((m) => m > i).length);
  expect(dayHeaping(even, 2025).days).toEqual([]);
  const heaped = [...even];
  heaped[0] = even[0]! * 3;
  const r = dayHeaping(heaped, 2025);
  expect(r.days).toEqual([1]);
  expect(r.excess).toBeGreaterThan(0.05);
  // Too few records to judge.
  expect(dayHeaping(Array.from({ length: 31 }, (_, i) => (i === 0 ? 50 : 1)), 2025).days).toEqual([]);
});

test("heaping is judged per pull, so a small late-filed part isn't hidden by the big one", async () => {
  const { datasetHeaping } = await import("../src/quality/checks");
  const months = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const flat = (perDay: number) => Array.from({ length: 31 }, (_, i) => perDay * months.filter((m) => m > i).length);
  const big = flat(1600);
  big[0] = Math.round(big[0]! * 1.07); // NYPD's historic file: day 1 only 7% high
  const late = flat(25);
  late[0] = late[0]! * 3; // the current file's 2025 dates: day 1 three times its share
  const r = datasetHeaping([{ column: "cmplnt_fr_dt", year: 2025, counts: big }, { column: "cmplnt_fr_dt", year: 2025, counts: late }]);
  expect(r?.heaped_days).toEqual([1]);
  expect(r!.excess_share).toBeLessThan(0.01);
  expect(datasetHeaping([{ column: "d", year: 2025, counts: flat(100) }])).toBeUndefined();
});

test("placement: a year whose share of records without a location moves 5 points is a shift (ADR 0025)", async () => {
  const { datasetPlacement } = await import("../src/quality/checks");
  const { placementShift } = await import("@bludhaven/schema");
  // NYPD crashes: 7.8% without coordinates in 2024, 0.8% in 2025; this year is never judged.
  const p = datasetPlacement(
    [
      { columns: ["latitude", "longitude"], years: { "2023": [96_000, 7_200], "2024": [91_317, 7_091], "2025": [85_559, 726], "2026": [70_000, 30_000] } },
      { columns: ["latitude", "longitude"], years: { "2022": [500, 400] } },
    ],
    2026,
  )!;
  expect(p.unplaced).toEqual({ "2023": 0.075, "2024": 0.078, "2025": 0.008 });
  expect(p.shifts).toEqual([{ year: 2025, from: 0.078, to: 0.008 }]);
  expect(p.columns).toEqual(["latitude", "longitude"]);
  const q = { version: 1, checked_at: "", measures: {}, issues: [], placement: p };
  expect(placementShift(q, 2025, 2024)?.year).toBe(2025);
  expect(placementShift(q, 2023, 2024)).toBeUndefined();
  // A gap year is not compared across.
  expect(datasetPlacement([{ columns: ["zip"], years: { "2020": [5000, 0], "2022": [5000, 2500] } }], 2026)!.shifts).toEqual([]);
  expect(datasetPlacement([], 2026)).toBeUndefined();
});
