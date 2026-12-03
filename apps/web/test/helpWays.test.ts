import { expect, test } from "bun:test";
import { awayLabel, onScreen, WAYS, waysFor } from "../src/lib/helpWays";
import { walkMinutes } from "../src/lib/subway";

test("ways in show when the reader narrows to shelter or legal", () => {
  expect(waysFor(["shelter"], 7).map((w) => w.title)).toEqual(["Shelter: where to go tonight"]);
  expect(waysFor(["legal", "food"], 7).length).toBe(1);
  expect(waysFor(["food", "shelter", "legal"], 7)).toEqual([]);
  expect(waysFor(["food"], 7)).toEqual([]);
});

test("every line is a terse label", () => {
  for (const w of Object.values(WAYS)) for (const l of w!.lines) expect(l.length).toBeLessThanOrEqual(90);
});

test("far places show a distance, not a walk", () => {
  expect(awayLabel(800, walkMinutes)).toBe("13 min");
  expect(awayLabel(6200, walkMinutes)).toBe("6.2 km");
});

test("the spot a fit framed stays the list's spot while it is on screen", () => {
  // "Shelter in the Bronx" fits the Bronx and Midtown: the view moves to about 125th St at z10.7.
  const bronx: [number, number] = [-73.865, 40.845];
  expect(onScreen(bronx, { lon: -73.9302, lat: 40.8026, zoom: 10.68 })).toBe(true);
  // Panned away to Brooklyn at street level, the map's middle takes over again.
  expect(onScreen(bronx, { lon: -73.95, lat: 40.68, zoom: 15 })).toBe(false);
});
