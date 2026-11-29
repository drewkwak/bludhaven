import { describe, expect, test } from "bun:test";
import type { Restaurant } from "../src/features/place/failing";
import { bestFirst, closedFirst, restaurantAsk } from "../src/lib/restaurants";

const r = (camis: string, o: Partial<Restaurant>): Restaurant => ({
  camis,
  name: camis,
  address: "",
  cuisine: "",
  inspected: null,
  score: null,
  grade: null,
  graded: null,
  last_closed: null,
  critical: 0,
  codes: [],
  failed: 0,
  ...o,
});

describe("restaurantAsk", () => {
  test("reads closed, failing and best", () => {
    expect(
      restaurantAsk(
        "Which restaurants have been closed by the health department?",
      ),
    ).toBe("closed");
    expect(restaurantAsk("Restaurants that failed inspection near me")).toBe(
      "failing",
    );
    expect(restaurantAsk("Best food safety grades in the East Village")).toBe(
      "best",
    );
    expect(restaurantAsk("cleanest restaurants in Astoria")).toBe("best");
  });
  test("a restaurant count is not a list", () => {
    expect(restaurantAsk("restaurant inspections in Bushwick")).toBeUndefined();
    expect(restaurantAsk("best neighborhoods for families")).toBeUndefined();
  });
});

describe("ordering", () => {
  test("closed: only closed, latest closure first", () => {
    const rs = [
      r("a", { failed: 1, last_closed: "2026-10-01" }),
      r("b", { failed: 2 }),
      r("c", { failed: 1 | 4, last_closed: "2026-11-02" }),
    ];
    expect(closedFirst(rs).map((x) => x.camis)).toEqual(["c", "a"]);
  });
  test("best: graded A and passing, lowest score, then fewer critical, then never closed", () => {
    const rs = [
      r("a", { grade: "A", score: 7 }),
      r("b", { grade: "A", score: 2, critical: 1 }),
      r("c", { grade: "A", score: 2 }),
      r("d", { grade: "A", score: 0, failed: 4 }),
      r("e", { grade: "B", score: 1 }),
      r("f", { grade: "A", score: 2, last_closed: "2024-01-01" }),
    ];
    expect(bestFirst(rs).map((x) => x.camis)).toEqual(["c", "f", "b", "a"]);
  });
});

import {
  boroughOfBbl,
  perHomeAsked,
  toLot,
  topLotsAsked,
} from "../src/lib/topLots";
describe("top lots", () => {
  test("asks for buildings with the most violations, not landlords or this building", () => {
    expect(topLotsAsked("Buildings with the most open violations")).toBe(true);
    expect(topLotsAsked("worst buildings in NYC")).toBe(true);
    expect(topLotsAsked("landlords with the most violations")).toBe(false);
    expect(topLotsAsked("does this building have violations")).toBe(false);
    expect(perHomeAsked("most violations per apartment")).toBe(true);
  });
  test("rows and boroughs", () => {
    expect(toLot(["3012340001", "1 Main St", 20, 100, 30, 400]).perHome).toBe(
      5,
    );
    expect(toLot(["3012340001", null, null, 10, 0, 0]).perHome).toBeNull();
    expect(boroughOfBbl("2000010001")).toBe("the Bronx");
  });
});
