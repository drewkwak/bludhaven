import { expect, test } from "bun:test";
import { placeTrend, verdict } from "../src/lib/placeTrend";

test("the last full year against one and three years before, with the city's change", () => {
  const t = placeTrend([2021, 2022, 2023, 2024, 2025, 2026], [100, 110, 120, 100, 150, 40], [1000, 1000, 1000, 1000, 1100, 300], 2025)!;
  expect(t.years).toEqual([2021, 2022, 2023, 2024, 2025]);
  expect(t.steps[0]).toMatchObject({ from: 2024, to: 2025, a: 100, b: 150, pct: 50, clear: true });
  expect(t.steps[0]!.city).toBeCloseTo(10);
  expect(t.steps[1]!.from).toBe(2022);
  expect(verdict(t.steps[0]!)).toBe("rose");
  expect(verdict({ pct: 5, clear: false })).toBe("held about level");
});

test("no step without the years", () => {
  expect(placeTrend([2025], [5], [10], 2025)).toBeUndefined();
});
