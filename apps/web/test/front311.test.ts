import { describe, expect, test } from "bun:test";
import { pctOf, tableOf } from "../src/features/guide/front311";

// The 311 manifest's headline as the e2e fixture has it (citywide yearly totals, 2026 in progress).
const HEAD = {
  partialYear: 2026,
  city: {
    years: [2020, 2021, 2022, 2023, 2024, 2025, 2026],
    values: [2942024, 3220882, 3169960, 3224723, 3457597, 3655759, 3629213],
  },
  cityByCategory: {
    "heat-hot-water": [165016, 199618, 264390, 229509, 264750, 315948, 280311],
    noise: [700000, 768196, 790000, 800000, 810000, 833019, 820000],
    "made-up": [1, 2, 3, 4, 5, 6, 7],
  },
};

describe("the home page's 311 table", () => {
  test("compares the last complete year with four years before, never the year in progress", () => {
    const t = tableOf(HEAD);
    expect([t?.from, t?.to]).toEqual([2021, 2025]);
    expect(t?.rows.map((r) => r.cat)).toEqual(["heat-hot-water", "noise", ""]);
    const [heat] = t?.rows ?? [];
    expect(heat?.values).toEqual([199618, 264390, 229509, 264750, 315948]);
    expect(heat && pctOf(heat)).toBe(58);
    const all = t?.rows.at(-1);
    expect(all && pctOf(all)).toBe(14);
  });

  test("leaves out a category that lacks a year, and has no table without the city line", () => {
    const short = { ...HEAD, cityByCategory: { noise: [1, 2] } };
    expect(tableOf(short)).toBeUndefined();
    expect(tableOf({ cityByCategory: HEAD.cityByCategory })).toBeUndefined();
    expect(tableOf(undefined)).toBeUndefined();
  });
});
