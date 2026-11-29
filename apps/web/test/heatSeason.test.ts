import { expect, test } from "bun:test";
import { monthIndex } from "@bludhaven/schema/building";
import { heatSeasons, seasonName, seasonOf } from "../src/lib/heatSeason";

test("heat seasons run October to May, named by the year they start", () => {
  expect(seasonOf(monthIndex(2024, 10))).toBe(2024);
  expect(seasonOf(monthIndex(2025, 2))).toBe(2024);
  expect(seasonOf(monthIndex(2025, 7))).toBeNull();
  expect(seasonName(2024)).toBe("2024–25");
});

test("counts by season, zero-filled, with summer apart", () => {
  const packed = [monthIndex(2023, 11), 2, monthIndex(2024, 1), 3, monthIndex(2024, 7), 1, monthIndex(2025, 12), 4];
  const h = heatSeasons(packed, 2022, monthIndex(2026, 1));
  expect(h.seasons.map((s) => [s.start, s.n])).toEqual([[2022, 0], [2023, 5], [2024, 0], [2025, 4]]);
  expect(h.summer).toBe(1);
  expect(h.latest).toBe(monthIndex(2025, 12));
});
