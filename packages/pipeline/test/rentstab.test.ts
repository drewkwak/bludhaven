import { describe, expect, test } from "bun:test";
import { decodeCube, encodeCube } from "@bludhaven/schema";
import { cubeYears, doubledYears, stabLost } from "../src/buildings/rentstab";

describe("rent-stabilized units", () => {
  test("a single bill year read twice comes back to the count around it (QA-109)", () => {
    const r = (bbl: string, y: number, u: number) => ({ bbl, y, u });
    expect(doubledYears([r("a", 2016, 70), r("a", 2017, 140), r("a", 2018, 70), r("a", 2019, 70)])).toEqual([r("a", 2017, 70)]);
    // A doubling that lasts, a missing year beside it, a lot boundary, and zero units are all left alone.
    expect(doubledYears([r("b", 2016, 10), r("b", 2017, 20), r("b", 2018, 20)])).toEqual([]);
    expect(doubledYears([r("c", 2015, 10), r("c", 2017, 20), r("c", 2018, 10)])).toEqual([]);
    expect(doubledYears([r("d", 2016, 10), r("e", 2017, 20), r("e", 2018, 10)])).toEqual([]);
    expect(doubledYears([r("f", 2016, 0), r("f", 2017, 0), r("f", 2018, 0)])).toEqual([]);
  });

  test("lost list ranks by units lost and keeps only lots that lost some", () => {
    const rows = stabLost([
      { bbl: "1", a: "1 A ST", first: 40, last: 10 },
      { bbl: "2", a: "2 B ST", first: 12, last: 12 },
      { bbl: "3", a: null, first: 80, last: 0 },
      { bbl: "4", a: "4 D ST", first: 5, last: 9 },
      { bbl: "0", a: "0 Z ST", first: 31, last: 1 },
    ], 10);
    expect(rows).toEqual([["3", null, 80, 0], ["0", "0 Z ST", 31, 1], ["1", "1 A ST", 40, 10]]);
    expect(stabLost([{ bbl: "1", a: null, first: 2, last: 1 }, { bbl: "2", a: null, first: 3, last: 1 }], 1)).toEqual([["2", null, 3, 1]]);
  });

  test("sums land in the ids file's order, a year per slice, unknown areas dropped", () => {
    const { years, scale, cube } = cubeYears([
      { g: "b", y: 2007, u: 120 }, { g: "a", y: 2007, u: 30 }, { g: "a", y: 2023, u: 10 }, { g: "zz", y: 2023, u: 999 },
    ], ["a", "b", "c"]);
    expect(years).toEqual([2007, 2023]);
    expect(scale).toBe(1);
    expect([...cube[0]!.value]).toEqual([30, 120, 0]);
    expect([...cube[1]!.value]).toEqual([10, 0, 0]);
    const back = decodeCube(encodeCube({ kind: "series", basis: "nominal", dollarYear: 0, nAreas: 3, years: cube }).buffer as ArrayBuffer);
    expect(back.years.map((y) => y.year)).toEqual([2007, 2023]);
  });

  test("big counts get a scale so they fit in 16 bits", () => {
    const { scale, cube } = cubeYears([{ g: "a", y: 2020, u: 130_001 }], ["a"]);
    expect(scale).toBe(3);
    expect(cube[0]!.value[0]).toBe(Math.round(130_001 / 3));
  });
});
