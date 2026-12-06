import { describe, expect, test } from "bun:test";
import type { Query } from "@bludhaven/schema";
import { followUp, inspectionAsked } from "../src/lib/followup";
import { asked, matchInspected, type Inspected } from "../src/lib/alsoInspected";
import type { KindPlace } from "../src/lib/kindPlaces";

const records = (dataset: string, cat: string): Query => ({
  op: "records",
  entities: [{ kind: "nta", id: "QN0101" }],
  time: { kind: "latest" },
  norm: { kind: "raw" },
  measures: [{ dataset, cat }],
});

describe("a follow-up asked of the places an answer listed", () => {
  const shops = {
    q: "smoke shops in astoria",
    place: "Astoria",
    query: records("kinds", "dcwp-tobacco-retail-dealer"),
  };
  test("a measure the places don't have is said so, with what is held, never searched as typed", () => {
    for (const t of ["that's failing health safety", "which ones failed inspections", "any of them with a C grade?"]) {
      const f = followUp(t, shops, undefined);
      expect(f.q).toBeUndefined();
      if (f.say === undefined) throw new Error("expected a reply");
      expect(f.say).toMatch(/^Smoke shops aren't graded/);
      expect(f.offers[0]).toBe("failing restaurants in Astoria");
      expect(f.join).toEqual({ q: "smoke shops in astoria", cat: "failing" });
    }
  });
  test("restaurants have grades: the same words ask for the failing ones there", () => {
    const food = { q: "restaurants in astoria", place: "Astoria", query: records("restaurants", "all") };
    expect(followUp("which ones are failing", food, undefined).q).toBe("failing restaurants in Astoria");
    expect(followUp("show me the closed ones", food, undefined).q).toBe("closed restaurants in Astoria");
    expect(followUp("which have the best grades", food, undefined).q).toBe(
      "restaurants with the best grades in Astoria",
    );
  });
  test("of other shops, closed is opening hours, not an inspection", () => {
    expect(followUp("which ones are closed on sunday", shops, undefined).say).toBeUndefined();
  });
  test("violations alone, after a measure of an area, are housing violations, not restaurants", () => {
    const rent = { q: "rent in astoria", place: "Astoria", query: records("rent", "median") };
    expect(followUp("violations?", rent, undefined).q).not.toMatch(/restaurants/);
    expect(followUp("health inspections?", rent, undefined).q).toBe("restaurants in Astoria");
  });
  test("inspection words, and whether they name the Health Department's", () => {
    expect(inspectionAsked("that's failing health safety")).toEqual({ cat: "failing", health: true });
    expect(inspectionAsked("violations")).toEqual({ cat: "failing", health: false });
    expect(inspectionAsked("a B grade")?.cat).toBe("all");
    expect(inspectionAsked("noise")).toBeUndefined();
  });
});

describe("places of a list that are also inspected restaurants", () => {
  const place = (name: string, sub: string, lon: number, lat: number): KindPlace => ({
    id: name,
    name,
    sub,
    lon,
    lat,
    lines: [],
  });
  const food = (
    name: string,
    address: string,
    lon: number,
    lat: number,
    grade: string | null,
    failed = 0,
  ): Inspected => ({
    camis: name,
    name,
    address,
    cuisine: "",
    inspected: "2026-01-01",
    score: null,
    grade,
    graded: null,
    last_closed: null,
    critical: 0,
    codes: [],
    failed,
    lon,
    lat,
  });
  test("a name word that tells it apart, at the same address or storefront; not deli or grocery alone", () => {
    const list = [
      place("Noor Deli Grocery Corp", "2721 24th Ave", -73.917, 40.775),
      place("Corner Smoke Shop", "3118 Broadway", -73.92, 40.761),
      place("Lucky Vape", "2008 21st Ave", -73.91, 40.78),
    ];
    const rows = [
      food("NOOR DELI & GRILL", "2721 24 AVENUE", -73.9171, 40.7751, "C", 2),
      food("Kings Deli", "2723 24 AVENUE", -73.91702, 40.77502, "A"),
      food("Broadway Pizza", "3120 BROADWAY", -73.92002, 40.76102, "A"),
      food("Lucky Garden", "4000 Steinway St", -73.95, 40.79, "A"),
    ];
    const m = matchInspected(list, rows);
    expect(m.map((x) => x.place.name)).toEqual(["Noor Deli Grocery Corp"]);
    expect(asked(m[0]!.restaurant, "failing")).toBe(true);
    expect(asked(m[0]!.restaurant, "best")).toBe(false);
  });
});
