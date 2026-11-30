// Round 3 of messy searches (50 on a phone, Nov 30): partial and bracketed landmark names, one rare
// word, slips in neighborhood names, floors after an address, and corners typed with words around them.
import { expect, test } from "bun:test";
import { buildingNamed } from "../src/lib/buildingByName";
import { cornerOf, cornerReadings } from "../src/lib/corner";
import type { Places } from "../src/lib/data";
import { listingAddress } from "../src/lib/listing";
import { indexNames, inParens, type PlaceName } from "../src/lib/namedPlaces";
import { placesTyped } from "../src/lib/placeTyped";

const P = (n: string, b: string | undefined, k = "landmark"): PlaceName => ({
  n,
  k,
  x: 0,
  y: 0,
  ...(b ? { b } : {}),
  s: "test",
});
const index = indexNames([
  P("Metropolitan Museum of Art", "1011110001"),
  P("One Vanderbilt Avenue", "1012770027"),
  P("Brooklyn Museum", undefined, "park"),
  P("Brooklyn Museum of Art", "3011830026", "place"),
  P("Brooklyn Bridge Park", undefined, "park"),
  P("Brooklyn Bridge Park Visitor Center", "3002020001", "recreation"),
  P("Washington Square Park", undefined, "park"),
  P("Washington Square Hotel", "1005520001", "business"),
  P("Solomon R Guggenheim Museum", "1015000001", "place"),
  P("Museum of Modern Art (Moma)", "1012690020", "place"),
  P("Upper West Side Fitness Center", "1011500001", "place"),
  P("Co-Op City", "2051350051", "residential"),
  P("Whitney Museum of American Art", "1006460001", "place"),
  P("Whitney Young Manor", "1017010001", "residential"),
]);
const bbl = (t: string, hoods: string[] = []) => buildingNamed(t, index, hoods)?.bbl;

test("the start of one place's name opens it; a start several places share opens nothing", () => {
  expect(bbl("Metropolitan Museum")).toBe("1011110001");
  expect(bbl("Metropoliton Museum")).toBe("1011110001");
  expect(bbl("One Vanderbilt")).toBe("1012770027");
  // The park of the same name doesn't stop the museum.
  expect(bbl("Brooklyn Museum")).toBe("3011830026");
  expect(bbl("Brooklyn Bridge")).toBeUndefined();
  expect(bbl("Washington Square")).toBeUndefined();
  // The start of a neighborhood's name is the neighborhood on its way.
  expect(bbl("Upper West", ["Upper West Side (Central)"])).toBeUndefined();
});

test("one word only one name has opens it; a word several names share doesn't", () => {
  expect(bbl("Guggenheim")).toBe("1015000001");
  expect(bbl("Whitney")).toBeUndefined();
});

test("a short name in brackets is a name of its own (MoMA)", () => {
  expect(inParens("Museum of Modern Art (Moma)")).toEqual(["Museum of Modern Art", "Moma"]);
  expect(inParens("Rockefeller Center (Building 2)")).toEqual([]);
  expect(inParens("PS 1 (A)")).toEqual([]);
  expect(bbl("MoMA")).toBe("1012690020");
  expect(bbl("Museum of Modern Art")).toBe("1012690020");
});

test("a neighborhood's name with a slip is the neighborhood, never a building of that name", () => {
  expect(bbl("Co-op Cty", ["Co-op City"])).toBeUndefined();
  const places = {
    tract: {},
    zip: {},
    bbox: {},
    borough: { "2": ["Bronx", -73.86, 40.84], "3": ["Brooklyn", -73.95, 40.65] },
    nta: { BX1003: ["Co-op City", 1, -73.83, 40.87], MN1002: ["Harlem (North)", 1, -73.94, 40.81] },
  } as unknown as Places;
  expect(placesTyped("co-op cty", places)[0]?.name).toBe("Co-op City");
  expect(placesTyped("harlme", places)[0]?.name).toBe("Harlem");
  expect(placesTyped("brookyln", places)[0]?.name).toBe("Brooklyn");
  expect(placesTyped("bakery", places)).toEqual([]);
});

test("a floor after the address is dropped whole", () => {
  expect(listingAddress("350 Fifth Avenue, Floor 86")).toBe("350 Fifth Avenue");
  expect(listingAddress("350 5th Ave Suite 3300")).toBe("350 5th Ave");
  expect(listingAddress("1 Centre St Fl 9 New York NY 10007")).toBe("1 Centre St, Manhattan");
});

test("a corner typed with words around it, or with East or West and a bare number", () => {
  expect(cornerOf("corner of 14th st and 8th ave")).toEqual(["14th st", "8th ave"]);
  expect(cornerOf("the intersection of Houston & Lafayette")).toEqual(["Houston", "Lafayette"]);
  expect(cornerOf("Atlantic Ave & Flatbush Ave Brooklyn")).toEqual(["Atlantic Ave", "Flatbush Ave"]);
  expect(cornerReadings("Broadway", "W 42nd")).toContain("BROADWAY|WEST 42 STREET");
});
