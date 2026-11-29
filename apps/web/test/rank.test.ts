import { describe, expect, test } from "bun:test";
import { rankTop } from "../src/lib/rank";

describe("rankTop", () => {
  test("a cap shared by more areas than the cut keeps every capped area, whatever their IDs", () => {
    // The bug: 96 tracts capped at $3,619; the top ten were the ten with the lowest GEOIDs (Brooklyn).
    const xs = [
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `36047${String(i).padStart(6, "0")}`,
        v: 3619,
        capped: true,
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `36061${String(i).padStart(6, "0")}`,
        v: 3619,
        capped: true,
      })),
      { id: "36061005200", v: 3618 },
      { id: "36081003301", v: 3580 },
    ];
    const r = rankTop(xs, "top", 10);
    expect(r.rows.length).toBe(20);
    expect(r.capped).toBe(20);
    expect(r.tied).toBe(20);
    expect(r.rows.filter((x) => x.id.startsWith("36061")).length).toBe(8);
    expect(r.rows.some((x) => x.id === "36061005200")).toBe(false);
  });
  test("a capped value outranks an uncapped one of the same number", () => {
    const r = rankTop(
      [
        { id: "a", v: 3619 },
        { id: "b", v: 3619, capped: true },
      ],
      "top",
      1,
    );
    expect(r.rows.map((x) => x.id)).toEqual(["b"]);
    expect(r.tied).toBe(0);
  });
  test("no tie at the cut: exactly n", () => {
    const xs = Array.from({ length: 30 }, (_, i) => ({ id: String(i), v: i }));
    const r = rankTop(xs, "top", 10);
    expect(r.rows.map((x) => x.v)).toEqual([
      29, 28, 27, 26, 25, 24, 23, 22, 21, 20,
    ]);
    expect(r.tied + r.capped).toBe(0);
    expect(rankTop(xs, "bottom", 3).rows.map((x) => x.v)).toEqual([0, 1, 2]);
  });
  test("an ordinary tie across the cut is kept whole too", () => {
    const r = rankTop(
      [
        { id: "a", v: 5 },
        { id: "b", v: 4 },
        { id: "c", v: 4 },
        { id: "d", v: 1 },
      ],
      "top",
      2,
    );
    expect(r.rows.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(r.tied).toBe(2);
  });
  test("fewer areas than n", () => {
    expect(rankTop([{ id: "a", v: 1 }], "top", 10).rows.length).toBe(1);
    expect(rankTop([], "top", 10).rows).toEqual([]);
  });
});
