import { describe, expect, test } from "bun:test";
import {
  crimeKindsAsked,
  incidentsIn,
  monthOf,
  perYear,
  placeAsked,
  violenceAsked,
  violencePins,
  type Incident,
} from "../src/lib/crime";
import type { Places } from "../src/lib/data";

describe("crime questions", () => {
  test("a breakdown by type is asked in the words people use", () => {
    for (const q of [
      "what sort of crimes",
      "what kinds of crime in Bed-Stuy",
      "which types of crimes happen here",
      "crimes by type in Harlem",
      "most common crimes in the Bronx",
    ])
      expect(crimeKindsAsked(q)).toBe(true);
    for (const q of ["is crime going up in bed stuy", "is Astoria safe", "crime in Bushwick"])
      expect(crimeKindsAsked(q)).toBe(false);
  });
  test("murders and shootings are their own incidents", () => {
    expect(violenceAsked("where did the murders happen in Bed-Stuy")).toBe("murder");
    expect(violenceAsked("homicides near me")).toBe("murder");
    expect(violenceAsked("shootings in East New York")).toBe("shooting");
    expect(violenceAsked("is crime going up")).toBeUndefined();
  });
});

const rows: Incident[] = [
  { t: "murder", m: "2024-03", x: -73.94, y: 40.68, nta: "BK0302", w: "Street", io: "outside" },
  { t: "murder", m: "2025-07", x: -73.93, y: 40.69, nta: "BK0302", w: "Home", io: "inside" },
  { t: "shooting", m: "2025-08", x: -73.92, y: 40.69, nta: "BK0302", f: 1, v: 2 },
  { t: "murder", m: "2025-01", x: -73.99, y: 40.75, nta: "MN0502" },
];

describe("murders in a place", () => {
  test("filters to the kind and the neighborhoods, newest first", () => {
    expect(incidentsIn(rows, "murder", ["BK0302"]).map((r) => r.m)).toEqual(["2025-07", "2024-03"]);
    expect(incidentsIn(rows, "murder", undefined)).toHaveLength(3);
  });
  test("counts each year from the first on file, empty years included", () => {
    expect(perYear(incidentsIn(rows, "murder", ["BK0302"]), 2023, 2025)).toEqual([
      { year: 2023, n: 0 },
      { year: 2024, n: 1 },
      { year: 2025, n: 1 },
    ]);
  });
  test("draws dots with the latest year bright and a card for each", () => {
    const v = violencePins(incidentsIn(rows, "murder", ["BK0302"]), "murder", "in Bedford-Stuyvesant", 2016);
    expect(v.n).toBe(2);
    expect(v.legend).toEqual([
      { label: "In 2025", n: 1, on: true },
      { label: "2016 to 2024", n: 1, on: false },
    ]);
    expect(v.points.features.map((f) => f.properties.on)).toEqual([1, 0]);
    expect(v.card(0)).toEqual({ title: "Murder, July 2025", lines: ["Home, inside"] });
    expect(v.caption).toBe(
      "Murders: one dot per murder, at the spot NYPD publishes, bright for 2025. Click one for its card.",
    );
    expect(violencePins(incidentsIn(rows, "shooting", undefined), "shooting", "citywide", 2016).card(0)?.lines).toEqual(
      ["Kind of place not recorded", "Fatal · 2 people shot"],
    );
    expect(monthOf("2025-07")).toBe("July 2025");
  });
});

describe("the place asked about, whole", () => {
  const places = {
    tract: {},
    borough: { "3": ["Brooklyn", -73.95, 40.65] },
    nta: {
      BK0301: ["Bedford-Stuyvesant (West)", "Brooklyn", -73.95, 40.68],
      BK0302: ["Bedford-Stuyvesant (East)", "Brooklyn", -73.93, 40.68],
      BK0401: ["Bushwick (West)", "Brooklyn", -73.92, 40.7],
    },
    zip: {},
  } as unknown as Places;
  const west = [{ kind: "nta" as const, id: "BK0301" }];
  test("a name over two neighborhoods keeps both, though the query carried one", () => {
    expect(placeAsked(west, "what sort of crimes in Bedford-Stuyvesant", places).map((e) => e.id)).toEqual([
      "BK0301",
      "BK0302",
    ]);
  });
  test("a question about another place, or none, leaves the entity alone", () => {
    expect(placeAsked(west, "what sort of crimes in Bushwick", places)).toBe(west);
    expect(placeAsked(west, "what sort of crimes", places)).toBe(west);
    expect(placeAsked(west, undefined, places)).toBe(west);
  });
});
