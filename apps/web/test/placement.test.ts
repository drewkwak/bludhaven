import { expect, test } from "bun:test";
import type { DatasetQuality } from "@bludhaven/schema";
import { placementWords } from "../src/lib/placement";

const q = {
  placement: {
    columns: ["latitude", "longitude"],
    unplaced: { "2024": 0.078, "2025": 0.008 },
    shifts: [{ year: 2025, from: 0.078, to: 0.008 }],
  },
} as unknown as DatasetQuality;

test("a change by place across a year whose location coverage moved says so, with both shares", () => {
  const w = placementWords(q, 2024, 2025, "Crashes")!;
  expect(w).toContain("7.8% in 2024 to 0.8% in 2025");
  expect(w).toContain("more records landed on a place");
  expect(w).toContain("citywide total");
  expect(w.startsWith("Crashes: the share")).toBe(true);
});

test("a comparison that doesn't cross the shift says nothing", () => {
  expect(placementWords(q, 2022, 2024)).toBeUndefined();
  expect(placementWords(undefined, 2020, 2025)).toBeUndefined();
});
