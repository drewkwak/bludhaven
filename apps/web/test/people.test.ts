import { describe, expect, test } from "bun:test";
import { ACS_FIELD_NAMES } from "@bludhaven/schema";
import { mixLine, raceRankAnswer, ranksByRace, sharesOf } from "../src/lib/people";

const fields = [...ACS_FIELD_NAMES];
// population … median income (8 fields), then hispanic, white, black, asian, aian, nhpi, other, two or more.
const row = (race: number[]) => [...Array(16).fill(null), ...race.flatMap((e) => [e, 10])];

test("each group's share of the place and of the city, the small groups as one row", () => {
  const city = row([300, 300, 200, 150, 5, 5, 10, 30]);
  const got = sharesOf({ fields, city: { nyc: city } }, row([500, 100, 300, 50, 0, 0, 10, 40]))!;
  expect(got.total).toBe(1000);
  expect(got.rows.map((r) => [r.label, Math.round(r.pct)])).toEqual([
    ["Hispanic or Latino", 50],
    ["White", 10],
    ["Black", 30],
    ["Asian", 5],
    ["Two or more, or another race", 5],
  ]);
  expect(Math.round(got.rows[0]!.city!)).toBe(30);
});

test("a set without the race fields, or a place with no one, shows nothing", () => {
  const old = fields.slice(0, 8);
  expect(sharesOf({ fields: old, city: { nyc: [] } }, [1000, 10])).toBeUndefined();
  expect(
    sharesOf({ fields, city: { nyc: row([1, 1, 1, 1, 1, 1, 1, 1]) } }, row([0, 0, 0, 0, 0, 0, 0, 0])),
  ).toBeUndefined();
});

test("a place's mix in one line, largest groups first, each with its margin", () => {
  const city = row([300, 300, 200, 150, 5, 5, 10, 30]);
  const line = mixLine({ fields, city: { nyc: city } }, row([500, 100, 300, 50, 0, 0, 10, 40]))!;
  expect(line).toMatch(/^50% Hispanic or Latino \(±\d+\), 30% Black \(±\d+\), 10% White \(±\d+\)$/);
  expect(mixLine({ fields: fields.slice(0, 8), city: { nyc: [] } }, [1000, 10])).toBeUndefined();
});

test("census questions open the census block; rent and records questions don't", async () => {
  const { CENSUS_RE } = await import("../src/lib/people");
  for (const q of ["median income in Washington Heights", "how many people live in Long Island City", "population of Astoria", "who lives in Bushwick", "who actually lives in Sunset Park", "who really lives in Harlem", "share of renters in Harlem"])
    expect(CENSUS_RE.test(q)).toBe(true);
  for (const q of ["rent in Astoria", "rats in Bushwick", "low income housing lottery", "is Harlem safe", "who owns 350 5th Ave"]) expect(CENSUS_RE.test(q)).toBe(false);
});

describe("ranking places by race", () => {
  test("a ranking of places by who lives there is caught", () => {
    for (const q of ["which neighborhood has the least amount of black people?", "whitest neighborhood in brooklyn", "neighborhoods with the most hispanic residents",
      "most diverse neighborhood", "where do most asian people live", "which are the black neighborhoods in queens", "rank neighborhoods by race", "highest hispanic population in the bronx", "which neighborhood has the least percentage of black people?", "lowest % of black residents"])
      expect(ranksByRace(q)).toBe(true);
  });
  test("a measure by race, a place's mix, and look-alike words are not", () => {
    for (const q of ["noise complaints by race", "rank neighborhoods by noise complaints by race", "most white noise complaints", "black mold in my building",
      "who lives in Astoria", "Astoria by race", "which neighborhoods have the most black-owned businesses", "most asian restaurants", "white plains road rent"])
      expect(ranksByRace(q)).toBe(false);
  });
  test("the answer ranks nothing and offers a named place's mix", () => {
    const a = raceRankAnswer("Astoria");
    expect(a.search).toEqual({});
    expect(a.message).toContain("don't rank");
    expect(a.followups).toEqual(["who lives in Astoria"]);
  });
});
