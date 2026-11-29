import { describe, expect, test } from "bun:test";
import { bivariate, thirds } from "../src/lib/bivariate";

describe("bivariate", () => {
  test("thirds cut by rank", () => {
    expect(thirds([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual([3, 6]);
    expect(thirds([9, 1, 5])).toEqual([1, 5]);
  });

  test("classes pair each measure's third, a × 3 + b", () => {
    const pairs = Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, a: i, b: 8 - i }));
    const v = bivariate(pairs, "rent change", "evictions")!;
    expect(v.classes.get("t0")).toBe(2); // low a, high b
    expect(v.classes.get("t4")).toBe(1 * 3 + 1);
    expect(v.classes.get("t8")).toBe(2 * 3 + 0); // high a, low b
    expect(v.counts.reduce((x, y) => x + y, 0)).toBe(9);
    expect(v.counts[2]).toBe(3);
  });

  test("ties at zero stay in one third", () => {
    const pairs = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, a: i, b: i < 8 ? 0 : i }));
    const v = bivariate(pairs, "a", "b")!;
    const low = [...v.classes.entries()].filter(([id]) => Number(id.slice(1)) < 8).map(([, k]) => k % 3);
    expect(new Set(low)).toEqual(new Set([0]));
  });

  test("under nine areas there is no view", () => {
    expect(bivariate([{ id: "a", a: 1, b: 1 }], "a", "b")).toBeUndefined();
  });
});
