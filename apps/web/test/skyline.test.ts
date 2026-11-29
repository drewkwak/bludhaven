import { expect, test } from "bun:test";
import { NO_VALUE } from "@bludhaven/schema";
import { columnsOf, nearest } from "../src/features/guide/skylineData";
import type { Places } from "../src/lib/data";

const places: Places = {
  tract: {},
  borough: {},
  nta: {
    BK0301: ["Bedford-Stuyvesant (West)", "Brooklyn", -73.95, 40.68],
    MN0101: ["Financial District", "Manhattan", -74.01, 40.707],
  },
  zip: { "11216": [-73.9492, 40.6803], "10004": [-74.0185, 40.6886], "10005": [-74.0083, 40.7061] },
};

test("a ZIP takes the nearest neighborhood's name", () => {
  expect(nearest(places.nta, -73.9492, 40.6803)).toBe("Bedford-Stuyvesant (West)");
  expect(nearest(places.nta, -74.0083, 40.7061)).toBe("Financial District");
});

test("columns are real counts (value × scale), busiest first, with no-value, zero and unplaced ZIPs left out", () => {
  const cols = columnsOf(["11216", "10004", "10005", "99999"], [100, 0, NO_VALUE, 50], 3, places);
  expect(cols.map((c) => [c.zip, c.count])).toEqual([["11216", 300]]);
  const two = columnsOf(["10005", "11216"], [10, 20], 1, places);
  expect(two.map((c) => c.zip)).toEqual(["11216", "10005"]);
});
