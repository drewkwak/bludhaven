import { describe, expect, test } from "bun:test";
import { clearOf, median, percentile, rankLevel } from "../src/indexes/around";

describe("around ranks", () => {
  test("mid-rank percentiles share ties", () => {
    const s = [0, 0, 0, 0, 5, 10];
    expect(percentile(s, 0)).toBe(33.3);
    expect(percentile(s, 10)).toBeCloseTo(91.7, 1);
    expect(percentile(s, 99)).toBe(100);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  test("clear only past 1.645·√expected", () => {
    expect(clearOf(14, 10)).toBe(0);
    expect(clearOf(16, 10)).toBe(1);
    expect(clearOf(4, 10)).toBe(-1);
    expect(clearOf(2, 0)).toBe(1);
  });

  test("rates per 1,000 homes beat raw counts, and zeros matter only when others have some", () => {
    const areas = ["a", "b", "c", "d", "e"];
    const homes = new Map([
      ["a", 1000],
      ["b", 1000],
      ["c", 1000],
      ["d", 4000],
      ["e", 10],
    ]);
    const counts = new Map([
      [
        "fires",
        new Map([
          ["a", 10],
          ["b", 10],
          ["c", 10],
          ["d", 40],
        ]),
      ],
      ["rare", new Map([["a", 3]])],
    ]);
    const r = rankLevel("tract", areas, counts, homes);
    const d = r.get("d")!.ds.fires!;
    expect(d[0]).toBe(90); // the biggest count…
    expect(d[1]).toBe(50); // …at the same rate as the rest
    expect(d[4]).toBe(0);
    expect(r.get("e")!.ds.fires![1]).toBeNull(); // 10 homes: no rate
    expect(r.get("e")!.ds.fires![4]).toBe(-1); // none where the typical tract has 10
    expect(r.get("b")!.ds.rare).toBeUndefined();
    expect(r.get("a")!.ds.rare![4]).toBe(1);
  });
});
