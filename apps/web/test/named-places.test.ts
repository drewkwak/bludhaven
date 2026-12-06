import { describe, expect, test } from "bun:test";
import {
  findLeading,
  findName,
  indexNames,
  looseName,
  namedLotOf,
  namedPlaceOf,
  withoutNames,
  lotOfName,
  nearestTract,
  normName,
  type PlaceName,
} from "../src/lib/namedPlaces";
import { trailingPlace, unknownPlace, parseQuestion } from "../src/lib/parse";
import type { Places } from "../src/lib/data";

const PLACES: PlaceName[] = [
  {
    n: "Stuyvesant Town",
    k: "residential",
    x: -73.977,
    y: 40.732,
    lots: ["1009720001", "1009720010"],
    a: ["Stuy Town", "Stuytown"],
    s: "poi",
  },
  { n: "Empire State Building", k: "landmark", x: -73.9857, y: 40.7484, b: "1008350041", s: "lpc" },
  {
    n: "Grand Central Terminal",
    k: "transportation",
    x: -73.9772,
    y: 40.7527,
    b: "1012800010",
    a: ["Grand Central"],
    s: "poi",
  },
  { n: "Blessed Sacrament Church", k: "place", x: -73.98, y: 40.78, s: "poi" },
  { n: "Blessed Sacrament Church", k: "place", x: -73.87, y: 40.83, s: "poi" },
  { n: "Prospect Park", k: "park", x: -73.969, y: 40.66, bb: [-73.98, 40.65, -73.96, 40.67], s: "parks" },
];

describe("places by the names people call them", () => {
  const index = indexNames(PLACES);
  test("a short name, any case, with or without The", () => {
    expect(findName("stuy town", index)?.n).toBe("Stuyvesant Town");
    expect(findName("the Empire State Building", index)?.n).toBe("Empire State Building");
    expect(findName("Grand Central", index)?.n).toBe("Grand Central Terminal");
    expect(normName("The Met's  Cloisters")).toBe("METS CLOISTERS");
  });
  test("a name no list knows is nothing, never a guess", () => {
    expect(findName("Narnia", index)).toBeUndefined();
    expect(findName("Empire", index)).toBeUndefined();
  });
  test("of two places with one name, the nearer one", () => {
    expect(findName("Blessed Sacrament Church", index, [-73.87, 40.83])?.x).toBe(-73.87);
    expect(findName("Blessed Sacrament Church", index, [-73.98, 40.78])?.x).toBe(-73.98);
  });
  test("a place's lot: its own, else its complex's first; a park has none", () => {
    expect(lotOfName(findName("Empire State Building", index)!)).toBe("1008350041");
    expect(lotOfName(findName("Stuy Town", index)!)).toBe("1009720001");
    expect(lotOfName(findName("Prospect Park", index)!)).toBeUndefined();
  });
});

test("a park's nearest tract is one where people live, not the park's own", () => {
  const places = {
    tract: {
      park: ["Tract 1", "BK9991", "Brooklyn", -73.969, 40.66],
      homes: ["Tract 2", "BK0101", "Brooklyn", -73.975, 40.665],
      far: ["Tract 3", "BK0102", "Brooklyn", -73.9, 40.6],
    },
    nta: {},
    borough: {},
  } as unknown as Places;
  expect(nearestTract([-73.969, 40.66], places)).toBe("homes");
});

describe("the place a question ends on", () => {
  test("after near, around, close to, next to, outside or in", () => {
    expect(trailingPlace("is it safe near Grand Central?")).toEqual({
      name: "Grand Central",
      rest: "is it safe",
      by: "near",
    });
    expect(trailingPlace("rats close to the Empire State Building")).toEqual({
      name: "the Empire State Building",
      rest: "rats",
      by: "close to",
    });
    expect(trailingPlace("noise in Stuy Town")).toEqual({ name: "Stuy Town", rest: "noise", by: "in" });
  });
  test("not words that are no place", () => {
    for (const q of ["rats in the city", "rent in 2024", "noise in my area", "rats in nyc", "noise in the last 30 days", "rats in the past few weeks", "heat complaints in recent months"])
      expect(trailingPlace(q)).toBeUndefined();
    expect(unknownPlace("rats in narnia", parseQuestion("rats in narnia", undefined))).toBe("narnia");
  });
});

describe("a place's name beats a word inside it (QA-228)", () => {
  const idx = indexNames([
    { n: "Queensbridge Houses", k: "residential", x: -73.94, y: 40.756, s: "poi" },
    { n: "Breukelen Houses", k: "residential", x: -73.89, y: 40.65, s: "poi" },
    { n: "Grand Central Terminal", a: ["Grand Central"], k: "transport", x: -73.977, y: 40.753, s: "poi" },
  ]);
  test("blanks the names, longest first, and keeps the rest of the question", () => {
    expect(withoutNames("Queensbridge Houses", idx)).toBe("");
    expect(withoutNames("crime at Breukelen Houses", idx)).toBe("crime at");
    expect(withoutNames("smoke shops near Grand Central", idx)).toBe("smoke shops near");
    expect(withoutNames("auction houses in Queens", idx)).toBe("auction houses in Queens");
  });
});

describe("a name with more of the question after it (QA-229)", () => {
  const idx = indexNames([{ n: "Empire State Building", k: "place", x: -73.9857, y: 40.7484, s: "lpc" }]);
  test("the longest leading name wins and the rest stays the question's", () => {
    expect(findLeading("the Empire State Building at night", idx)).toMatchObject({
      name: "the Empire State Building",
      extra: "at night",
    });
    expect(findLeading("the Empire State Building safe at night", idx)?.extra).toBe("safe at night");
    expect(findLeading("Empire State Building", idx)?.extra).toBe("");
    expect(findLeading("the moon at night", idx)).toBeUndefined();
  });
});

describe("names typed the everyday way (QA-228)", () => {
  const houses = Array.from({ length: 25 }, (_, i) => ({
    n: `Example ${i} Houses`,
    k: "residential",
    x: -73.9,
    y: 40.7,
    s: "poi",
  }));
  const idx = indexNames([
    ...houses,
    { n: "Breukelen", k: "residential", x: -73.89, y: 40.65, s: "poi" },
    { n: "Queensbridge Park", k: "park", x: -73.95, y: 40.757, s: "parks" },
    { n: "Queensbridge North Houses", k: "residential", x: -73.94, y: 40.757, s: "poi" },
  ]);
  test("a development's everyday name finds the index's name for it", () => {
    expect(looseName("Breukelen Houses", idx)?.n).toBe("Breukelen");
    expect(looseName("Queensbridge Houses", idx)?.n).toBe("Queensbridge North Houses");
    expect(looseName("auction houses", idx)).toBeUndefined();
    expect(looseName("Queensbridge Towers", idx)).toBeUndefined();
  });
  test("and is blanked before a business kind is read", () => {
    expect(withoutNames("Breukelen Houses", idx)).toBe("");
    expect(withoutNames("rats at Queensbridge Houses", idx)).toBe("rats at");
    expect(withoutNames("auction houses in Queens", idx)).toBe("auction houses in Queens");
    expect(findLeading("Queensbridge Houses at night", idx)).toMatchObject({
      place: { n: "Queensbridge North Houses" },
      extra: "at night",
    });
  });
});

test("a name that closes a clause keeps the words after it (QA-251)", () => {
  expect(trailingPlace("what's being built near the Empire State Building, will there be construction noise")).toEqual({
    name: "the Empire State Building",
    rest: "what's being built, will there be construction noise",
    by: "near",
  });
  expect(trailingPlace("rats near Grand Central")).toEqual({ name: "Grand Central", rest: "rats", by: "near" });
});

describe("a building named inside a question (QA-266)", () => {
  const index = indexNames(PLACES);
  test("the name after in or at, with the rest of the question after it", () => {
    expect(namedLotOf("is my apartment in stuy town rent stabilized", index)).toEqual({
      bbl: "1009720001",
      name: "stuy town",
    });
    expect(namedLotOf("I just signed a lease at Stuyvesant Town, is my apartment rent stabilized?", index)?.bbl).toBe(
      "1009720001",
    );
    expect(namedLotOf("who owns the empire state building", index)).toBeUndefined();
    expect(namedLotOf("is my apartment at the Empire State Building stabilized", index)?.bbl).toBe("1008350041");
  });
  test("a place with no lot, or no name, is none", () => {
    expect(namedLotOf("is my apartment in prospect park stabilized", index)).toBeUndefined();
    expect(namedLotOf("is my apartment rent stabilized", index)).toBeUndefined();
  });
});

describe("a place named inside a question (QA-275)", () => {
  const index = indexNames(PLACES);
  test("after at, near or by, with words after it", () => {
    expect(
      namedPlaceOf("I'm meeting a friend at Grand Central tonight, is there a public bathroom nearby?", index)?.place.n,
    ).toBe("Grand Central Terminal");
    expect(namedPlaceOf("public restroom near Grand Central", index)?.place.n).toBe("Grand Central Terminal");
    expect(namedPlaceOf("is there a bathroom nearby", index)).toBeUndefined();
  });
});
