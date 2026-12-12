import { describe, expect, test } from "bun:test";
import { buildingNamed, buildingIn, COMPLEX_LOT_HOMES, mostHomes } from "../src/lib/buildingByName";
import { indexNames, type PlaceName } from "../src/lib/namedPlaces";
import { type BlockFile, type Lot, monthIndex } from "@bludhaven/schema/building";
import { ratQuestion } from "../src/lib/askLocal";
import { blockRats } from "../src/lib/blockRats";
import { blockWork, metres } from "../src/lib/blockWork";
import { laneAsked, laneOf, laneYears, worstLots } from "../src/lib/lotLane";
import { homeViewAt, lotSection, sectionHere } from "../src/lib/lotSection";
import { mergeLots, recordOf, RECORD_LANES } from "../src/features/dossier/lotRecords";
import { lotListedAt } from "../src/features/dossier/listedLot";
import { askedOnBlock } from "../src/lib/askedName";

describe("building-by-name", () => {
  const p = (n: string, k: string, b: string | null, extra: Partial<PlaceName> = {}): PlaceName => ({
    n,
    k,
    x: 0,
    y: 0,
    s: "poi",
    ...(b ? { b } : {}),
    ...extra,
  });
  const index = indexNames([
    p("Empire State Building", "landmark", "1008350041"),
    p("Stuyvesant Town", "residential", null, { lots: ["1009720001"], a: ["Stuy Town"] }),
    p("Barclays Center", "business", "3011180001"),
    p("Co-Op City", "residential", null, { lots: ["2051350100"] }),
    p("Brooklyn Museum", "park", null),
    p("Prospect Park", "park", "3011170001"),
    p("Parkchester Library", "place", "2039460001"),
    p("Parkchester School", "school", "2039460007"),
    p("Starbucks Coffee Cross Bay Blvd", "business", "4141520104"),
    p("Dakota Apartments", "landmark", "1011250025"),
    p("Bushwick Houses", "residential", null, { lots: ["3031290001"] }),
    p("Mott Haven Houses", "residential", null, { lots: ["2023040001"] }),
    // A complex name read from energy filings that is also a neighborhood's name.
    { ...p("Mott Haven", "residential", null, { lots: ["2023040001"] }), s: "ll84" },
    p("Hotel Chelsea", "landmark", "1007720064"),
  ]);
  const ntas = ["Co-op City", "Parkchester", "Stuyvesant Town-Peter Cooper Village", "Bushwick (West)", "Bushwick (East)", "Mott Haven-Port Morris", "Chelsea-Hudson Yards"];

  test("a building's name opens its lot", () => {
    expect(buildingNamed("Empire State Building", index, ntas)).toEqual({
      bbl: "1008350041",
      name: "Empire State Building",
    });
    expect(buildingNamed("the empire state building?", index, ntas)?.bbl).toBe("1008350041");
    expect(buildingNamed("empire state bldg", index, ntas)?.bbl).toBe("1008350041");
    expect(buildingNamed("Stuy Town", index, ntas)?.bbl).toBe("1009720001");
    expect(buildingNamed("Barclays", index, ntas)?.bbl).toBe("3011180001");
  });

  test("a question, a neighborhood's own name, a park or an unclear word is not a building", () => {
    expect(buildingNamed("Empire State Building at night", index, ntas)).toBeUndefined();
    expect(buildingNamed("Co-op City", index, ntas)).toBeUndefined();
    expect(buildingNamed("Prospect Park", index, ntas)).toBeUndefined();
    expect(buildingNamed("Brooklyn Museum", index, ntas)).toBeUndefined();
    expect(buildingNamed("Parkchester", index, ntas)).toBeUndefined();
    expect(buildingNamed("rats", index, ntas)).toBeUndefined();
    expect(buildingNamed("Starbucks", index, ntas)).toBeUndefined();
    expect(buildingNamed("Dakota", index, ntas)?.bbl).toBe("1011250025");
  });

  test("a neighborhood the city splits in parts is its plain name, not a development named after it", () => {
    expect(buildingNamed("Bushwick", index, ntas)).toBeUndefined();
    expect(buildingNamed("bushwick", index, ntas)).toBeUndefined();
    expect(buildingNamed("Bushwick Houses", index, ntas)?.bbl).toBe("3031290001");
  });

  test("each neighborhood an NTA name joins with a hyphen is that neighborhood, not a building", () => {
    expect(buildingNamed("Mott Haven", index, ntas)).toBeUndefined();
    expect(buildingNamed("Chelsea", index, ntas)).toBeUndefined();
    expect(buildingNamed("Mott Haven Houses", index, ntas)?.bbl).toBe("2023040001");
    // A housing complex called exactly that stays the homes.
    expect(buildingNamed("Stuyvesant Town", index, ntas)?.bbl).toBe("1009720001");
  });
});

describe("building-in-question", () => {
  const p = (n: string, k: string, b: string | null, extra: Partial<PlaceName> = {}): PlaceName => ({
    n,
    k,
    x: 0,
    y: 0,
    s: "poi",
    ...(b ? { b } : {}),
    ...extra,
  });
  const index = indexNames([
    p("Empire State Building", "landmark", "1008350041"),
    p("Chrysler Building", "landmark", "1012970023"),
    p("Stuyvesant Town", "residential", null, { lots: ["1009720001"], a: ["Stuy Town"] }),
    p("Barclays Center", "place", "3011180001"),
    p("Up the Ladder", "place", "4090510037"),
    p("Bushwick Houses", "residential", null, { lots: ["3031290001"] }),
  ]);
  const ntas = ["Harlem (North)", "Bushwick (West)", "Stuyvesant Town-Peter Cooper Village"];

  test("a name inside a question is that building, with the question's other words", () => {
    expect(buildingIn("what did the Empire State Building look like in 1924", index, ntas)).toMatchObject({
      bbl: "1008350041",
      rest: "what did look like in 1924",
    });
    expect(buildingIn("when was the chrysler building built?", index, ntas)?.bbl).toBe("1012970023");
    expect(buildingIn("is Stuy Town rent stabilized", index, ntas)?.name).toBe("Stuyvesant Town");
    expect(buildingIn("Barclays Center violations", index, ntas)?.bbl).toBe("3011180001");
    // One word stands for a name only as typed with a capital.
    expect(buildingIn("what did Barclays look like", index, ntas)?.bbl).toBe("3011180001");
  });

  test("never the area around a name, a neighborhood, or a question's own words", () => {
    expect(buildingIn("rent near Barclays Center", index, ntas)).toBeUndefined();
    expect(buildingIn("is it safe around the Empire State Building", index, ntas)).toBeUndefined();
    expect(buildingIn("rats in Bushwick", index, ntas)).toBeUndefined();
    // "Up the" starts a name, but a question's words are never read as the start of one.
    expect(buildingIn("going up the crime in harlem", index, ntas)).toBeUndefined();
  });
});

describe("complex-names", () => {
  const P = (n: string, b: string, k = "residential", lots?: string[]): PlaceName => ({
    n,
    k,
    x: 0,
    y: 0,
    b,
    lots,
    s: "test",
  });
  // As the city's files have them: Lefrak City under its office tower's address, Starrett City under its
  // management office, and a complex from the benchmarking filings with all its lots.
  const index = indexNames([
    P("1 Lefrak City Plaza", "4019180001"),
    P("Starrett City Management", "3044520135"),
    P("Spring Creek Towers", "3044520001", "residential", ["3044350001", "3044520001", "3044520085"]),
    P("Empire State Building", "1008350041", "landmark"),
    P("1010 E 178 St Houses", "2031400001"),
    P("Kips Bay Towers", "1009360001", "business"),
    P("Kips Bay Towers", "1009367501"),
    // "Plaza" ends many names, as it does in the city's files.
    ...Array.from({ length: 20 }, (_, i) =>
      P(`Name${String.fromCharCode(65 + i)} Plaza`, `10000${10 + i}0001`, "business"),
    ),
  ]);

  test("a housing name with its house number in front, typed without it, finds its place (Lefrak City)", () => {
    expect(buildingNamed("Lefrak City", index, [])).toMatchObject({ bbl: "4019180001", housing: true });
    expect(buildingNamed("lefrak cty", index, [])?.bbl).toBe("4019180001");
    expect(buildingNamed("Spring Creek Towers", index, [])?.lots).toHaveLength(3);
    expect(buildingNamed("E 178 St", index, [])).toBeUndefined();
    // Filed as a business lot and as homes: the homes.
    expect(buildingNamed("Kips Bay Towers", index, [])?.bbl).toBe("1009367501");
    expect(buildingNamed("Empire State Building", index, [])).toEqual({
      bbl: "1008350041",
      name: "Empire State Building",
    });
  });

  const lot = (u: number | null): Lot => ({
    a: null,
    z: null,
    t: null,
    u,
    ut: null,
    y: null,
    f: null,
    c: null,
    lu: null,
    lon: null,
    lat: null,
    e: {},
  });
  const block = (lots: Record<string, number | null>): BlockFile => ({
    v: 1,
    lots: Object.fromEntries(Object.entries(lots).map(([b, u]) => [b, lot(u)])),
  });

  test("a complex opens its lot with the most homes", () => {
    const blocks = new Map([
      ["304452", block({ "3044520001": 1168, "3044520085": 2926, "3044520135": 0 })],
      ["304435", block({ "3044350001": 1092 })],
    ]);
    expect(mostHomes(["3044350001", "3044520001", "3044520085"], blocks, "3044520001")).toBe("3044520085");
  });

  test("a housing name filed on a lot with no homes opens the block's largest complex lot, never a small building", () => {
    const lefrak = new Map([["401918", block({ "4019180001": 0, "4019180070": 237, "4019180108": 243 })]]);
    expect(mostHomes([], lefrak, "4019180001")).toBe("4019180108");
    const office = new Map([["100043", block({ "1000430002": 0, "1000430010": COMPLEX_LOT_HOMES - 1 })]]);
    expect(mostHomes([], office, "1000430002")).toBeUndefined();
    expect(mostHomes([], new Map(), "1000430002")).toBeUndefined();
  });

  test("a complex filed as a business opens its homes, when its own lot has none (Kips Bay Towers)", () => {
    const kips = new Map([["100936", block({ "1009360001": 0, "1009367501": 1117 })]]);
    expect(mostHomes(["1009360001", "1009367501"], kips, "1009360001", false)).toBe("1009367501");
    // A campus whose own lot has homes, or whose lots hold only a few, stays as it is.
    const campus = new Map([["101960", block({ "1019600001": 0, "1019600050": COMPLEX_LOT_HOMES - 1 })]]);
    expect(mostHomes(["1019600001", "1019600050"], campus, "1019600001", false)).toBeUndefined();
  });
});

describe("blockRats", () => {
  const lot = (a: string, lat: number, e: Lot["e"]): Lot => ({ a, u: 10, t: "1", lon: -73.94, lat, e } as Lot);
  const RATS = "rodent:FAILED FOR RAT ACTIVITY";

  describe("blockRats", () => {
    const lots = {
      me: lot("1 A ST", 40.7, { rodent: [300, 2], "rodent:PASSED": [300, 2] }),
      near: lot("3 A ST", 40.7002, { rodent: [310, 1], "rodent:PASSED": [310, 1] }),
      rats: lot("9 A ST", 40.7008, { rodent: [305, 2, 320, 1], [RATS]: [305, 1, 320, 1] }),
      old: lot("11 A ST", 40.7009, { rodent: [100, 3], [RATS]: [100, 3] }),
      none: lot("13 A ST", 40.701, { permits: [310, 1] }),
    };
    const r = blockRats(lots, "me", 290, 330);
    test("the building's own inspections", () => {
      expect(r.here).toMatchObject({ inspections: 2, rats: 0, lastRats: -1, last: 300 });
    });
    test("other lots with rats first, then nearest; only the window counts", () => {
      expect(r.rows.map((x) => x.bbl)).toEqual(["rats", "near"]);
      expect(r.rows[0]).toMatchObject({ inspections: 3, rats: 2, lastRats: 320 });
      expect(Math.round(r.rows[1]!.m!)).toBe(22);
    });
    test("counts lots inspected and lots with rats, the building included", () => {
      expect(r).toMatchObject({ lots: 5, inspected: 3, withRats: 1 });
    });
  });

  test("ratQuestion: rats, mice and rodents, not restaurant pests", () => {
    expect(ratQuestion("Are there rats on this street?")).toBe(true);
    expect(ratQuestion("mice in this building")).toBe(true);
    expect(ratQuestion("restaurants with rats near me")).toBe(false);
  });
});

describe("blockWork", () => {
  const lot = (a: string, lat: number, e: Lot["e"]): Lot => ({ a, z: null, t: null, u: 4, ut: 4, y: null, f: null, c: null, lu: null, lon: -73.94, lat, e });

  test("a block's lots with filings or permits in the window, the building's own apart, nearest first", () => {
    const lots = {
      "3000010001": lot("1 A ST", 40.68, { permits: [300, 1] }),
      "3000010002": lot("3 A ST", 40.6801, { filings: [298, 2, 310, 1], permits: [305, 1] }),
      "3000010003": lot("9 A ST", 40.6806, { permits: [250, 4] }),
      "3000010004": lot("5 A ST", 40.6803, { filings: [301, 1] }),
    };
    const w = blockWork(lots, "3000010001", 290, 313);
    expect(w.here?.permits).toBe(1);
    expect(w.rows.map((r) => r.bbl)).toEqual(["3000010002", "3000010004"]);
    expect(w.rows[0]).toMatchObject({ filings: 3, permits: 1, last: 310 });
    expect(Math.round(w.rows[0]!.m!)).toBe(11);
  });

  test("metres needs both points", () => {
    expect(metres({ lon: null, lat: 1 }, { lon: 1, lat: 1 })).toBeNull();
  });
});

describe("lotLane", () => {
  describe("laneOf", () => {
    test("names the lane from its label", () => {
      expect(laneOf("How many evictions has this building had?")).toBe("evict");
      expect(laneOf("how many HPD violations does this building have")).toBe("hpdviol");
      expect(laneOf("any housing court cases at this building")).toBe("litig");
      expect(laneOf("has this building had bedbugs")).toBe("bedbug");
      expect(laneOf("is this a good building to rent in")).toBeUndefined();
    });
    test("laneAsked", () => {
      expect(laneAsked("How many evictions has this building had?")).toBe(true);
      expect(laneAsked("evictions near Astoria")).toBe(false);
    });
  });

  test("laneYears: by year at the building and summed for the block's homes", () => {
    const m = (y: number, mo: number) => monthIndex(y, mo);
    const lots: Record<string, Lot> = {
      me: { a: "1 A ST", u: 10, e: { evict: [m(2019, 3), 1, m(2019, 9), 2, m(2024, 1), 1] } } as unknown as Lot,
      b: { a: "3 A ST", u: 20, e: { evict: [m(2019, 1), 1] } } as unknown as Lot,
      store: { a: "5 A ST", u: 0, e: { evict: [m(2019, 1), 5] } } as unknown as Lot,
    };
    const r = laneYears(lots, "me", "evict", 2017, 2024)!;
    expect(r.years[0]).toBe(2017);
    expect(r.here).toEqual([0, 0, 3, 0, 0, 0, 0, 1]);
    expect(r.block).toEqual([0, 0, 1, 0, 0, 0, 0, 0]);
    expect(r).toMatchObject({ total: 4, units: 10, blockUnits: 20, blockLots: 1, last: m(2024, 1) });
  });

  test("a landlord's worst buildings: records in the window per 100 homes, small lots left out", () => {
    const lot = (u: number, e: number[]) => ({ a: `${u} MAIN STREET`, z: null, t: null, u, ut: u, y: null, f: null, c: null, e: { hpdviol: e } }) as unknown as Lot;
    const rows = worstLots({ a: lot(10, [100, 5, 200, 50]), b: lot(4, [150, 4]), c: lot(2, [150, 9]), d: lot(20, [10, 3]) }, "hpdviol", 100, 160);
    expect(rows.map((r) => [r.bbl, r.n, r.per100])).toEqual([["b", 4, 100], ["a", 5, 50]]);
  });
});

describe("lotSection", () => {
  test("a building's own page answers what one of its sections shows in full", () => {
    expect(sectionHere("internet?")).toBe("utilities");
    expect(sectionHere("what internet can I get")).toBe("utilities");
    expect(sectionHere("is there fiber in the building")).toBe("utilities");
    expect(sectionHere("who owns it")).toBe("network");
    expect(sectionHere("when was this building sold")).toBe("sales");
    expect(sectionHere("is it rent stabilized")).toBe("stabilized");
  });

  test("another place, the city, a count or a verdict goes to the workspace", () => {
    expect(sectionHere("landlords in bushwick")).toBeUndefined();
    expect(sectionHere("internet in 10001")).toBeUndefined();
    expect(sectionHere("who owns 350 5th ave")).toBeUndefined();
    expect(sectionHere("worst landlords in the city")).toBeUndefined();
    expect(sectionHere("how many bedbugs")).toBeUndefined();
    expect(sectionHere("rent in astoria")).toBeUndefined();
    expect(sectionHere("is it noisy")).toBeUndefined();
  });

  test("the workspace opens the same sections", () => {
    expect(lotSection("internet?")).toBe("utilities");
    expect(lotSection("bedbugs")).toBe("strip");
    expect(lotSection("what's it like")).toBe("home-report");
  });

  test("what is around a building opens the home view, led by the part asked about", () => {
    expect(homeViewAt("does 350 5th Ave flood")).toBe("flood");
    expect(homeViewAt("what schools are near 350 5th Ave")).toBe("schools");
    expect(homeViewAt("noise complaints at 350 5th Ave")).toBe("noise");
    expect(homeViewAt("crime near 350 5th Ave")).toBe("safety");
    expect(homeViewAt("subway near 350 5th Ave")).toBe("");
    // The building's own records stay on its page.
    expect(homeViewAt("violations at 350 5th Ave")).toBeNull();
    expect(homeViewAt("who owns 350 5th Ave")).toBeNull();
    expect(lotSection("violations at 350 5th Ave")).toBe("strip");
  });
});

describe("lotRecords", () => {
  test("a published row reads as a named record", () => {
    expect(recordOf(["2026-04-14", "171234", "C", "Provide heat", "Open", "1", null])).toEqual({
      date: "2026-04-14",
      id: "171234",
      type: "C",
      detail: "Provide heat",
      status: "Open",
      apt: "1",
      amount: null,
    });
    expect(RECORD_LANES.has("hpdcomp") && !RECORD_LANES.has("311")).toBe(true);
  });

  test("v2 layers merge: newest first across past and now, cut to per_lane, totals added", () => {
    const past = {
      records: {
        hpdviol: [
          ["2025-03-01", "2", "B", null, null, null, null],
          ["2024-01-01", "1", "A", null, null, null, null],
        ] as never,
      },
      total: { hpdviol: 10 },
    };
    const now = {
      records: {
        hpdviol: [["2026-05-05", "9", "C", null, null, null, null]] as never,
        sales: [["2026-02-01", null, null, null, null, null, 1e6]] as never,
      },
      total: { hpdviol: 1, sales: 1 },
    };
    const m = mergeLots([past, now], 2);
    expect(m.records.hpdviol!.map((r) => r[1])).toEqual(["9", "2"]);
    expect(m.total).toEqual({ hpdviol: 11, sales: 1 });
  });
});

describe("listedLot", () => {
  const lot = (a: string | null, u: number | null, mapped = true) =>
    ({ a, u, ...(mapped ? { lon: -74, lat: 40.7 } : {}) }) as unknown as Lot;
  // Two public blocks the accuracy audit tripped on: Wagner Houses' block and Penn South's.
  const wagner = {
    v: 1,
    lots: {
      "1018080001": lot("2342 1 AVENUE", 1815),
      "1018087501": lot("409 EAST 120 STREET", 197),
    },
  } as unknown as BlockFile;
  const pennSouth = {
    v: 1,
    lots: {
      "1007510001": lot("345 8TH AVENUE", 1134),
      "1007510020": lot("341 8TH AVENUE", 188, false),
      "1007517502": lot("335 8TH AVENUE", 188),
    },
  } as unknown as BlockFile;

  describe("the lot the city lists an address under", () => {
    test("a neighbour's lot found by the geocoder gives way to the lot listed at the address", () => {
      expect(lotListedAt(wagner, "1018087501", "2342 1st Ave")).toBe("1018080001");
    });
    test("never to a lot PLUTO doesn't place on the map: Penn South's base lot has no point (QA-204)", () => {
      expect(lotListedAt(pennSouth, "1007517502", "341 8 Avenue, Manhattan")).toBeUndefined();
    });
    test("stays put when this lot is listed at the address, nothing else is, or nothing was asked", () => {
      expect(lotListedAt(wagner, "1018080001", "2342 1st Ave")).toBeUndefined();
      expect(lotListedAt(pennSouth, "1007510001", "350 8th Ave")).toBeUndefined();
      expect(lotListedAt(pennSouth, "1007510001", undefined)).toBeUndefined();
      expect(lotListedAt(pennSouth, "1007510001", "who owns this")).toBeUndefined();
    });
    test("of a condo's billing and base lots under one address, the base lot", () => {
      const b = {
        v: 1,
        lots: {
          "1000017501": lot("1 MAIN STREET", 40),
          "1000010001": lot("1 MAIN STREET", 40),
          "1000010005": lot("3 MAIN STREET", 2),
        },
      } as unknown as BlockFile;
      expect(lotListedAt(b, "1000010005", "1 Main St")).toBe("1000010001");
    });
  });
});

describe("asked-on-block", () => {
  describe("askedOnBlock", () => {
    const block = ["94 HAVEMEYER STREET", "29 HOPE STREET", "27 HOPE STREET", "90 HAVEMEYER STREET"];
    test("a corner lot's side-street address counts when its street and number are on the block", () => {
      expect(askedOnBlock("35 Hope St", block)).toBe(true);
    });
    test("a street that doesn't touch the block, or a number far off it, doesn't", () => {
      expect(askedOnBlock("35 Grand St", block)).toBe(false);
      expect(askedOnBlock("300 Hope St", block)).toBe(false);
      expect(askedOnBlock("Hope St", block)).toBe(false);
    });
    test("Queens hyphenated numbers stay within their hyphen block", () => {
      expect(askedOnBlock("34-20 31st Ave", ["34-12 31ST AVENUE"])).toBe(true);
      expect(askedOnBlock("35-12 31st Ave", ["34-12 31ST AVENUE"])).toBe(false);
    });
  });
});
