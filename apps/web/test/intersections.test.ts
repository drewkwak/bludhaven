import { describe, expect, test } from "bun:test";
import {
  boroughIn,
  rankIntersections,
  sinceOf,
  xName,
  type XRow,
} from "../src/lib/intersections";

const a: XRow = [
  "ATLANTIC AVENUE",
  "PENNSYLVANIA AVENUE",
  "BROOKLYN",
  -73.9,
  40.6,
  "BK0505",
  [
    [2019, 50, 30, 2, 5, 1],
    [2023, 20, 10, 0, 2, 3],
  ],
];
const b: XRow = [
  "QUEENS BOULEVARD",
  "71 AVENUE",
  "QUEENS",
  -73.8,
  40.7,
  "QN0601",
  [[2023, 30, 25, 1, 9, 0]],
];
const c: XRow = [
  "NORTHERN BOULEVARD",
  "JUNCTION BOULEVARD",
  "QUEENS",
  -73.8,
  40.75,
  "QN0301",
  [[2024, 40, 40, 0, 4, 6]],
];

describe("intersections", () => {
  test("sums since a year and ranks by severity, pedestrians or cyclists", () => {
    expect(sinceOf(a, 2021)).toEqual([20, 10, 0, 2, 3]);
    expect(
      rankIntersections([a, b, c], 2021, "severity").map((x) => x.row[0]),
    ).toEqual(["QUEENS BOULEVARD", "NORTHERN BOULEVARD", "ATLANTIC AVENUE"]);
    expect(rankIntersections([a, b, c], 2021, "cyc")[0]!.row[0]).toBe(
      "NORTHERN BOULEVARD",
    );
    expect(
      rankIntersections([a, b, c], 2021, "severity", "BROOKLYN").length,
    ).toBe(1);
  });
  test("names", () => {
    expect(boroughIn("Most dangerous intersections in Queens")).toBe("QUEENS");
    expect(boroughIn("worst intersections in staten island")).toBe(
      "STATEN ISLAND",
    );
    expect(boroughIn("worst intersections")).toBeUndefined();
    expect(xName(b)).toBe("Queens Boulevard & 71 Avenue");
  });
});
