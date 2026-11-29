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
