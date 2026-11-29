import { describe, expect, test } from "bun:test";
import { parseQuestion } from "../src/lib/parse";
import type { Places } from "../src/lib/data";

const places = {
  tract: {},
  borough: { "4": ["Queens", -73.8, 40.7], "3": ["Brooklyn", -73.95, 40.65] },
  nta: {
    QN0101: ["Astoria (Central)", "Queens", -73.92, 40.765],
    QN0102: ["Astoria (East)", "Queens", -73.91, 40.765],
    QN0201: ["Long Island City-Hunters Point", "Queens", -73.95, 40.745],
    MN1101: ["East Harlem (South)", "Manhattan", -73.94, 40.79],
    MN1001: ["Harlem (South)", "Manhattan", -73.95, 40.8],
    BK0401: ["Bushwick (West)", "Brooklyn", -73.92, 40.7],
    BK0402: ["Bushwick (East)", "Brooklyn", -73.91, 40.69],
    BK0301: ["Bedford-Stuyvesant (West)", "Brooklyn", -73.95, 40.68],
    BK0302: ["Bedford-Stuyvesant (East)", "Brooklyn", -73.93, 40.68],
  },
  zip: {},
} as unknown as Places;

describe("compare by name", () => {
  test("two neighborhoods in the order typed, with every part while they fit", () => {
    const p = parseQuestion("Astoria vs Long Island City", places);
    expect(p.understood).toBe(true);
    expect(p.compare?.map((x) => x.id)).toEqual(["QN0101", "QN0102", "QN0201"]);
  });
  test("aliases and a longer name don't also match its shorter part", () => {
    expect(
      parseQuestion("rent in east harlem versus lic", places).compare?.map(
        (x) => x.id,
      ),
    ).toEqual(["MN1101", "QN0201"]);
  });
  test("too many parts: the first part of each name", () => {
    const ids = parseQuestion(
      "bushwick vs bed stuy vs astoria",
      places,
    ).compare?.map((x) => x.id);
    expect(ids).toEqual(["BK0401", "BK0301", "QN0101"]);
  });
  test("one place or no compare word is not a compare", () => {
    expect(
      parseQuestion("astoria vs the city", places).compare,
    ).toBeUndefined();
    expect(
      parseQuestion("astoria and long island city", places).compare,
    ).toBeUndefined();
  });
});
