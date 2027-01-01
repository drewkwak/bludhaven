import { describe, expect, test } from "bun:test";
import { countChange } from "../src/lib/eventFrame";

describe("change in a count", () => {
  test("a swing is clear only beyond chance at 90%", () => {
    expect(countChange(100, 130).clear).toBe(true); // 30 > 1.645 * sqrt(230) ≈ 24.9
    expect(countChange(100, 120).clear).toBe(false); // 20 < 24.4
    expect(countChange(4, 8).clear).toBe(false); // small counts need a big swing
    expect(countChange(100, 130).pct).toBeCloseTo(30);
  });
  test("from nothing", () => {
    expect(countChange(0, 5).pct).toBe(Infinity);
    expect(countChange(0, 0).pct).toBe(0);
    expect(countChange(0, 0).clear).toBe(false);
  });
});

import { pickYear, yearShare } from "../src/lib/eventFrame";

describe("which year a frame draws", () => {
  const ys = [2023, 2024, 2025, 2026];
  test("a year asked for by name is drawn, the year in progress included (picking 2026 did nothing)", () => {
    expect(pickYear(ys, 2026, 2026)).toEqual({ year: 2026, early: false });
    expect(pickYear(ys, 2026, 2024)).toEqual({ year: 2024, early: false });
  });
  test("no year asked: the year so far once half of it is in, else the last full year", () => {
    expect(pickYear(ys, 2026, 9999, { toDate: true, share: 0.95 }).year).toBe(2026);
    expect(pickYear(ys, 2026, 9999, { toDate: true, share: 0.2 }).year).toBe(2025);
    expect(pickYear(ys, 2026, 9999, { toDate: true }).year).toBe(2025);
    expect(pickYear(ys, 2026, 9999, { share: 0.95 }).year).toBe(2025);
  });
  test("a year before the first is early", () => {
    expect(pickYear(ys, 2026, 2001)).toEqual({ year: 2023, early: true });
  });
  test("share of the year a through date covers", () => {
    expect(yearShare("2026-12-12", 2026)).toBeCloseTo(346 / 365);
    expect(yearShare("2026-09-30", 2026)).toBeCloseTo(273 / 365);
    expect(yearShare("2025-12-31", 2026)).toBe(0);
    expect(yearShare(undefined, 2026)).toBeUndefined();
  });
});
