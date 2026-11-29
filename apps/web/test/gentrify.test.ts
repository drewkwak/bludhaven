import { describe, expect, test } from "bun:test";
import { gentrifying, typicalBy } from "../src/lib/gentrify";

describe("gentrifying", () => {
  test("only places that started at or below the median start count; parts average as percentiles", () => {
    const xs = [
      { id: "rich", start: 2500, rent: 90, build: 30, price: 90 },
      { id: "a", start: 900, rent: 60, build: 20, price: 50 },
      { id: "b", start: 1000, rent: 10, build: 2, price: 5 },
      { id: "c", start: 1100, rent: 40, build: null, price: 70 },
      { id: "mid", start: 1500, rent: 20, build: 5, price: 10 },
    ];
    const out = gentrifying(xs);
    expect(out.cityStart).toBe(1100);
    expect(out.rows.map((r) => r.id)).toEqual(["a", "c", "b"]);
    expect(out.rows[1]!.pcts[1]).toBeNull();
    expect(out.rows[0]!.pcts).toEqual([75, 67, 50]);
  });
  test("typical tract is the median per neighborhood", () => {
    expect(
      typicalBy([
        { nta: "x", v: 1 },
        { nta: "x", v: 3 },
        { nta: "x", v: 10 },
        { nta: "y", v: 4 },
      ]),
    ).toEqual(
      new Map([
        ["x", 3],
        ["y", 4],
      ]),
    );
  });
});
