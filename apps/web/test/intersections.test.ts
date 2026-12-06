import { describe, expect, test } from "bun:test";
import { bikeAt, bikeTally, boroughIn, rankIntersections, sinceOf, xName, type XRow } from "../src/lib/intersections";

const a: XRow = ["ATLANTIC AVENUE", "PENNSYLVANIA AVENUE", "BROOKLYN", -73.9, 40.6, "BK0505", [[2019, 50, 30, 2, 5, 1], [2023, 20, 10, 0, 2, 3]]];
const b: XRow = ["QUEENS BOULEVARD", "71 AVENUE", "QUEENS", -73.8, 40.7, "QN0601", [[2023, 30, 25, 1, 9, 0]]];
const c: XRow = ["NORTHERN BOULEVARD", "JUNCTION BOULEVARD", "QUEENS", -73.8, 40.75, "QN0301", [[2024, 40, 40, 0, 4, 6]]];

describe("intersections", () => {
  test("sums since a year and ranks by severity, pedestrians or cyclists", () => {
    expect(sinceOf(a, 2021)).toEqual([20, 10, 0, 2, 3]);
    expect(rankIntersections([a, b, c], 2021, "severity").map((x) => x.row[0])).toEqual(["QUEENS BOULEVARD", "NORTHERN BOULEVARD", "ATLANTIC AVENUE"]);
    expect(rankIntersections([a, b, c], 2021, "cyc")[0]!.row[0]).toBe("NORTHERN BOULEVARD");
    expect(rankIntersections([a, b, c], 2021, "severity", "BROOKLYN").length).toBe(1);
  });

  test("a neighborhood keeps only its own corners", () => {
    expect(rankIntersections([a, b, c], 2021, "severity", undefined, new Set(["QN0301", "QN0302"])).map((x) => x.row[0])).toEqual(["NORTHERN BOULEVARD"]);
    expect(rankIntersections([a, b, c], 2021, "severity", undefined, new Set(["MN0101"]))).toEqual([]);
  });
  test("names", () => {
    expect(boroughIn("Most dangerous intersections in Queens")).toBe("QUEENS");
    expect(boroughIn("worst intersections in staten island")).toBe("STATEN ISLAND");
    expect(boroughIn("worst intersections")).toBeUndefined();
    expect(xName(b)).toBe("Queens Boulevard & 71 Avenue");
  });

  test("bike facility at the corner, when the set has the 8th field", () => {
    expect(bikeAt(a, 25)).toBeUndefined();
    expect(bikeTally([a, b])).toBeUndefined();
    const bike = (r: XRow, b: XRow[7]): XRow => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], b];
    const p = bike(a, ["I", 2019]);
    const n = bike(b, null);
    const sh = bike(c, ["III", null]);
    expect(bikeAt(p, 25)).toBe("protected lane within 25 m, since 2019");
    expect(bikeAt(n, 25)).toBe("no bike lane within 25 m");
    expect(bikeAt(sh, 25)).toBe("shared lane within 25 m");
    expect(bikeTally([p, n, sh])).toEqual({ protected: 1, other: 1, none: 1 });
  });
});
