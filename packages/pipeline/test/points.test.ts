import { describe, expect, test } from "bun:test";
import { queryFor } from "../src/sources/points/pull";
import { POINT_SOURCES, pointSource } from "../src/sources/points/sources";
import { catMapping, slug } from "../src/cubes/points/build";

describe("point sources", () => {
  test("dataset keys are unique and every source has a headline measure", () => {
    const keys = POINT_SOURCES.map((s) => s.dataset);
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of POINT_SOURCES) expect(Object.keys(s.measures).length).toBeGreaterThan(0);
  });

  test("no source selects a person-name column", () => {
    const names = /(first_name|last_name|owner|entity_name|primary_contact|business_name|dba|ownername|respondent|legalname|(perp|vic|susp)_(race|sex|age)|applicant)/i;
    for (const s of POINT_SOURCES)
      for (const p of s.parts) for (const y of [2024, null]) expect(queryFor(s, p, y).$select).not.toMatch(names);
  });

  test("grouped pulls group and order by every key, by year", () => {
    const q = queryFor(pointSource("nypd")!, pointSource("nypd")!.parts[0]!, 2024);
    expect(q.$select).toBe("latitude as lat, longitude as lon, law_cat_cd as c, date_trunc_ym(cmplnt_fr_dt) as m, count(*) as n_complaints");
    expect((q as { $group?: string }).$group).toBe("lat,lon,c,m");
    expect(q.$where).toContain("cmplnt_fr_dt >= '2024-01-01T00:00:00' and cmplnt_fr_dt < '2025-01-01T00:00:00'");
  });

  test("a median measure pulls raw rows, and a part can place by lot instead", () => {
    const s = pointSource("sales")!;
    const q = queryFor(s, s.parts[1]!, 2026);
    expect(q.$select).toStartWith("borough as boro, block as block, lot as lot");
    expect(q.$select).toContain("sale_price as v_median_price");
    expect((q as { $order?: string }).$order).toBe(":id");
  });

  test("text dates filter by year as text", () => {
    expect(queryFor(pointSource("dobviol")!, pointSource("dobviol")!.parts[0]!, 2019).$where).toContain("issue_date >= '2019' and issue_date < '2020'");
    expect(queryFor(pointSource("dobcomplaints")!, pointSource("dobcomplaints")!.parts[0]!, 2019).$where).toContain("date_entered like '%/2019%'");
  });

  test("category slugs", () => {
    expect(slug("Garage & Parking Lot")).toBe("garage-and-parking-lot");
    expect(slug("FELONY")).toBe("felony");
    expect(slug("")).toBe("unknown");
  });
});

import { cleanLabel } from "../src/cubes/points/build";
test("category labels", () => {
  expect(cleanLabel("01  ONE FAMILY DWELLINGS   ", "codePrefix")).toBe("One family dwellings");
  expect(cleanLabel("E-ELEVATOR      ELEVATORREQUIRED", "afterDash")).toBe("Elevator");
  expect(cleanLabel("6S", undefined, { "6S": "Elevator: Single Device" })).toBe("Elevator: Single Device");
  expect(cleanLabel("5", undefined, { "05": "Permit: None" })).toBe("Permit: None");
  expect(cleanLabel("Electrical Wiring: Defective/Exposed –")).toBe("Electrical Wiring: Defective/Exposed");
});

test("category groups join raw values into one cube", () => {
  const m = catMapping({ cat: "complaint_type", topK: 2, catGroups: [{ match: "noise", label: "Noise" }] },
    ["Noise - Residential", "HEAT/HOT WATER", "Illegal Parking", "Noise - Vehicle"]);
  expect(m.get("Noise - Residential")).toEqual({ key: "noise", label: "Noise" });
  expect(m.get("Noise - Vehicle")).toEqual({ key: "noise", label: "Noise" });
  expect(m.get("Illegal Parking")!.key).toBe("other");
});

test("rodent inspections count rats found with another reason as rats found (place audit, cause F)", () => {
  const src = POINT_SOURCES.find((s) => s.dataset === "rodents")!;
  const m = catMapping(src, ["Passed", "Failed for Rat Activity", "Failed for Other R", "Failed for Rat Activity and Other Reason"]);
  expect(m.get("Failed for Rat Activity")!.key).toBe("failed-for-rat-activity");
  expect(m.get("Failed for Rat Activity and Other Reason")!.key).toBe("failed-for-rat-activity");
  expect(m.get("Passed")!.key).toBe("passed");
});
