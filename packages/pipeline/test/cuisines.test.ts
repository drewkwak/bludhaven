import { describe, expect, test } from "bun:test";
import { cuisineCounts, openSince } from "../src/sets/restaurants";

const row = (cuisine: string | null, zip: string | null, nta: string | null, inspected = "2026-06-01") => ({
  cuisine,
  zip,
  nta,
  inspected,
});

describe("restaurants by cuisine", () => {
  test("open means inspected within 18 months", () => {
    expect(openSince("2026-12-01")).toBe("2025-06-01");
  });
  test("one per open restaurant, by place, most common cuisine first", () => {
    const f = cuisineCounts(
      [
        row("Pizza", "10001", "MN0501"),
        row("Japanese", "10001", "MN0501"),
        row("Japanese", "10001", "MN0501"),
        row("Japanese", "11211", "BK0102"),
        row("Pizza", "11211", "BK0102", "2024-01-01"),
        row("Not Listed/Not Applicable", "11211", "BK0102"),
        row(null, "11211", "BK0102"),
      ],
      "2026-12-01",
    );
    expect(f.cuisines).toEqual(["Japanese", "Pizza"]);
    expect(f.city).toEqual([3, 1]);
    expect(f.zip["10001"]).toEqual([2, 1]);
    expect(f.zip["11211"]).toEqual([1]);
    expect(f.nta.BK0102).toEqual([1]);
    expect(f.borough["36061"]).toEqual([2, 1]);
    expect(f.zip_boro).toEqual({ "10001": "36061", "11211": "36047" });
    expect(f.zip_nta).toEqual({ "10001": "MN0501", "11211": "BK0102" });
  });
});
