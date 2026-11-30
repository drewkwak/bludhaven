import { describe, expect, test } from "bun:test";
import { byCountAsked, catOf, grainFor, hotspotAsked, topCategory } from "../src/lib/categoryRank";

const cats = [
  { key: "noise", label: "Noise", total: 5 },
  { key: "illegal-parking", label: "Illegal Parking", total: 4 },
  { key: "heat-hot-water", label: "Heat/hot water", total: 3 },
  { key: "blocked-driveway", label: "Blocked Driveway", total: 2 },
  { key: "street-condition", label: "Street Condition", total: 1 },
  { key: "request-large-bulky-item-collection", label: "Request large bulky item collection", total: 1 },
];

describe("catOf", () => {
  test("names the category from its words", () => {
    expect(catOf("Illegal parking hotspots", cats)).toBe("illegal-parking");
    expect(catOf("where are the most 311 complaints about noise?", cats)).toBe("noise");
    expect(catOf("most heat complaints", cats)).toBe("heat-hot-water");
    expect(catOf("no hot water", cats)).toBe("heat-hot-water");
    expect(catOf("blocked driveways", cats)).toBe("blocked-driveway");
  });
  test("common words name nothing", () => {
    expect(catOf("which areas have the most 311 requests", cats)).toBeUndefined();
    expect(catOf("most complaints about conditions", cats)).toBeUndefined();
  });
});

describe("grainFor", () => {
  test("asked, else neighborhoods, among what the dataset has", () => {
    expect(grainFor("illegal parking hotspots", ["tract", "nta", "zip"])).toBe("tract");
    expect(grainFor("most noise by zip code", ["tract", "nta", "zip"])).toBe("zip");
    expect(grainFor("which areas have the most ambulance calls", ["zip"])).toBe("zip");
    expect(grainFor("most noise", ["tract", "nta"])).toBe("nta");
  });
});

test("topCategory: the largest category and its share", () => {
  const byCat = [
    { key: "a", label: "A", v: new Map([["x", 2]]) },
    { key: "b", label: "B", v: new Map([["x", 6]]) },
  ];
  expect(topCategory("x", byCat, 10)).toEqual({ label: "B", share: 0.6 });
  expect(topCategory("y", byCat, 10)).toBeUndefined();
});

test("hotspotAsked: a rank, not a place on screen", () => {
  expect(hotspotAsked("Illegal parking hotspots")).toBe(true);
  expect(hotspotAsked("Which areas have the most ambulance calls?")).toBe(true);
  expect(hotspotAsked("most noise on my block")).toBe(false);
});

test("topCategory: Other names nothing", () => {
  const byCat = [
    { key: "other", label: "Other", v: new Map([["x", 9]]) },
    { key: "b", label: "B", v: new Map([["x", 1]]) },
  ];
  expect(topCategory("x", byCat, 10)).toEqual({ label: "B", share: 0.1 });
});

test("hotspots rank by count; a question about residents stays per resident (QA-82)", () => {
  expect(byCountAsked("Illegal parking hotspots")).toBe(true);
  expect(byCountAsked("noise hotspots for residents")).toBe(false);
  expect(byCountAsked("which areas have the most ambulance calls per person")).toBe(false);
  expect(byCountAsked("which areas have the most ambulance calls")).toBe(false);
});
