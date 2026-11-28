import { expect, test } from "bun:test";
import { clampYear, posterSrc, YEARS } from "./years";

test("clampYear keeps years in range", () => {
  expect(clampYear(2015)).toBe(2015);
  expect(clampYear("2012")).toBe(2012);
  expect(clampYear(1999)).toBe(2010);
  expect(clampYear(2099)).toBe(2024);
  expect(clampYear("nope")).toBe(2024);
});

test("poster paths", () => {
  expect(YEARS.length).toBe(15);
  expect(posterSrc(2010, 720)).toBe("/posters/2010-720.avif");
});
