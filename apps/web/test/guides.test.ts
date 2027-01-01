import { describe, expect, test } from "bun:test";
import { guideOf } from "../src/features/guides/rows";
import { STATIC_PAGES } from "../src/features/seo/crawl";
import type { TopLots } from "../src/lib/topLots";

const top: TopLots = {
  v: 1,
  cols: [],
  minUnits: 10,
  most: [
    ["1009720001", "350 5 AVENUE", 120, 40, 5, 60],
    ["2000010001", null, null, 12, 1, 20],
  ],
  perHome: [],
  stabYears: [2007, 2024],
  stabLost: [
    ["3000010001", "10 EXAMPLE STREET", 80, 20],
    ["4000010001", "1 SAME PLACE", 5, 5],
  ],
};
const BORO = { "1": "Manhattan", "2": "Bronx", "3": "Brooklyn", "4": "Queens" };

describe("guide pages", () => {
  test("open violations list keeps counts, homes and a readable address", () => {
    const g = guideOf(top, { measures: [{ key: "hpdviol.open", asOf: "2026-12-01" }] }, BORO);
    expect(g.open[0]).toEqual({ bbl: "1009720001", address: "350 5th Avenue", borough: "Manhattan", n: 40, of: 120 });
    expect(g.open[1]?.address).toBe("2000010001");
    expect(g.open[1]?.of).toBeNull();
    expect(g.openAsOf).toBe("2026-12-01");
  });

  test("stabilized list shows losses only, as first minus last", () => {
    const g = guideOf(top, undefined, BORO);
    expect(g.lost).toHaveLength(1);
    expect(g.lost[0]).toMatchObject({ bbl: "3000010001", n: 60, of: 80, borough: "Brooklyn" });
    expect(g.stabYears).toEqual([2007, 2024]);
    expect(g.openAsOf).toBeNull();
  });

  test("the guides are in the sitemap", () => {
    expect(STATIC_PAGES).toContain("/rent-stabilized");
    expect(STATIC_PAGES).toContain("/building-violations");
    expect(STATIC_PAGES).toContain("/tenant-help");
  });
});
