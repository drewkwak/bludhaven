import { describe, expect, test } from "bun:test";
import type { Restaurant } from "../src/features/place/failing";
import { pestCodes } from "../src/lib/restaurants";
import { bestByCuisine, bestFirst, gradeFirst, closedFirst, closuresSince, cuisineOf, failingNear, nearAsked, ntasNear, restaurantAsk } from "../src/lib/restaurants";

const r = (camis: string, o: Partial<Restaurant>): Restaurant => ({ camis, name: camis, address: "", cuisine: "", inspected: null, score: null, grade: null, graded: null, last_closed: null, critical: 0, codes: [], failed: 0, ...o });

describe("restaurantAsk", () => {
  test("reads closed, failing and best", () => {
    expect(restaurantAsk("Which restaurants have been closed by the health department?")).toBe("closed");
    expect(restaurantAsk("Restaurants that failed inspection near me")).toBe("failing");
    expect(restaurantAsk("Best food safety grades in the East Village")).toBe("best");
    expect(restaurantAsk("cleanest restaurants in Astoria")).toBe("best");
    expect(restaurantAsk("Best chinese food safety grades in the East Village")).toBe("best");
  });
  test("a restaurant count is not a list", () => {
    expect(restaurantAsk("restaurant inspections in Bushwick")).toBeUndefined();
    expect(restaurantAsk("best neighborhoods for families")).toBeUndefined();
    expect(restaurantAsk("how many restaurants in Astoria")).toBeUndefined();
  });

  test("restaurants in a place are the places themselves", () => {
    expect(restaurantAsk("restaurants in Astoria")).toBe("all");
    expect(restaurantAsk("cafes near me")).toBe("all");
    expect(restaurantAsk("restaurant violations in Astoria")).toBe("failing");
  });
});

describe("ordering", () => {
  test("all: best grade first, failing and ungraded last", () => {
    const rs = [r("c", { grade: "C", score: 30, failed: 2 }), r("n", { grade: null, score: null }), r("b", { grade: "B", score: 20 }), r("a", { grade: "A", score: 9 })];
    expect(gradeFirst(rs).map((x) => x.name)).toEqual(["a", "b", "n", "c"]);
  });

  test("closed: only closed, latest closure first", () => {
    const rs = [r("a", { failed: 1, last_closed: "2026-10-01" }), r("b", { failed: 2 }), r("c", { failed: 1 | 4, last_closed: "2026-11-02" })];
    expect(closedFirst(rs).map((x) => x.camis)).toEqual(["c", "a"]);
  });
  test("best: graded A and passing, lowest score, then fewer critical, then never closed", () => {
    const rs = [
      r("a", { grade: "A", score: 7 }), r("b", { grade: "A", score: 2, critical: 1 }), r("c", { grade: "A", score: 2 }),
      r("d", { grade: "A", score: 0, failed: 4 }), r("e", { grade: "B", score: 1 }), r("f", { grade: "A", score: 2, last_closed: "2024-01-01" }),
    ];
    expect(bestFirst(rs).map((x) => x.camis)).toEqual(["c", "f", "b", "a"]);
  });
});

import { boroughOfBbl, perHomeAsked, toLot, topLotsAsked } from "../src/lib/topLots";
describe("top lots", () => {
  test("asks for buildings with the most violations, not landlords or this building", () => {
    expect(topLotsAsked("Buildings with the most open violations")).toBe(true);
    expect(topLotsAsked("worst buildings in NYC")).toBe(true);
    expect(topLotsAsked("landlords with the most violations")).toBe(false);
    expect(topLotsAsked("does this building have violations")).toBe(false);
    expect(perHomeAsked("most violations per apartment")).toBe(true);
  });
  test("rows and boroughs", () => {
    expect(toLot(["3012340001", "1 Main St", 20, 100, 30, 400]).perHome).toBe(5);
    expect(toLot(["3012340001", null, null, 10, 0, 0]).perHome).toBeNull();
    expect(boroughOfBbl("2000010001")).toBe("the Bronx");
  });
});

describe("near", () => {
  const at = { lon: -73.95, lat: 40.7 };
  // ~0.0012° of latitude ≈ 133 m; 0.01° ≈ 1.1 km.
  const p = (camis: string, dLat: number, o: Partial<Restaurant>) => ({ ...r(camis, o), lon: at.lon, lat: at.lat + dLat });
  test("reads near me, nearby and closest", () => {
    expect(nearAsked("Restaurants that failed inspection near me")).toBe(true);
    expect(nearAsked("failing restaurants nearby")).toBe(true);
    expect(nearAsked("failing restaurants in Astoria")).toBe(false);
  });
  test("failing only, nearest first, within the first radius that has any", () => {
    const rs = [p("far", 0.01, { failed: 1 }), p("near", 0.0012, { failed: 4, score: 30 }), p("pass", 0.0005, { failed: 0 }), p("next", 0.003, { failed: 2 }), { ...r("nowhere", { failed: 1 }), lon: null, lat: null }];
    const n = failingNear(rs, at);
    expect(n.radius).toBe(800);
    expect(n.rows.map((x) => x.camis)).toEqual(["near", "next"]);
    expect(n.inRadius).toBe(3);
    expect(n.rows[0]!.m).toBeCloseTo(133, -1);
  });
  test("widens when nothing fails close by", () => {
    const n = failingNear([p("far", 0.01, { failed: 1 })], at);
    expect(n.radius).toBe(1600);
    expect(n.rows.map((x) => x.camis)).toEqual(["far"]);
    expect(failingNear([p("x", 0.05, { failed: 1 })], at).rows).toEqual([]);
  });
  test("neighborhood shards around a point, nearest first", () => {
    expect(ntasNear({ A: ["a", "b", at.lon, at.lat + 0.02], B: ["b", "b", at.lon, at.lat], C: ["c", "b", at.lon, at.lat + 0.1] }, at, 3)).toEqual(["B", "A"]);
  });
});

describe("cuisine", () => {
  test("cuisineOf reads a cuisine named in the question", () => {
    expect(cuisineOf("best chinese food grades in Flushing", ["Pizza", "Chinese", "Coffee/Tea"])).toBe("Chinese");
    expect(cuisineOf("cleanest coffee shops", ["Pizza", "Coffee/Tea"])).toBe("Coffee/Tea");
    expect(cuisineOf("best food safety grades in the East Village", ["Pizza", "Chinese"])).toBeUndefined();
  });
  test("bestByCuisine: the cleanest of each, most A grades first", () => {
    const rs = [r("a", { grade: "A", score: 9, cuisine: "Pizza" }), r("b", { grade: "A", score: 2, cuisine: "Pizza" }), r("c", { grade: "A", score: 5, cuisine: "Thai" }), r("d", { grade: "C", score: 40, cuisine: "Thai", failed: 2 })];
    expect(bestByCuisine(rs, 5).map((x) => [x.cuisine, x.best.camis, x.count])).toEqual([["Pizza", "b", 2], ["Thai", "c", 1]]);
  });
});

test("closures since a date are a history: reopened or still closed, newest first", () => {
  const FAILED_CLOSED = 1;
  const rows = [
    r("old", { last_closed: "2025-01-05" }),
    r("open-again", { last_closed: "2026-04-02", score: 9, grade: "A" }),
    r("shut", { last_closed: "2026-09-10", failed: FAILED_CLOSED }),
    r("never", {}),
  ];
  expect(closuresSince(rows, "2025-11-15").map((x) => [x.camis, x.reopened])).toEqual([["shut", false], ["open-again", true]]);
});

describe("restaurants with pests", () => {
  test("rats, mice and roaches ask for those cited, not for those failing", () => {
    expect(restaurantAsk("restaurants with rats in Astoria")).toBe("pests");
    expect(restaurantAsk("which restaurants have mice")).toBe("pests");
    expect(restaurantAsk("restaurants with roaches")).toBe("pests");
    expect(restaurantAsk("restaurants that failed inspection")).toBe("failing");
  });
  test("each pest reads as its own violation codes", () => {
    expect(pestCodes("restaurants with rats")).toEqual({ codes: ["04K", "04L"], words: "rats or mice" });
    expect(pestCodes("restaurants with cockroaches").codes).toEqual(["04M"]);
    expect(pestCodes("restaurants with pests").codes).toEqual(["04K", "04L", "04M", "04N"]);
  });
});
