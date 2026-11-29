import { describe, expect, test } from "bun:test";
import { percentileOf, standingOf } from "../src/lib/landlords";

const q = Array.from({ length: 101 }, (_, p) => p / 10); // rate p/10 at percentile p

describe("landlord standing", () => {
  test("percentileOf reads the quantiles", () => {
    expect(percentileOf(0, q)).toBe(0);
    expect(percentileOf(5, q)).toBe(50);
    expect(percentileOf(5.05, q)).toBe(51);
    expect(percentileOf(99, q)).toBe(100);
    expect(percentileOf(1, [1, 2])).toBeNull();
  });
  test("standingOf ranks only networks with enough homes", () => {
    const measures = ["hpdviol", "evict"];
    expect(standingOf([200, 10, 18, 2], measures, "hpdviol", q, 50)).toEqual({
      homes: 200,
      lots: 10,
      count: 18,
      per100: 9,
      ranked: true,
      pct: 90,
      median: 5,
    });
    expect(
      standingOf([20, 2, 18, 0], measures, "hpdviol", q, 50)?.pct,
    ).toBeNull();
    expect(standingOf(undefined, measures, "hpdviol", q, 50)).toBeNull();
  });
});
