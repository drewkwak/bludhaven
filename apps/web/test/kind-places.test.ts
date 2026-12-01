import { describe, expect, test } from "bun:test";
import { areaOf, inArea, kindWords, singular, type KindPlace } from "../src/lib/kindPlaces";
import type { Places } from "../src/lib/data";

describe("kind of place in an area", () => {
  test("reads the kind from the words before the place", () => {
    expect(kindWords("laundromats in Astoria")).toEqual(["laundromats"]);
    expect(kindWords("where are the public libraries near Grand Central")).toEqual(["libraries"]);
    // A kind's everyday name with no plural.
    expect(kindWords("daycare in Crown Heights")).toEqual(["daycare"]);
    expect(kindWords("a pharmacy near me")).toEqual(["pharmacy"]);
    expect(kindWords("parks in the Bronx")).toEqual(["parks"]);
  });

  test("a measure or a question about doing something is no kind", () => {
    expect(kindWords("rent in Astoria")).toBeUndefined();
    expect(kindWords("rats in Bushwick")).toBeUndefined();
    expect(kindWords("is it safe to walk in Harlem")).toBeUndefined();
    expect(kindWords("how much to live in Astoria")).toBeUndefined();
    expect(kindWords("library")).toBeUndefined();
  });

  test("singular forms", () => {
    expect(["libraries", "churches", "parks", "boxes", "laundromats"].map(singular)).toEqual([
      "library",
      "church",
      "park",
      "box",
      "laundromat",
    ]);
  });

  const places: Places = {
    tract: { t1: ["Tract 1", "N1", "Queens", -73.9, 40.77], t2: ["Tract 2", "N2", "Brooklyn", -73.95, 40.68] },
    nta: { N1: ["Astoria", "Queens", -73.9, 40.77], N2: ["Bushwick", "Brooklyn", -73.95, 40.68] },
    borough: { "36081": ["Queens", -73.8, 40.7] },
  };
  const row = (id: string, lon: number, lat: number): KindPlace => ({ id, name: id, sub: "", lon, lat, lines: [] });
  const rows = [row("a", -73.901, 40.771), row("b", -73.951, 40.681)];

  test("keeps the places inside the area", () => {
    expect(inArea(rows, areaOf([{ kind: "nta", id: "N1" }], places)!, places).map((r) => r.id)).toEqual(["a"]);
    expect(inArea(rows, areaOf([{ kind: "borough", id: "36081" }], places)!, places).map((r) => r.id)).toEqual(["a"]);
    expect(
      inArea(rows, areaOf([{ kind: "city", id: "nyc" }], places, [-73.95, 40.68])!, places).map((r) => r.id),
    ).toEqual(["b"]);
    expect(areaOf([{ kind: "city", id: "nyc" }], places)).toBeUndefined();
  });

  test("a neighborhood of several parts is one entity, its ids joined, and keeps every part", () => {
    expect(inArea(rows, areaOf([{ kind: "nta", id: "N1+N2" }], places)!, places).map((r) => r.id)).toEqual(["a", "b"]);
  });
});
