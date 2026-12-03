import { describe, expect, test } from "bun:test";
import { BUSINESS_SETS, cityRecord, sourceSets } from "../src/features/business/records";

const at = (href: string) => new URL(href);

describe("links to a business's own city record", () => {
  test("a restaurant opens the Health Department grade page for its CAMIS", () => {
    const r = cityRecord({ id: "90000001", inspections: [] });
    expect(r?.href).toBe("https://a816-health.nyc.gov/ABCEatsRestaurants/#!/Search/90000001");
    expect(r?.label).toBe("City inspection record ↗");
  });

  test("a licensed DCWP business opens its license rows", () => {
    const u = at(
      cityRecord({ id: "BA-9000001-2024", licenses: [["1", "Tobacco Retail Dealer", "Active", "", ""]] as never })!
        .href,
    );
    expect(u.origin).toBe("https://data.cityofnewyork.us");
    expect(u.pathname).toBe(`/resource/${BUSINESS_SETS.licenses}.json`);
    expect(u.searchParams.get("business_unique_id")).toBe("BA-9000001-2024");
  });

  test("a DCWP business with no license opens the set that holds it, never an empty license list", () => {
    const inspected = cityRecord({ id: "BA-1-2023", licenses: [], dcwp_inspections: [{}] as never });
    expect(at(inspected!.href).pathname).toBe(`/resource/${BUSINESS_SETS.dcwpInspections}.json`);
    const complained = cityRecord({ id: "BA-2-2023", complaints: [{}] as never });
    expect(at(complained!.href).pathname).toBe(`/resource/${BUSINESS_SETS.complaints}.json`);
    expect(complained!.label).toBe("City complaint record ↗");
  });

  test("a business with no rows in any set gets no record link", () => {
    expect(cityRecord({ id: "BA-3-2023" })).toBeNull();
  });

  test("sources name each dataset the page reads", () => {
    expect(sourceSets(true).map((r) => r.href)).toEqual([
      `https://data.cityofnewyork.us/d/${BUSINESS_SETS.inspections}`,
    ]);
    expect(sourceSets(false)).toHaveLength(3);
  });
});
