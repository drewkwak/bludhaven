import { expect, test } from "bun:test";
import { facilitySet, labelOf } from "../src/sets/facilities";

const row = (name: string, type: string, lon = -73.95, lat = 40.68) => ({
  name,
  type,
  address: "100 MAIN STREET",
  boro: "BROOKLYN",
  lon: String(lon),
  lat: String(lat),
});

test("named facilities by type, with private homes and rare types left out", () => {
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => row(`Center ${i}`, "SENIOR CENTER")),
    ...Array.from({ length: 6 }, (_, i) => row(`Provider ${i}`, "GROUP FAMILY DAY CARE")),
    ...Array.from({ length: 2 }, (_, i) => row(`Odd ${i}`, "RARE TYPE")),
    row("Far away", "SENIOR CENTER", -75, 41),
    row("", "SENIOR CENTER"),
  ];
  const set = facilitySet(rows, "2026-11-30");
  expect(set.kinds).toEqual([["senior-center", "Senior Center", 6, 6]]);
  expect(set.rows).toHaveLength(6);
  expect(set.rows[0]).toEqual([-73.95, 40.68, "Center 0", 0, "100 MAIN STREET, BROOKLYN"]);
});

test("labels read as words, with agency initials kept", () => {
  expect(labelOf("DAY CARE")).toBe("Day Care");
  expect(labelOf("NYPD PRECINCT")).toBe("NYPD Precinct");
});

test("liquor licenses: trade names, companies' legal names, never a person's own name", async () => {
  const { slaRows } = await import("../src/sets/facilities");
  const geo = { type: "Point", coordinates: [-73.99, 40.72] };
  const rows = slaRows([
    { dba: "THE CORNER BAR", legal: "JANE DOE", type: "On Premises Liquor", address: "1 A ST", city: "NEW YORK", geo },
    { dba: "", legal: "SMITH TAVERN LLC", type: "Tavern Wine", address: "2 B ST", city: "BROOKLYN", geo },
    { dba: "", legal: "JOHN SMITH", type: "Grocery Store", address: "3 C ST", city: "BROOKLYN", geo },
  ]);
  expect(rows.map((r) => [r.name, r.type])).toEqual([
    ["THE CORNER BAR", "Liquor license: On Premises Liquor"],
    ["SMITH TAVERN LLC", "Liquor license: Tavern Wine"],
  ]);
});
