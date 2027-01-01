import { expect, test } from "bun:test";
import { assertExpected, driftAccepted, headlineDrift, outOfRange } from "../src/quality/expect";
import { STATUS_EXPECT } from "../src/sets/lotstatus";
import { LOTFACT_EXPECT } from "../src/sets/lotfacts";

const E = { sheds: { range: [3000, 10000] as [number, number], why: "DOB's active permits" } };

test("counts inside their ranges pass; outside or missing are named", () => {
  expect(outOfRange({ sheds: 5700 }, E)).toEqual([]);
  expect(outOfRange({ sheds: 14692 }, E)).toEqual(["sheds: 14,692 is outside 3,000–10,000 (DOB's active permits)"]);
  expect(outOfRange({}, E)[0]).toContain("sheds: missing");
});

test("a bad count stops the build unless accepted", () => {
  expect(() => assertExpected("x", { sheds: 14692 }, E)).toThrow(/nothing uploaded/);
  expect(() => assertExpected("x", { sheds: 14692 }, E, true)).not.toThrow();
});

test("the first lotstatus build's shed count would have been stopped; the fixed one passes", () => {
  const firstBuild = {
    lots: 860652,
    sheds_up: 14692,
    landmarks: 1432,
    historic_district: 33227,
    facade_lots: 14389,
    energy_lots: 29892,
    elevator_lots: 39526,
    tower_lots: 2990,
    vacate_open: 4284,
    aep_active: 843,
    lead_or_galvanized: 120611,
    taxbreak_lots: 40000,
    tree_lots: 300000,
    named_lots: 2000,
    complex_lots: 1500,
  };
  expect(outOfRange(firstBuild, STATUS_EXPECT)).toEqual([
    "sheds_up: 14,692 is outside 3,000–10,000 (DOB lists about 8,000 active shed permits, on about 5,700 lots (Nov 2026))",
  ]);
  expect(outOfRange({ ...firstBuild, sheds_up: 5707 }, STATUS_EXPECT)).toEqual([]);
});

test("a lotfacts build with every stormwater scenario missing is stopped", () => {
  const bad = outOfRange(
    { lots: 857000, stations: 480, stray_entrances: 2, fema_1pct: 60000, storm_any: 0, storm_missing: 4, sandy: 60000, sandy_part: 100 },
    LOTFACT_EXPECT,
  );
  expect(bad.map((s) => s.split(":")[0])).toEqual(["storm_any", "storm_missing"]);
});

test("a set's path follows its content", async () => {
  const { contentHash } = await import("../src/sets/lotfacts");
  const a = contentHash(["2024-07-03"], [["100972", { "1009720001": [null] }]]);
  expect(contentHash(["2024-07-03"], [["100972", { "1009720001": [null] }]])).toBe(a);
  expect(contentHash(["2024-07-03"], [["100972", { "1009720001": [[0, 1, 0, 0]] }]])).not.toBe(a);
});

test("a headline count that halves or doubles since the last build is drift; small counts, shares within 0.15 and yearly resets are not", () => {
  expect(headlineDrift({ lots: 860_000, sheds_up: 5_704, tiny: 20, matchedShare: 0.97, lots_this_year: 90_000 }, { lots: 861_000, sheds_up: 14_692, tiny: 60, matchedShare: 0.9, lots_this_year: 300 })).toEqual(["sheds_up: 5,704 -> 14,692"]);
  expect(headlineDrift({ lots: 860_000, matchedShare: 0.97 }, { lots: 400_000, matchedShare: 0.6 })).toEqual(["lots: 860,000 -> 400,000", "matchedShare: 0.97 -> 0.6"]);
  expect(headlineDrift({ storm_any: 30_747 }, {})).toEqual(["storm_any: was 30,747, now missing"]);
  expect(headlineDrift(undefined, { lots: 1 })).toEqual([]);
});

test("drift is accepted only for the named datasets, or all with *", () => {
  expect(driftAccepted("311x", "lotstatus, 311x")).toBe(true);
  expect(driftAccepted("311x", "lotstatus")).toBe(false);
  expect(driftAccepted("311x", "*")).toBe(true);
  expect(driftAccepted("311x", "")).toBe(false);
});

test("when the years a set covers move on January 1, a count may fall but not vanish", () => {
  const last = { dobviol: 214_183, ecb: 214_956, sales: 153_416 };
  const next = { dobviol: 76_370, ecb: 171_558, sales: 103_941 };
  expect(headlineDrift(last, next)).toEqual(["dobviol: 214,183 -> 76,370"]);
  expect(headlineDrift(last, next, true)).toEqual([]);
  expect(headlineDrift(last, { dobviol: 0, ecb: 171_558 }, true)).toEqual(["dobviol: 214,183 -> 0", "sales: was 153,416, now missing"]);
});
