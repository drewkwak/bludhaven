import { describe, expect, test } from "bun:test";
import {
  median,
  ordinal,
  percentileOf,
  quantiles,
  stand,
  standSentence,
} from "../src/features/dossier/stand";

const xs = Array.from({ length: 101 }, (_, i) => 1000 + i * 10); // 1000..2000

describe("where a place stands", () => {
  test("percentiles count values below and half the ties", () => {
    expect(percentileOf([1, 2, 3, 4], 3)).toBe(62.5);
    expect(percentileOf([1, 2, 3, 4], 0)).toBe(0);
    expect(percentileOf([1, 2, 3, 4], 9)).toBe(100);
    expect(percentileOf([], 1)).toBe(0);
  });

  test("quantiles interpolate and span the range", () => {
    const q = quantiles(xs);
    expect(q).toHaveLength(101);
    expect(q[0]).toBe(1000);
    expect(q[50]).toBe(1500);
    expect(q[100]).toBe(2000);
  });

  test("the margin becomes a range of percentiles", () => {
    const s = stand("amount", xs, 1500, 200, [1200, 1800]);
    expect(Math.round(s.pct)).toBe(50);
    expect(Math.round(s.pctLo)).toBe(30);
    expect(Math.round(s.pctHi)).toBe(70);
    expect(s.of).toBe(101);
    expect(standSentence(s, "tracts")).toBe(
      "Higher than 50% of tracts. Within its margin of error it could sit anywhere from the 30th to the 70th percentile.",
    );
  });

  test("a tight margin gets a short sentence, and the ends are never claimed", () => {
    expect(standSentence(stand("amount", xs, 1500, 10, []), "tracts")).toBe(
      "Higher than 50% of tracts.",
    );
    expect(standSentence(stand("amount", xs, 5000, 0, []), "tracts")).toBe(
      "Higher than 99% of tracts.",
    );
  });

  test("a top-coded estimate is open above", () => {
    const s = stand("amount", xs, 1900, 100, [], true);
    expect(s.hi).toBe(1900);
    expect(s.pctHi).toBe(100);
    expect(standSentence(s, "tracts")).toContain("likely higher");
  });

  test("median and ordinals", () => {
    expect(median([3, null, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([null])).toBeNull();
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "23rd",
    ]);
  });
});
