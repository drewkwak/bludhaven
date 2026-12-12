import { describe, expect, test } from "bun:test";
import type { FoodInspection, NameEntry, LotBusiness } from "@bludhaven/schema/businesses";
import { businessTitle, queryKeys, rankBusinesses, venueNames } from "../src/lib/businessSearch";
import { gradeNow, inspectionWords, scoreBand } from "../src/features/business/words";
import { readFileSync } from "node:fs";
import type { Places } from "../src/lib/data";
import { nearPlace, splitPlace } from "../src/lib/businessPlace";
import { BUSINESS_SETS, cityRecord, sourceSets } from "../src/features/business/records";
import { nameMatch } from "../src/lib/businessName";
import { onLot } from "../src/features/business/onLot";

describe("businesses", () => {
  const rows: NameEntry[] = [
    ["1", "GREENBERG'S BAGELS", "123 MAIN ST, Brooklyn", "A"],
    ["2", "GREENBERG BAGELS & DELI CORP", "9 OTHER ST, Queens", "B"],
    ["3", "GREEN BAGEL CAFE", "1 X ST, Manhattan", "A"],
    ["4", "GRAND STREET PIZZA", "2 Y ST, Brooklyn", "C"],
  ];

  describe("business search", () => {
    test("apostrophes, plurals and part words all find the shop", () => {
      for (const q of ["greenberg's bagel", "greenbergs bagels", "Greenberg’s", "greenb bag"])
        expect(rankBusinesses(q, rows)[0]?.id, q).toBe("1");
    });
    test("a whole name can open on Enter; a question can't", () => {
      expect(rankBusinesses("greenberg's bagels", rows)[0]!.whole).toBe(true);
      expect(rankBusinesses("greenberg's bagel health grade", rows)[0]!.whole).toBe(true);
      expect(rankBusinesses("pizza in brooklyn", rows).every((h) => !h.whole)).toBe(true);
      expect(rankBusinesses("best grand street pizza", rows)).toEqual([]);
    });
    test("a measure's words leave the rest of a name over, so the map keeps them (QA-212)", () => {
      const more: NameEntry[] = [["9", "311 PARKING CORP", "1 Z ST, Queens", ""], ...rows];
      const h = rankBusinesses("311 complaints", more)[0]!;
      expect(h.id).toBe("9");
      expect(h.rest).toBeGreaterThan(0);
      expect(rankBusinesses("greenberg's bagel health grade", rows)[0]!.rest).toBe(0);
    });
    test("words typed together or apart from the name's spacing still find it", () => {
      const spaced: NameEntry[] = [
        ["j", "JOE'S PIZZA", "7 CARMINE ST, Manhattan", "A"],
        ["b", "BLUEBOTTLE COFFEE", "1 X ST, Brooklyn", "A"],
        ["d", "DIM SUM GO GO", "5 E BROADWAY, Manhattan", "A"],
        ["c", "CHICK-FIL-A", "1 Y ST, Queens", "A"],
      ];
      expect(rankBusinesses("joespizza", spaced)[0]).toMatchObject({ id: "j", whole: true, rest: 0 });
      expect(rankBusinesses("joespiz", spaced)[0]?.id).toBe("j");
      expect(rankBusinesses("blue bottle", spaced)[0]).toMatchObject({ id: "b", whole: true });
      expect(rankBusinesses("dimsum", spaced)[0]?.id).toBe("d");
      expect(rankBusinesses("chickfila", spaced)[0]).toMatchObject({ id: "c", whole: true, rest: 0 });
      // A word that is a name word already stays one: "pizza" is not split into anything.
      expect(rankBusinesses("pizza", spaced)[0]?.id).toBe("j");
    });
    test("one letter off still finds a long word", () => {
      expect(rankBusinesses("grenbergs bagels", rows)[0]?.id).toBe("1");
      expect(rankBusinesses("grenbergs bagels", rows)[0]?.whole).toBe(false);
    });
    test("the files read are the longest words'", () => {
      expect(queryKeys("the greenberg's bagel")).toEqual(["gr", "ba"]);
      expect(queryKeys("joe's pizza health grade")).toEqual(["pi", "jo"]);
      expect(queryKeys("a")).toEqual([]);
    });
    test("a chain lists its locations and a street picks one", () => {
      const chain: NameEntry[] = [
        ["s1", "STARBUCKS", "1065 BEDFORD AVENUE, Brooklyn", ""],
        ["s2", "STARBUCKS", "1 BROADWAY, Manhattan", ""],
        ["s3", "STARBUCKS", "40-12 QUEENS BLVD, Queens", ""],
        ["j1", "JOE'S PIZZA", "7 CARMINE ST, Manhattan", "A"],
      ];
      const all = rankBusinesses("starbucks", chain);
      expect(all.map((h) => h.id).sort()).toEqual(["s1", "s2", "s3"]);
      expect(all[0]!.branches).toBe(3);
      expect(all[0]!.whole).toBe(false);
      const one = rankBusinesses("starbucks bedford", chain);
      expect(one[0]!.id).toBe("s1");
      expect(one[0]!.whole).toBe(true);
      expect(rankBusinesses("joes pizza", chain)[0]).toMatchObject({ id: "j1", whole: true });
      expect(rankBusinesses("joes pizza carmine", chain)[0]?.id).toBe("j1");
    });
    test("each venue of a slash-joined name is a whole name", () => {
      const elder: NameEntry[] = [
        ["50076950", "ELDER GREENE", "160 FRANKLIN STREET, Brooklyn", "B"],
        ["d1", "ELDER DELI GROCERY CORP.", "1071 ELDER AVE, Bronx", "Grocery-Retail"],
        ["50184085", "INDIENNE / ELDER / APAS BAR", "515 WEST 38 STREET, Manhattan", ""],
      ];
      expect(rankBusinesses("elder", elder)[0]).toMatchObject({ id: "50184085", whole: true, rest: 0 });
      expect(rankBusinesses("indienne", elder)[0]?.id).toBe("50184085");
      expect(rankBusinesses("apas bar", elder)[0]).toMatchObject({ id: "50184085", rest: 0 });
      expect(rankBusinesses("elder greene", elder)[0]?.id).toBe("50076950");
      // The full name still matches across the slashes, and a number with a slash stays one name.
      expect(rankBusinesses("indienne elder", elder)[0]?.id).toBe("50184085");
      expect(venueNames("24/7 DELI")).toEqual([["24", "7", "deli"]]);
    });
    test("a place typed with the name keeps the businesses in or around it", () => {
      const pizza: NameEntry[] = [
        ["j1", "JOE'S PIZZA", "216 BEDFORD AVENUE, Brooklyn", "A", -73.958, 40.717],
        ["j2", "JOE'S PIZZA", "483 5 AVENUE, Brooklyn", "A", -73.987, 40.669],
        ["j3", "JOE'S PIZZA", "1 NOWHERE ST, Queens", "A"],
      ];
      const inWburg = (lon: number, lat: number) => (lat > 40.7 ? (lon > -73.96 ? 0 : 300) : undefined);
      expect(rankBusinesses("joes pizza", pizza, 8, inWburg)).toMatchObject([{ id: "j1", whole: true, branches: 1 }]);
      // Two locations around the place still ask which; the one inside comes first.
      const both = (lon: number) => (lon > -73.96 ? 300 : 0);
      const two = rankBusinesses("joes pizza", pizza, 8, both);
      expect(two.map((h) => h.id)).toEqual(["j2", "j1"]);
      expect(two[0]!.whole).toBe(false);
    });
    test("names in capitals read as on a sign", () => {
      expect(businessTitle("GREENBERG'S BAGELS & DELI")).toBe("Greenberg's Bagels & Deli");
      expect(businessTitle("Joe's Pizza")).toBe("Joe's Pizza");
      expect(businessTitle("ACME HOLDINGS LLC")).toBe("Acme Holdings LLC");
    });
  });

  describe("restaurant words", () => {
    const actions = {
      0: "Violations were cited in the following area(s).",
      1: "Establishment Closed by DOHMH. Violations were cited.",
      2: "Establishment re-opened by DOHMH.",
    };
    const ins: FoodInspection[] = [
      ["2025-05-03", "Cycle Inspection / Reopening Inspection", 10, "A", 2, []],
      ["2025-05-01", "Cycle Inspection / Initial Inspection", 45, null, 1, ["04L"]],
      ["2024-01-01", "Cycle Inspection / Initial Inspection", 20, "B", 0, ["10F"]],
    ];
    test("the grade, the closure and the reopening", () => {
      expect(gradeNow(ins, actions)).toEqual({
        letter: "A",
        graded: "2025-05-03",
        ungraded: null,
        pending: false,
        closed: "2025-05-01",
        reopened: "2025-05-03",
      });
      expect(gradeNow(ins.slice(1), actions)).toMatchObject({ letter: "B", closed: "2025-05-01", reopened: null });
    });
    test("a newer initial inspection that scored 14 or more leaves the posted grade standing", () => {
      const later: FoodInspection[] = [
        ["2026-06-29", "Cycle Inspection / Initial Inspection", 33, null, 0, ["02B"]],
        ["2025-03-04", "Cycle Inspection / Re-inspection", 20, "B", 0, ["10F"]],
      ];
      expect(gradeNow(later, actions)).toMatchObject({
        letter: "B",
        graded: "2025-03-04",
        ungraded: { date: "2026-06-29", score: 33, initial: true },
      });
      const pending: FoodInspection[] = [["2026-06-29", "Cycle Inspection / Re-inspection", 30, "Z", 0, []]];
      expect(gradeNow(pending, actions)).toMatchObject({ letter: null, pending: true, graded: "2026-06-29", ungraded: null });
    });
    test("bands and types", () => {
      expect([scoreBand(13), scoreBand(14), scoreBand(28)]).toEqual(["an A score", "a B score", "a C score"]);
      expect(inspectionWords("Cycle Inspection / Re-inspection")).toBe("Cycle inspection, re-inspection");
    });
  });

  describe("a question around a business name (QA-41)", () => {
    const shops: NameEntry[] = [
      ["j1", "JOE'S PIZZA", "7 CARMINE ST, Manhattan", "A"],
      ["j2", "JOE'S PIZZA", "216 BEDFORD AVE, Brooklyn", "A"],
      ["g1", "GREENBERG'S BAGELS", "123 MAIN ST, Brooklyn", "A"],
    ];
    test("question words and judgments around the name are not part of it", () => {
      const one = rankBusinesses("does greenberg's bagels have rats", shops);
      expect(one[0]!.id).toBe("g1");
      expect(one[0]!.whole).toBe(true);
      expect(rankBusinesses("is greenbergs bagels clean", shops)[0]!.whole).toBe(true);
    });
    test("a chain named in full is named, but needs a street to open", () => {
      const chain = rankBusinesses("is joe's pizza clean", shops);
      expect(chain[0]!.named).toBe(true);
      expect(chain[0]!.whole).toBe(false);
      expect(chain[0]!.branches).toBe(2);
      expect(rankBusinesses("is joe's pizza carmine st clean", shops)[0]).toMatchObject({ id: "j1", whole: true });
      // The home page's restaurant goal sends its example as written, with a comma (QA-102).
      expect(rankBusinesses("is Joe's Pizza, Carmine St clean", shops)[0]).toMatchObject({ id: "j1", whole: true });
    });
    test("a question about something else names no business", () => {
      expect(rankBusinesses("is pizza clean in brooklyn", shops).some((h) => h.named)).toBe(false);
    });
  });

  describe("a question is not a business name (QA-193)", () => {
    const cafes: NameEntry[] = [["n1", "NOI DUE CAFE", "143 W 69TH ST, Manhattan", "A"]];
    test("a longer word that only starts a name word is not that word", () => {
      expect(rankBusinesses("is it noisy", cafes)).toEqual([]);
      expect(rankBusinesses("noi due", cafes)[0]?.id).toBe("n1");
    });
    test("the hit says how much of the name was left out", () => {
      expect(rankBusinesses("noi", cafes)[0]?.rest).toBe(2);
      expect(rankBusinesses("noi due cafe", cafes)[0]?.rest).toBe(0);
    });
  });
});

describe("business-place", () => {
  const places = JSON.parse(
    readFileSync(new URL("../evals/search/pub/geo/places.ef940b4c.json", import.meta.url), "utf8"),
  ) as Places;
  const name = (q: string) => splitPlace(q, places)?.name;

  describe("a business name with its neighborhood", () => {
    test("the place's words come off either end, nicknames and joining words too", () => {
      expect(name("elder hudson yards")).toBe("elder");
      expect(name("hudson yards elder")).toBe("elder");
      expect(name("elder, near hudson yards")).toBe("elder");
      expect(name("joe's pizza in billyburg")).toBe("joe's pizza");
      expect(name("joes pizza bed stuy")).toBe("joes pizza");
      expect(name("williamsburg joe's pizza")).toBe("joe's pizza");
    });
    test("a place alone, or no place, is no business search", () => {
      expect(splitPlace("hudson yards", places)).toBeUndefined();
      expect(splitPlace("in williamsburg", places)).toBeUndefined();
      expect(splitPlace("greenberg's bagels", places)).toBeUndefined();
    });
    test("inside the place, a few blocks past its edge, or not around it", () => {
      const hy = splitPlace("elder hudson yards", places)!.place;
      const near = nearPlace(hy, places);
      // 515 W 38th St is over the city's line into Hell's Kitchen, a few blocks from Hudson Yards.
      const elder = near(-73.9981, 40.75745);
      expect(elder).toBeDefined();
      expect(near(-74.0021, 40.7487)).toBe(0); // W 28th St and 10th Ave
      expect(near(-73.9584, 40.7173)).toBeUndefined(); // Williamsburg
    });
  });
});

describe("business-records", () => {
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
});

describe("business-which", () => {
  const rows: NameEntry[] = [
    ["11", "SUGARFISH", "33 E 20TH ST, Manhattan", "A"],
    ["12", "SUGARFISH", "202 MOTT ST, Manhattan", "A"],
    ["13", "SUGARFISH", "88 N 6TH ST, Brooklyn", "A"],
    ["14", "SUGAR HILL CAFE", "1 X ST, Manhattan", "A"],
  ];
  const files = {
    manifest: async () => ({ files: { names: "names/" } }) as never,
    read: async <T>() => rows as T,
  };

  describe("a chain named in full", () => {
    test("lists every location with the line asking which", async () => {
      const m = await nameMatch("sugarfish", files);
      expect(m && "which" in m).toBe(true);
      if (!m || !("which" in m)) return;
      expect(m.which).toMatch(/3 locations\. Which one\?/);
      expect(m.branches.map((b) => b.id)).toEqual(expect.arrayContaining(["11", "12", "13"]));
      expect(m.branches).toHaveLength(3);
      expect(m.branches[0]!.label).toMatch(/^Sugarfish, /);
    });
    test("a street picks one", async () => {
      expect(await nameMatch("sugarfish mott", files)).toEqual({ id: "12" });
    });
  });

  describe("a question naming a restaurant and its street (QA-349)", () => {
    const signs: NameEntry[] = [
      ["40575863", "FAMOUS JOE'S PIZZA", "7 CARMINE STREET, Manhattan", "A"],
      ["50037645", "JOE'S PIZZA", "216 BEDFORD AVENUE, Brooklyn", "A"],
      ["50087744", "JOE'S PIZZA", "124 FULTON STREET, Manhattan", "A"],
    ];
    const signFiles = { manifest: files.manifest, read: async <T>() => signs as T };
    test("opens the location on that street, though its sign has a word more", async () => {
      expect(await nameMatch("Is Joe's Pizza, Carmine St clean?", signFiles)).toEqual({ id: "40575863" });
    });
    test("a question with no street still asks which", async () => {
      const m = await nameMatch("is joe's pizza clean", signFiles);
      expect(m && "which" in m).toBe(true);
    });
  });
});

describe("onLot", () => {
  const CITED = "Violations were cited in the following area(s).";
  const CLOSED = "Establishment Closed by DOHMH. Violations were cited in the following area(s).";
  const actions = [CITED, CLOSED];

  describe("businesses on a lot", () => {
    test("a graded restaurant: its letter and the serious findings its page lists", () => {
      const rows: LotBusiness[] = [
        [
          "1",
          "OVAL'S BAGELS",
          "Bagels/Pretzels",
          "A",
          [
            ["2025-10-06", "", 9, "A", 0, []],
            ["2025-09-02", "Initial", 31, null, 0, ["04L"]],
          ],
        ],
      ];
      expect(onLot(rows, actions)[0]).toMatchObject({
        food: true,
        grade: "A",
        closed: null,
        serious: 0,
        uninspected: false,
      });
      const mice: LotBusiness = ["2", "X", "", "B", [["2025-10-06", "", 20, "B", 0, ["04L"]]]];
      expect(onLot([mice], actions)[0]).toMatchObject({ grade: "B", serious: 1 });
    });

    test("a closure not yet followed by a reopening is said with its date", () => {
      const rows: LotBusiness[] = [["3", "DUMPLINGS", "Chinese", "X", [["2025-11-03", "Initial", 48, null, 1, ["04L"]]]]];
      expect(onLot(rows, actions)[0]).toMatchObject({ closed: "2025-11-03", grade: null });
    });

    test("not yet inspected, and a DCWP business with no grade", () => {
      const rows: LotBusiness[] = [
        ["4", "NEW PLACE", "Pizza", "", []],
        ["BA-1-2024", "CORNER SMOKE SHOP LLC", "Tobacco Retail Dealer", "", null],
      ];
      expect(onLot(rows, actions)).toEqual([
        {
          id: "4",
          name: "NEW PLACE",
          what: "Pizza",
          food: true,
          grade: null,
          closed: null,
          serious: 0,
          uninspected: true,
        },
        {
          id: "BA-1-2024",
          name: "CORNER SMOKE SHOP LLC",
          what: "Tobacco Retail Dealer",
          food: false,
          grade: null,
          closed: null,
          serious: 0,
          uninspected: false,
        },
      ]);
    });
  });
});
