import { expect, test } from "bun:test";
import { NO_VALUE } from "@bludhaven/schema";
import { columnsOf, nearest } from "../src/features/guide/skylineData";
import { CubeFlag } from "@bludhaven/schema";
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

test("each measure has its own form and question, and a dot stands for a round number of records", async () => {
  const { LENSES, perDot, MAX_DOTS } = await import("../src/features/guide/skylineData");
  expect(new Set(LENSES.map((l) => l.form))).toEqual(new Set(["changed", "signature", "city", "dots", "tiles"]));
  // Crime is dots, not a glow or heatmap, so a visitor sees where incidents cluster.
  expect(LENSES.find((l) => l.id === "crime")!.form).toBe("dots");
  expect(LENSES.find((l) => l.id === "rent")!.money).toBe(true);
  for (const l of LENSES) expect(l.ask("10009")).toContain("10009");
  expect(perDot(900)).toBe(1);
  expect(perDot(MAX_DOTS * 3)).toBe(5);
  expect(perDot(30_000)).toBe(20);
  expect(30_000 / perDot(30_000)).toBeLessThanOrEqual(MAX_DOTS);
});

test("a ZIP at the census's top value is marked, so it is never ranked", () => {
  const T = CubeFlag.topCoded;
  const cols = columnsOf(["10004", "10005", "11216"], [3501, 3501, 2400], 1, places, [T, T, 0]);
  expect(cols.filter((c) => c.capped).map((c) => c.zip)).toEqual(["10004", "10005"]);
  expect(cols.find((c) => c.zip === "11216")!.capped).toBeUndefined();
});
