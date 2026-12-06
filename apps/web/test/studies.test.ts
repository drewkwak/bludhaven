import { describe, expect, test } from "bun:test";
import { STUDIES, studyOf, studyPath } from "../src/features/studies/data.server";

const season = () => studyOf("cheapest-month-to-rent")!;

test("slugs are unique and resolve", () => {
  expect(new Set(STUDIES.map((s) => s.slug)).size).toBe(STUDIES.length);
  for (const st of STUDIES) expect(studyOf(st.slug)).toBe(st);
  expect(studyOf("nope")).toBeNull();
  expect(studyPath("a")).toBe("/s/a");
});

describe("the cheapest month to rent", () => {
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  test("stays a draft until it is approved", () => {
    expect(season().approved).toBe(false);
  });
  test("every monthly series has twelve months, and the rent series average to the trend", () => {
    const st = season();
    for (const a of [st.rent.long, st.rent.recent, st.listings, st.cuts]) expect(a).toHaveLength(12);
    expect(Math.abs(sum(st.rent.long) / 12)).toBeLessThan(0.05);
    expect(Math.abs(sum(st.rent.recent) / 12)).toBeLessThan(0.05);
  });
  test("the headline gap is the chart's lowest month to its highest", () => {
    const { long } = season().rent;
    expect(Math.round(Math.max(...long) - Math.min(...long))).toBe(season().figure);
  });
  test("winter is the cheap end and summer the dear end of the chart", () => {
    const { long } = season().rent;
    const at = (i: number[]) => sum(i.map((m) => long[m]!)) / i.length;
    expect(at([0, 1])).toBeLessThan(at([6, 7]));
  });
  test("neighborhoods are sorted from the biggest winter saving, and counts fit their years", () => {
    const rows = season().places.rows;
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.gap).toBeGreaterThanOrEqual(rows[i - 1]!.gap);
    for (const r of rows) expect(r.won).toBeLessThanOrEqual(r.years);
  });
});
