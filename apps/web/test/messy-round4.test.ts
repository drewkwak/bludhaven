// Round 4 of messy searches (QA re-test 74, Nov 30): "St." for Saint, two entries for one lot, a name
// with its street after it, the start of a name that is one spot, and corners on a street split East and West.
import { expect, test } from "bun:test";
import { buildingNamed } from "../src/lib/buildingByName";
import { cornerReadings } from "../src/lib/corner";
import { findLeading, indexNames, leadingPlace, type PlaceName } from "../src/lib/namedPlaces";

const P = (n: string, b: string | undefined, k = "landmark", x = 0, y = 0): PlaceName => ({
  n,
  k,
  x,
  y,
  ...(b ? { b } : {}),
  s: "test",
});
const index = indexNames([
  P("Saint Patrick'S Cathedral", "1012860001", "place", -73.976, 40.7585),
  P("Trinity Church and Graveyard", "1000490001", "landmark", -74.012, 40.708),
  P("Trinity Church Complex", "1000490001", "place", -74.012, 40.708),
  P("Washington Square Park", undefined, "park", -73.9976, 40.7309),
  P("Washington Square Park Playground", undefined, "recreation", -73.9967, 40.7308),
  P("Washington Square Hotel", "1005537501", "business", -73.9988, 40.7325),
  P("Times Square Church", "1010230001", "place", -73.985, 40.762),
  P("Times Square Hotel", "1010150001", "business", -73.99, 40.757),
  P("Times Square Museum", "1010000001", "place", -73.97, 40.75),
  P("Apollo Theater", "1019310010", "landmark", -73.95, 40.81),
]);
const bbl = (t: string) => buildingNamed(t, index, [])?.bbl;

test("St. before a name is Saint, and an apostrophe is no space (St. Patrick's Cathedral)", () => {
  expect(bbl("St. Patrick's Cathedral")).toBe("1012860001");
  expect(bbl("St Patricks Cathedral")).toBe("1012860001");
  expect(bbl("Saint Patrick's Cathedral")).toBe("1012860001");
});

test("two entries for one lot are one place (Trinity Church)", () => {
  expect(bbl("Trinity Church")).toBe("1000490001");
});

test("a name with the street it's on after it is that name", () => {
  expect(bbl("Trinity Church Wall Street")).toBe("1000490001");
  expect(bbl("Apollo Theater on 125th St")).toBe("1019310010");
  expect(bbl("Apollo Theater Broadway")).toBe("1019310010");
  // Words that are no street keep it from being a name.
  expect(bbl("Apollo Theater tickets")).toBeUndefined();
});

test("the start of names that are all one spot is that spot; names far apart are nothing", () => {
  expect(leadingPlace("Washington Square", index)?.n).toBe("Washington Square Park");
  expect(findLeading("Washington Square", index)?.place.n).toBe("Washington Square Park");
  expect(leadingPlace("Times Square", index)).toBeUndefined();
  expect(bbl("Washington Square")).toBeUndefined();
});

test("a bare street name reads as East or West too (Houston & Lafayette), the literal readings first", () => {
  const keys = cornerReadings("Houston", "Lafayette");
  expect(keys.slice(0, 24)).toContain("EAST HOUSTON STREET|LAFAYETTE STREET");
  expect(keys.indexOf("HOUSTON|LAFAYETTE")).toBeLessThan(keys.indexOf("EAST HOUSTON STREET|LAFAYETTE STREET"));
});
