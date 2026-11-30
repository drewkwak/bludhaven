// Round 5 (QA re-test 75): what the live names index did that the round 4 fixtures didn't. "Stat" is
// nearer Start (commoner) than State; "Trinity … Church" starts many churches; "Washington" alone is a place.
import { expect, test } from "bun:test";
import { buildingNamed } from "../src/lib/buildingByName";
import { findLeading, indexNames, looseName, type PlaceName } from "../src/lib/namedPlaces";

const P = (n: string, b: string | undefined, k = "place", x = 0, y = 0): PlaceName => ({
  n,
  k,
  x,
  y,
  ...(b ? { b } : {}),
  s: "test",
});
const filler = (tail: string, n: number, k = "place") =>
  Array.from({ length: n }, (_, i) =>
    P(`Filler${String.fromCharCode(65 + (i % 26))}${i} ${tail}`, `30000${10 + i}0001`, k, -73.9 + i / 100, 40.6),
  );
const index = indexNames([
  P("Empire State Building", "1008350041", "landmark", -73.9857, 40.7484),
  P("Child Health Stat", "5000010001", "place", -74.1, 40.6),
  ...["Start Center", "Start Studio", "Start Gym", "Start Academy", "Start Lab"].map((n, i) =>
    P(n, `40000${10 + i}0001`, "business", -73.8, 40.7),
  ),
  P("State Theater", "1010000001", "place", -73.98, 40.76),
  P("Trinity Church and Graveyard", "1000490001", "landmark", -74.012, 40.708),
  P("Trinity Church Complex", "1000490001", "place", -74.012, 40.708),
  P("Trinity Ame Church", "1019320009", "place", -73.95, 40.81),
  P("Trinity Lutheran Church", "3000010001", "place", -73.92, 40.65),
  P("Washington", undefined, "transportation", -73.94, 40.85),
  P("Washington Square Park", undefined, "park", -73.9976, 40.7309),
  P("Washington Square Hotel", "1005537501", "business", -73.9988, 40.7325),
  P("Queensbridge North Houses", "4004700001", "residential", -73.945, 40.757),
  P("Queensbridge South Houses", "4004690001", "residential", -73.946, 40.754),
  ...filler("Church", 20),
  ...filler("Square", 20, "park"),
  ...filler("Houses", 20, "residential"),
]);
const bbl = (t: string) => buildingNamed(t, index, [])?.bbl;

test("a slipped word tries every word as near, not only the commonest (QA-292)", () => {
  expect(bbl("Empire Stat Building")).toBe("1008350041");
});

test("the names that start with the words come before a looser reading (QA-286)", () => {
  expect(bbl("Trinity Church")).toBe("1000490001");
  expect(bbl("Trinity Church Wall Street")).toBe("1000490001");
  // A lead many far-apart names share is no one place; one complex's two halves still are (QA-228).
  expect(looseName("Trinity Church", index)?.n).not.toBe("Trinity Ame Church");
  expect(bbl("Queensbridge Houses")).toBe("4004700001");
});

test("a park the words start beats a place called by the first word alone (QA-288)", () => {
  expect(findLeading("Washington Square", index)?.place.n).toBe("Washington Square Park");
  expect(findLeading("Washington Square", index)?.extra).toBe("");
});
