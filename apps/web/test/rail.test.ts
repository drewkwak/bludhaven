import { describe, expect, test } from "bun:test";
import { railAt, railScale } from "../src/lib/rail";
import { quantile } from "../src/lib/math";

describe("rail", () => {
  test("quantile interpolates between neighbors", () => {
    expect(quantile([0, 10], 0.5)).toBe(5);
    expect(quantile([1, 2, 3, 4, 5], 0)).toBe(1);
    expect(quantile([1, 2, 3, 4, 5], 1)).toBe(5);
    expect(quantile([], 0.5)).toBe(0);
  });
  test("railAt clamps to the rail", () => {
    expect(railAt(10, 5)).toBe(50);
    expect(railAt(10, 50)).toBe(100);
    expect(railAt(10, -1)).toBe(0);
    expect(railAt(0, 3)).toBe(0);
  });
  test("an outlier doesn't flatten the rest", () => {
    const xs = [...Array.from({ length: 99 }, (_, i) => i / 10), 1000];
    const r = railScale(xs);
    expect(r.max).toBeLessThan(11);
    expect(r.median).toBeGreaterThan(40);
    expect(r.median).toBeLessThan(60);
  });
  test("ticks crowd where places sit, and the path draws each", () => {
    const r = railScale([1, 1, 1, 1, 1, 1, 1, 1, 9, 10], 10);
    expect(r.ticks.length).toBe(10);
    expect(r.ticks.filter((x) => x < 20).length).toBeGreaterThanOrEqual(7);
    expect(r.path.match(/M/g)?.length).toBe(10);
  });
  test("an empty set has no ticks", () => {
    expect(railScale([]).ticks).toEqual([]);
    expect(railScale([NaN]).path).toBe("");
  });
});
