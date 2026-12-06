import { describe, expect, test } from "bun:test";
import { affordable, km, radiusKm } from "../src/lib/affordable";
import { median } from "../src/lib/math";

const P = (id: string, rent: number, x: number, y: number, borough = "Manhattan", capped = false) => ({ id, rent, capped, x, y, borough });
const midtown: [number, number] = [-73.9855, 40.758];

describe("affordable", () => {
  test("km and radius words", () => {
    expect(km(midtown, [-73.9855, 40.858])).toBeCloseTo(11.1, 0);
    expect(radiusKm("within 3 miles of midtown")).toBeCloseTo(4.83, 1);
    expect(radiusKm("within 5 km")).toBe(5);
    expect(radiusKm("near midtown")).toBeUndefined();
    expect(median([3, 1, 2, 10])).toBe(2.5);
  });
  test("cheapest first, near, below the median crime, capped last", () => {
    const rent = [P("a", 1500, -73.99, 40.76), P("b", 1200, -73.98, 40.75), P("c", 900, -73.7, 40.6), P("d", 3500, -73.98, 40.76, "Manhattan", true), P("e", 1100, -73.99, 40.75)];
    const crime = new Map([["a", 2], ["b", 9], ["c", 1], ["d", 1], ["e", 3]]);
    const out = affordable(rent, crime, { near: midtown, radius: 5, safe: true });
    expect(out.cityCrime).toBe(2);
    expect(out.rows.map((r) => r.id)).toEqual(["a", "d"]);
    expect(affordable(rent, crime, { near: midtown, radius: 5 }).rows.map((r) => r.id)).toEqual(["e", "b", "a", "d"]);
    expect(affordable(rent, crime, { borough: "Manhattan" }).rows[0]!.km).toBeNull();
  });
});

import { affordableQuery } from "../src/lib/askLocal";
describe("affordableQuery", () => {
  test("cheap with near, crime or still; plain cheapest stays with the rent podium", () => {
    expect(affordableQuery("Cheapest neighborhoods near Midtown with low crime")?.measures).toEqual([{ dataset: "rent" }, { dataset: "nypd", cat: "felony" }]);
    expect(affordableQuery("affordable areas within 3 miles of Downtown Brooklyn")).toBeDefined();
    expect(affordableQuery("Where are rents still affordable in Brooklyn?")).toBeDefined();
    expect(affordableQuery("cheapest neighborhoods in Brooklyn")).toBeUndefined();
  });

  test("travel minutes replace the radius when given", () => {
    const rent = [P("a", 2000, -73.99, 40.75), P("b", 1500, -73.9, 40.7), P("c", 1200, -73.8, 40.6)];
    const crime = new Map([["a", 1], ["b", 1], ["c", 1]]);
    const minutes = new Map([["a", 10], ["b", 25], ["c", 50]]);
    const out = affordable(rent, crime, { near: midtown, radius: 1, minutes, within: 30 });
    expect(out.rows.map((r) => [r.id, r.min])).toEqual([["b", 25], ["a", 10]]);
  });
});
