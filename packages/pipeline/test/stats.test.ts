// The distributions the standouts test with, and the month trim the monthly sets use.
import { describe, expect, test } from "bun:test";
import { bh, binomLower, binomUpper, chi2Tail1, ibeta, lastFullMonth } from "../src/stats";

describe("distributions", () => {
  test("incomplete beta and binomial tails match known values", () => {
    expect(ibeta(2, 3, 0.4)).toBeCloseTo(0.5248, 4);
    expect(binomUpper(7, 10, 0.5)).toBeCloseTo(0.171875, 6); // P(X ≥ 7)
    expect(binomLower(3, 10, 0.5)).toBeCloseTo(0.171875, 6); // P(X ≤ 3)
    expect(chi2Tail1(3.841459)).toBeCloseTo(0.05, 4);
  });
  test("Benjamini–Hochberg", () => {
    expect(bh([0.01, 0.04, 0.03, 0.5]).map((q) => Math.round(q * 1000) / 1000)).toEqual([0.04, 0.053, 0.053, 0.5]);
  });
});

test("months still filling in are left off the end", () => {
  const c = [...Array.from({ length: 24 }, () => 100), 90, 30, 5];
  expect(lastFullMonth(c)).toBe(24);
});
