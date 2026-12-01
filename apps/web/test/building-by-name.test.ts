// A building typed by its name alone opens its home report (QA-233, Nov 30 name test).
import { expect, test } from "bun:test";
import { buildingNamed } from "../src/lib/buildingByName";
import { indexNames, type PlaceName } from "../src/lib/namedPlaces";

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
