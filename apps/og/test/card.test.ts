import { describe, expect, test } from "bun:test";
import { buildingCard, placeCard } from "../src/card";
import type {
  BuildingView,
  PlaceView,
} from "../../web/src/features/dossier/types";

const m = (y: number, mo = 1) => (y - 2000) * 12 + mo - 1;

const building = (over: Partial<BuildingView["lot"]> = {}): BuildingView => ({
  bbl: "3018500001",
  lot: {
    a: "475 TOMPKINS AVE",
    z: "11216",
    t: "36047025400",
    u: 8,
    ut: 9,
    y: 1910,
    f: 4,
    c: "C1",
    lu: "2",
    lon: null,
    lat: null,
    e: {
      hpdviol: [m(2012), 3, m(2012, 6), 2, m(2020), 4],
      "hpdviol:C": [m(2012), 1],
    },
    o: "475 TOMPKINS LLC",
    ...over,
  },
  place: {
    tract: "36047025400",
    tractName: "Census tract 254",
    nta: "BK0302",
    ntaName: "Bedford-Stuyvesant (West)",
    borough: "Brooklyn",
  },
  rent: null,
  owner: null,
  around: null,
  meta: {
    set: "x",
    plutoAsOf: null,
    owners: true,
    lots: 1,
    lanes: [
      {
        key: "hpdviol",
        sources: [],
        first: m(2010),
        last: m(2024, 6),
        lots: 1,
      },
    ],
    refreshed: "2026-11-28T00:00:00Z",
  },
});

describe("share cards", () => {
  test("a building card counts HPD violations per year and never names the owner", () => {
    const c = buildingCard(building());
    expect(c.title).toBe("475 Tompkins Avenue");
    expect(c.kicker).toBe("Building · BBL 3-01850-0001");
    expect(c.stats.map((s) => s.value)).toEqual(["8", "9"]);
    expect(c.chart!.values.length).toBe(2024 - 2010 + 1);
    expect(c.chart!.values[2]).toBe(5);
    expect(JSON.stringify(c)).not.toContain("TOMPKINS LLC");
  });

  test("a place card states a rent change only when it is clear of the margin", () => {
    const base: PlaceView = {
      kind: "nta",
      id: "BK0302",
      name: "Bedford-Stuyvesant (West)",
      parents: [{ kind: "borough", id: "", name: "Brooklyn" }],
      children: [],
      events: [],
      lots: null,
      buildingsRefreshed: null,
      rent: {
        level: "nta",
        baseYear: 2024,
        source: "ACS",
        refreshed: null,
        points: [
          { year: 2010, period: "2006–10", v: 1300, m: 40, top: false },
          { year: 2023, period: "2019–23", v: 1780, m: 50, top: false },
        ],
      },
    };
    expect(placeCard(base).stats.map((s) => s.value)).toEqual([
      "$1,780",
      "+37%",
    ]);
    const wide = {
      ...base,
      rent: {
        ...base.rent!,
        points: base.rent!.points.map((p) => ({ ...p, m: 600 })),
      },
    };
    expect(placeCard(wide).stats.map((s) => s.value)).toEqual(["$1,780"]);
  });
});
