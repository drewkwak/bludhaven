import { describe, expect, test } from "bun:test";
import { cityDays, responseTimes } from "../src/lib/response";

describe("311 response times", () => {
  test("average days to close, slowest first, small places left out", () => {
    const r = responseTimes(
      ["a", "b", "c", "d"],
      [1000, 400, 50, null],
      [5000, 4000, 900, 10],
    );
    expect(r).toEqual([
      { id: "b", days: 10, closed: 400 },
      { id: "a", days: 5, closed: 1000 },
    ]);
    expect(cityDays(r)).toBe(6.4);
  });
});
