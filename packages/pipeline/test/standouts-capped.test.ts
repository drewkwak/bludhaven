// Places whose count was capped at one spot are left out of that measure's standouts.
import { expect, test } from "bun:test";
import { cappedPlaces, withoutCapped } from "../src/standouts/capped";

const cells = [
  { year: 2025, tract: "36047007600", nta: "BK0702", zip: "11220" },
  { year: 2024, nta: "MN1001" },
];

test("a place with a capped spot that year is left out", () => {
  const v = new Map([
    ["BK0702", 109],
    ["BK0703", 40],
  ]);
  expect([...withoutCapped(v, cells, "nta", 2025).keys()]).toEqual(["BK0703"]);
  expect([...withoutCapped(v, cells, "nta", 2024).keys()]).toEqual(["BK0702", "BK0703"]);
  expect(cappedPlaces(cells, "zip", 2025)).toEqual(new Set(["11220"]));
});

test("no capped spots leaves the values as they are", () => {
  const v = new Map([["BK0702", 109]]);
  expect(withoutCapped(v, undefined, "nta", 2025)).toBe(v);
  expect(withoutCapped(v, [], "tract", 2025)).toBe(v);
});
