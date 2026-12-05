import { describe, expect, test } from "bun:test";
import type { FoodInspection, NameEntry } from "@bludhaven/schema/businesses";
import { businessTitle, queryKeys, rankBusinesses, venueNames } from "../src/lib/businessSearch";
import { gradeNow, inspectionWords, scoreBand } from "../src/features/business/words";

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
