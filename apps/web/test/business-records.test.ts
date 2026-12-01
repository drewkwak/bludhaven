import { describe, expect, test } from "bun:test";
import { BUSINESS_SETS, recordUrl, sourceSets } from "../src/features/business/records";

describe("links to a business's own city records", () => {
  test("a restaurant links to its DOHMH inspection rows by CAMIS, newest first", () => {
    const u = new URL(recordUrl(true, "90000001"));
    expect(u.origin).toBe("https://data.cityofnewyork.us");
    expect(u.pathname).toBe(`/resource/${BUSINESS_SETS.inspections}.json`);
    expect(u.searchParams.get("camis")).toBe("90000001");
    expect(u.searchParams.get("$order")).toBe("inspection_date DESC");
  });

  test("a DCWP business links to its license rows by business id", () => {
    const u = new URL(recordUrl(false, "BA-9000001-2024"));
    expect(u.pathname).toBe(`/resource/${BUSINESS_SETS.licenses}.json`);
    expect(u.searchParams.get("business_unique_id")).toBe("BA-9000001-2024");
  });

  test("sources name each dataset the page reads", () => {
    expect(sourceSets(true).map((r) => r.href)).toEqual([
      `https://data.cityofnewyork.us/d/${BUSINESS_SETS.inspections}`,
    ]);
    expect(sourceSets(false)).toHaveLength(3);
  });
});
