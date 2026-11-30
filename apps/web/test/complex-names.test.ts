import { expect, test } from "bun:test";
import type { BlockFile, Lot } from "@bludhaven/schema/building";
import { buildingNamed, COMPLEX_LOT_HOMES, mostHomes } from "../src/lib/buildingByName";
import { indexNames, type PlaceName } from "../src/lib/namedPlaces";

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
