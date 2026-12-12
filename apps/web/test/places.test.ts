import { describe, expect, test } from "bun:test";
import type { AcsSet, DatasetQuality } from "@bludhaven/schema";
import { noRate } from "../src/lib/placeVerdict";
import { shareText } from "../src/features/dossier/stand";
import { lastFullYear } from "../src/lib/lastFullYear";
import { mergeLots } from "../src/features/dossier/placeLots";
import { parseQuestion, unknownPlace } from "../src/lib/parse";
import type { Places } from "../src/lib/data";
import { placesTyped } from "../src/lib/placeTyped";
import { ntaUse, placeUse } from "../src/lib/view";
import { placeTrend, verdict } from "../src/lib/placeTrend";
import { placementWords } from "../src/lib/placement";
import { perKm2 } from "../src/lib/area";
import { groupName, sharedName } from "../src/lib/ntaName";
import { schoolsByNta, type SchoolsSet } from "../src/lib/schools";
import { gentrifying, typicalBy } from "../src/lib/gentrify";

describe("place-audit", () => {
  describe("place audit fixes", () => {
    const acs = {
      fields: ["population", "housing_units"],
      tract: {},
      zip: {},
      nta: { MN0502: [23000, 500, 15000, 200], BK0101: [300, 50, 150, 30], BK0102: [60000, 900, 30000, 400] },
      jobs: { source: "t", year: 2022, tract: {}, nta: { MN0502: 230000, BK0102: 20000 }, zip: {}, city: { nyc: 1 } },
    } as unknown as AcsSet;

    test("a place with no rate per resident says why (cause J)", () => {
      expect(noRate("Central Park", ["MN6491"], acs)).toMatch(/^Few or no people live in Central Park/);
      expect(noRate("Tiny", ["BK0101"], acs)).toMatch(/^Only about 300 people live in Tiny/);
      expect(noRate("Midtown", ["MN0502"], acs)).toMatch(/^Midtown has about 10 jobs per resident/);
      expect(noRate("Elsewhere", ["BK0102"], acs)).toMatch(/^No records for/);
    });

    test("percentile words never say 100% or 0% (cause D)", () => {
      expect(shareText(99.98, 2185, "tracts")).toBe("Among the highest 1% of 2,185 tracts");
      expect(shareText(0.3, 2185, "tracts")).toBe("Among the lowest 1% of 2,185 tracts");
      expect(shareText(99.9, 2185, "tracts", "Faster", "Slower")).toBe("Among the fastest 1% of 2,185 tracts");
      expect(shareText(82.4, 196, "neighborhoods")).toBe("Higher than 82% of 196 neighborhoods");
      // Rounded like standSentence, so the two never differ by one (spot-check, Nov 30).
      expect(shareText(91.6, 196, "neighborhoods")).toBe("Higher than 92% of 196 neighborhoods");
      expect(shareText(35.6, 196, "neighborhoods")).toBe("Lower than 64% of 196 neighborhoods");
      expect(shareText(20, 196, "neighborhoods")).toBe("Lower than 80% of 196 neighborhoods");
    });

    test("counts read the last whole year of the event data, not the rent survey's (cause N)", () => {
      expect(lastFullYear([{ years: [2023, 2024, 2025, 2026], partialYear: 2026 }, { years: [2024, 2025] }])).toBe(2025);
      expect(lastFullYear([])).toBeUndefined();
    });

    test("a neighborhood's homes and busiest buildings come from its tracts (cause P)", () => {
      const m = mergeLots([
        {
          lots: 10,
          units: 100,
          top: [
            ["1", "A", 20, 5, 9],
            ["2", "B", 10, 0, 40],
          ],
        },
        { lots: 5, units: 50, top: [["3", "C", 30, 12, 15]] },
      ]);
      expect(m.lots).toBe(15);
      expect(m.units).toBe(150);
      expect(m.top.map((x) => x[0])).toEqual(["3", "1", "2"]);
    });
  });
});

describe("place-names", () => {
  const places = {
    tract: {},
    borough: { "4": ["Queens", -73.8, 40.7] },
    nta: {
      QN0101: ["Astoria (North)-Ditmars-Steinway", "Queens", -73.91, 40.775],
      QN0103: ["Astoria (Central)", "Queens", -73.92, 40.765],
      QN0104: ["Astoria (East)-Woodside (North)", "Queens", -73.91, 40.76],
      QN0191: ["Astoria Park", "Queens", -73.92, 40.78],
      MN0501: ["Midtown South-Flatiron-Union Square", "Manhattan", -73.99, 40.745],
      MN0502: ["Midtown-Times Square", "Manhattan", -73.985, 40.757],
      QN1401: ["Far Rockaway-Bayswater", "Queens", -73.75, 40.6],
      QN1402: ["Rockaway Beach-Arverne-Edgemere", "Queens", -73.8, 40.59],
      QN1403: ["Breezy Point-Belle Harbor-Rockaway Park-Broad Channel", "Queens", -73.87, 40.57],
      QN1491: ["Rockaway Community Park", "Queens", -73.78, 40.6],
      QN8381: ["John F. Kennedy International Airport", "Queens", -73.78, 40.64],
      BK0101: ["Brooklyn Heights", "Brooklyn", 0, 0],
      BK0102: ["Crown Heights (North)", "Brooklyn", 0, 0],
      BK0103: ["Washington Heights (South)", "Manhattan", 0, 0],
      BK0104: ["Jackson Heights", "Queens", 0, 0],
      BK0105: ["Prospect Heights", "Brooklyn", 0, 0],
      BK0702: ["Sunset Park (Central)", "Brooklyn", -74.0, 40.645],
      BK0703: ["Sunset Park (East)-Borough Park (West)", "Brooklyn", -73.995, 40.64],
      BK1891: ["Shirley Chisholm State Park", "Brooklyn", -73.87, 40.63],
    },
    zip: {},
  } as unknown as Places;
  const at = (q: string) => parseQuestion(q, places).place;

  describe("a neighborhood name covers every NTA it is split into", () => {
    test("a side in brackets or after the name is still the name", () => {
      expect(at("rats in astoria")).toMatchObject({ id: "QN0101+QN0103+QN0104", name: "Astoria" });
      expect(at("crime in midtown")).toMatchObject({ id: "MN0501+MN0502", name: "Midtown" });
      expect(at("astoria park")?.id).toBe("QN0191");
    });
    test("a word a few NTA names share, homes first, and none for a word many share", () => {
      expect(at("rent in the rockaways")).toMatchObject({ id: "QN1401+QN1402+QN1403", name: "Rockaways" });
      expect(at("rent in heights")).toBeUndefined();
    });
    test("a side in brackets or a park's word is no place of its own (QA-219, QA-220)", () => {
      expect(at("rats near grand central")).toBeUndefined();
      expect(at("is it safe near the empire state building")).toBeUndefined();
      expect(at("rats in sunset park")?.id).toBe("BK0702+BK0703");
    });
    test("common names for places the city names in full", () => {
      expect(at("rats in jfk")?.id).toBe("QN8381");
    });
  });

  describe("a place no name matched is said, not dropped", () => {
    test("the name typed after in or near", () => {
      expect(unknownPlace("rats in narnia", parseQuestion("rats in narnia", places))).toBe("narnia");
      for (const q of ["rats in my area", "rats in 2024", "rats in astoria", "rats"])
        expect(unknownPlace(q, parseQuestion(q, places))).toBeUndefined();
    });
  });
});

describe("place-typed", () => {
  const places = {
    tract: {},
    zip: {},
    bbox: {},
    borough: { "1": ["Manhattan", -73.97, 40.78], "3": ["Brooklyn", -73.95, 40.65] },
    nta: {
      BK0301: ["Bedford-Stuyvesant (West)", 1, -73.95, 40.68],
      BK0302: ["Bedford-Stuyvesant (East)", 1, -73.93, 40.68],
      BK0101: ["Williamsburg", 1, -73.96, 40.71],
      MN0401: ["Hell's Kitchen", 1, -73.99, 40.76],
      MN0701: ["Upper West Side-Lincoln Square", 1, -73.98, 40.78],
      MN0702: ["Upper West Side (Central)", 1, -73.97, 40.79],
      MN0703: ["Upper West Side-Manhattan Valley", 1, -73.96, 40.8],
      MN0301: ["Lower East Side", 1, -73.98, 40.71],
      MN0601: ["Stuyvesant Town-Peter Cooper Village", 1, -73.98, 40.73],
    },
  } as unknown as Places;

  const first = (q: string) => placesTyped(q, places)[0]?.name;

  test("a neighborhood typed in any spelling, nickname or part way is the first row", () => {
    for (const q of [
      "bedford-stuy",
      "Bedford Stuy",
      "bed-stuy",
      "bedstuy",
      "Bed Stuy",
      "Bedford-Stuyvesant",
      "bedford stuyvesant",
    ])
      expect(first(q)).toBe("Bedford-Stuyvesant");
    expect(first("williamsb")).toBe("Williamsburg");
    expect(first("hells kit")).toBe("Hell's Kitchen");
    expect(first("UWS")).toBe("Upper West Side");
    expect(first("les")).toBe("Lower East Side");
    expect(first("stuy town")).toBe("Stuyvesant Town-Peter Cooper Village");
    expect(first("brooklyn")).toBe("Brooklyn");
  });

  test("text that names no place gets no place row", () => {
    for (const q of ["starbucks", "joe's pizza", "be", "350 5th ave", "11216"])
      expect(placesTyped(q, places)).toEqual([]);
  });

  test("each row's Enter text opens that place", () => {
    for (const q of ["bedford-stuy", "uws", "hells kit", "stuy town", "les", "brooklyn"]) {
      const row = placesTyped(q, places)[0]!;
      const p = parseQuestion(row.go, places);
      expect(p.place?.kind).toBe(row.kind === "Borough" ? "borough" : "nta");
      expect(p.understood).toBe(true);
    }
  });

  test("after a compare word, the next place is completed and the words before it kept", () => {
    expect(placesTyped("Williamsburg vs bedford-st", places)[0]).toEqual({
      name: "Williamsburg vs Bedford-Stuyvesant",
      kind: "Compare",
      go: "Williamsburg vs Bedford-Stuyvesant",
    });
    expect(placesTyped("rats in Hell's Kitchen versus lower east", places)[0]?.go).toBe("rats in Hell's Kitchen vs Lower East Side");
    // Nothing typed after it yet, or the same place again: no row that would drop the comparison.
    expect(placesTyped("Williamsburg vs ", places)).toEqual([]);
    expect(placesTyped("Williamsburg vs williamsb", places)).toEqual([]);
    const p = parseQuestion(placesTyped("Williamsburg vs bedford-st", places)[0]!.go, places);
    expect(p.compare?.length).toBeGreaterThan(1);
  });
});

describe("place-use", () => {
  test("non-residential neighborhood codes name their use", () => {
    expect(ntaUse("MN6491")).toBe("a park");
    expect(ntaUse("QN8381")).toBe("an airport");
    expect(ntaUse("QN8071")).toBe("a cemetery");
    expect(ntaUse("BX0151")).toBe("Rikers Island, a jail");
    expect(ntaUse("BK0261")).toMatch(/aren't homes/);
    expect(ntaUse("BK0101")).toBeUndefined();
  });

  test("a tract takes its neighborhood's use; a ZIP code has none", () => {
    const places = {
      tract: {
        "36061014300": ["Census tract 143", "MN6491", "Manhattan", 0, 0],
        "36047026900": ["Census tract 269", "BK0101", "Brooklyn", 0, 0],
      },
    };
    expect(placeUse("tract", "36061014300", places)).toBe("a park");
    expect(placeUse("tract", "36047026900", places)).toBeUndefined();
    expect(placeUse("nta", "QN8381")).toBe("an airport");
    expect(placeUse("zip", "11430", places)).toBeUndefined();
    expect(placeUse("tract", "99999999999", places)).toBeUndefined();
  });
});

describe("placeTrend", () => {
  test("the last full year against one and three years before, with the city's change", () => {
    const t = placeTrend([2021, 2022, 2023, 2024, 2025, 2026], [100, 110, 120, 100, 150, 40], [1000, 1000, 1000, 1000, 1100, 300], 2025)!;
    expect(t.years).toEqual([2021, 2022, 2023, 2024, 2025]);
    expect(t.steps[0]).toMatchObject({ from: 2024, to: 2025, a: 100, b: 150, pct: 50, clear: true });
    expect(t.steps[0]!.city).toBeCloseTo(10);
    expect(t.steps[1]!.from).toBe(2022);
    expect(verdict(t.steps[0]!)).toBe("rose");
    expect(verdict({ pct: 5, clear: false })).toBe("held about level");
  });

  test("no step without the years", () => {
    expect(placeTrend([2025], [5], [10], 2025)).toBeUndefined();
  });
});

describe("placement", () => {
  const q = {
    placement: {
      columns: ["latitude", "longitude"],
      unplaced: { "2024": 0.078, "2025": 0.008 },
      shifts: [{ year: 2025, from: 0.078, to: 0.008 }],
    },
  } as unknown as DatasetQuality;

  test("a change by place across a year whose location coverage moved says so, with both shares", () => {
    const w = placementWords(q, 2024, 2025, "Crashes")!;
    expect(w).toContain("7.8% in 2024 to 0.8% in 2025");
    expect(w).toContain("more records landed on a place");
    expect(w).toContain("citywide total");
    expect(w.startsWith("Crashes: the share")).toBe(true);
  });

  test("a comparison that doesn't cross the shift says nothing", () => {
    expect(placementWords(q, 2022, 2024)).toBeUndefined();
    expect(placementWords(undefined, 2020, 2025)).toBeUndefined();
  });
});

describe("area", () => {
  test("per km² of land, small places left out", () => {
    expect(perKm2([{ id: "a", v: 100 }, { id: "b", v: 5 }, { id: "c", v: 9 }], { a: [2, 0.5, 0.25], b: [0.1, 0, 0] })).toEqual([{ id: "a", v: 50 }]);
  });
});

describe("nta-name", () => {
  test("several neighborhoods are named as people say them (QA-262)", () => {
    expect(groupName(["Astoria (North)-Ditmars-Steinway", "Astoria (Central)", "Astoria (East)-Woodside (North)"])).toBe(
      "Astoria",
    );
    expect(groupName(["Bedford-Stuyvesant (West)", "Bedford-Stuyvesant (East)"])).toBe("Bedford-Stuyvesant");
    expect(groupName(["Harlem (South)", "Harlem (North)"])).toBe("Harlem");
    expect(groupName(["Bushwick (West)", "Williamsburg"])).toBe("Bushwick (West) and Williamsburg");
    expect(sharedName(["East Harlem (South)", "East Village"])).toBeUndefined();
    expect(groupName(["Astoria (Central)"])).toBe("Astoria");
  });

  test("an Old part goes by the place's name (QA-262)", () => {
    expect(
      sharedName([
        "Astoria (North)-Ditmars-Steinway",
        "Old Astoria-Hallets Point",
        "Astoria (Central)",
        "Astoria (East)-Woodside (North)",
      ]),
    ).toBe("Astoria");
  });
});

describe("schools", () => {
  test("a neighborhood's K-8 schools at or above their comparison group, on ELA and math averaged", () => {
    const set: SchoolsSet = {
      schools: {
        a: ["A", "EMS", 2025, 0, 0, { ela: [3.2, 3.0, 300], math: [3.0, 3.1, 300] }],
        b: ["B", "EMS", 2025, 0, 0, { ela: [2.5, 2.9, 200], math: [2.6, 2.8, 200] }],
        c: ["C", "HS", 2025, 0, 0, { grad_4yr: [0.9, 0.8, 400] }],
        d: ["D", "EMS", 2025, 0, 0, { ela: [3.5, 3.0, 100] }],
        e: ["E", "EMS", 2025, 0, 0, { ela: [3.5, 3.0, 100], math: [3.4, 3.0, 100] }],
      },
      nta: { a: "BK0101", b: "BK0101", c: "BK0101", d: "BK0101", e: "QN0101" },
    };
    const m = schoolsByNta(set);
    expect(m.get("BK0101")).toEqual({ schools: 2, above: 1 });
    expect(m.get("QN0101")).toEqual({ schools: 1, above: 1 });
    expect(schoolsByNta({ schools: set.schools }).size).toBe(0);
  });
});

describe("gentrify", () => {
  describe("gentrifying", () => {
    test("only places that started at or below the median start count; parts average as percentiles", () => {
      const xs = [
        { id: "rich", start: 2500, rent: 90, build: 30, price: 90 },
        { id: "a", start: 900, rent: 60, build: 20, price: 50 },
        { id: "b", start: 1000, rent: 10, build: 2, price: 5 },
        { id: "c", start: 1100, rent: 40, build: null, price: 70 },
        { id: "mid", start: 1500, rent: 20, build: 5, price: 10 },
      ];
      const out = gentrifying(xs);
      expect(out.cityStart).toBe(1100);
      expect(out.rows.map((r) => r.id)).toEqual(["a", "c", "b"]);
      expect(out.rows[1]!.pcts[1]).toBeNull();
      expect(out.rows[0]!.pcts).toEqual([75, 67, 50]);
    });
    test("typical tract is the median per neighborhood", () => {
      expect(typicalBy([{ nta: "x", v: 1 }, { nta: "x", v: 3 }, { nta: "x", v: 10 }, { nta: "y", v: 4 }])).toEqual(new Map([["x", 3], ["y", 4]]));
    });
  });
});
