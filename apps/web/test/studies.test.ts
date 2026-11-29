import { describe, expect, test } from "bun:test";
import { STUDIES, studyOf, studyPath } from "../src/features/studies/data.server";

describe("studies", () => {
  test("each study has a year either side of the event for both groups", () => {
    for (const st of STUDIES) {
      expect(st.months.sold).toHaveLength(25);
      expect(st.months.control).toHaveLength(25);
    }
  });
  test("slugs are unique and resolve", () => {
    expect(new Set(STUDIES.map((s) => s.slug)).size).toBe(STUDIES.length);
    for (const st of STUDIES) expect(studyOf(st.slug)).toBe(st);
    expect(studyOf("nope")).toBeNull();
    expect(studyPath("a")).toBe("/s/a");
  });
  test("the sale study stays a draft until Andrew approves it", () => {
    expect(studyOf("building-sales-and-construction")?.approved).toBe(false);
  });
  test("the headline ratio matches the chart: bought buildings, year after over year before", () => {
    const st = studyOf("building-sales-and-construction")!;
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    const after = sum(st.months.sold.slice(13)) / sum(st.months.sold.slice(0, 12));
    expect(Math.abs(after - st.ratio)).toBeLessThan(0.5);
    expect(sum(st.months.control.slice(13)) / sum(st.months.control.slice(0, 12))).toBeLessThan(1.1);
  });
});

describe("where the sale study leads", () => {
  test("stabilized loss rises with construction complaints, from the not-yet-sold baseline", () => {
    const rows = studyOf("building-sales-and-construction")!.leads!.rows;
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.share).toBeGreaterThan(rows[i - 1]!.share);
  });
});

test("the stabilized lead explains the routes and what the data cannot say", () => {
  const r = studyOf("building-sales-and-construction")?.leads?.routes;
  expect(r?.items.length).toBeGreaterThanOrEqual(4);
  expect(r?.limits).toContain("not which");
});
