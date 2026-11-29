import { expect, test } from "bun:test";
import { lastFullYear, nightShare, percentBelow } from "../src/lib/nightNoise";

test("night share leaves untimed complaints out", () => {
  expect(nightShare(30, 70)).toBe(0.3);
  expect(nightShare(0, 0)).toBeNull();
});

test("percent below", () => {
  expect(percentBelow([1, 2, 3, 4], 3.5)).toBe(75);
  expect(percentBelow([], 1)).toBe(0);
});

test("the last full year skips this year and a year to date", () => {
  expect(lastFullYear([2023, 2024, 2025, 2026], { "2026": "2026 to date" }, 2026)).toBe(2025);
  expect(lastFullYear([2023, 2024, 2025], { "2025": "2025 to date" }, 2027)).toBe(2024);
});
