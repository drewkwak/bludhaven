import { expect, test } from "bun:test";
import { DATASET_INDEX, loadDatasetDetails } from "@bludhaven/catalog";
import { domainOf, queryFor, rawDir } from "../src/sources/points/pull";
import { EXPANSION_SOURCES } from "../src/sources/points/expansion";
import { POINT_SOURCES, pointSource } from "../src/sources/points/sources";

test("PLACES pulls NYC's tracts raw from the CDC portal, one value per measure", () => {
  const s = pointSource("places")!;
  expect(domainOf(s.parts[0]!)).toContain("cdc.gov");
  const q = queryFor(s, s.parts[0]!, null);
  expect(q.$select).toStartWith("geolocation as pt, obesity_crudeprev as v_obesity");
  expect(q.$where).toContain("'36061'");
  expect((q as { $order?: string }).$order).toBe(":id");
});

test("FDNY and EMS group by ZIP, kind and period", () => {
  const f = queryFor(pointSource("fdny")!, pointSource("fdny")!.parts[0]!, 2024);
  expect(f.$select).toBe("zipcode as zip, incident_classification_group as c, date_trunc_ym(incident_datetime) as m, count(*) as n_incidents");
  const e = queryFor(pointSource("ems")!, pointSource("ems")!.parts[0]!, 2024);
  expect(e.$select).toContain("date_trunc_y(incident_datetime) as m");
});

test("restaurant grades count distinct restaurants per place, grade and month", () => {
  const s = pointSource("grades")!;
  const q = queryFor(s, s.parts[0]!, 2024);
  expect(q.$select).toBe("latitude as lat, longitude as lon, grade as c, date_trunc_ym(grade_date) as m, count(distinct camis) as n_graded_inspections");
  expect(q.$where).toContain("grade in ('A','B','C','P','Z')");
});

test("every pull has its own raw folder, even when two datasets query one table", () => {
  const dirs = POINT_SOURCES.flatMap((s) => s.parts.map((p) => rawDir(p)));
  expect(new Set(dirs).size).toBe(dirs.length);
});

test("tier 2 overrides add measures without changing the key", () => {
  expect(Object.keys(pointSource("housing-database-project-level")!.measures)).toEqual(["records", "net_units", "units_added", "units_removed"]);
});

test("every added source has a catalog entry with details", async () => {
  const details = await loadDatasetDetails();
  for (const s of EXPANSION_SOURCES) {
    expect(DATASET_INDEX.some((d) => d.id === s.dataset)).toBe(true);
    expect(details[s.dataset]?.notes).toBeTruthy();
  }
});

test("311 by type also sums days to close", () => {
  const s = pointSource("311x")!;
  const q = queryFor(s, s.parts[0]!, 2024);
  expect(q.$select).toContain("count(*) as n_requests");
  expect(q.$select).toContain("count(closed_date) as n_closed");
  expect(q.$select).toContain("sum(case(closed_date >= created_date, date_diff_d(closed_date, created_date), true, 0)) as n_days_open");
});

test("311 noise splits night (10 pm to 7 am), day and untimed midnight stamps, by month", () => {
  const s = pointSource("noise311")!;
  const q = queryFor(s, s.parts[0]!, 2024);
  expect(q.$select).toContain("'Night'");
  expect(q.$select).toContain("date_trunc_ym(created_date) as m");
  expect(q.$where).toContain("starts_with(upper(complaint_type), 'NOISE')");
  expect("$group" in q && q.$group).toBe("lat,lon,c,m");
});
