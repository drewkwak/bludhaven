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
