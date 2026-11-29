import { describe, expect, test } from "bun:test";
import { NO_VALUE } from "@bludhaven/schema";
import { medianOfGroups } from "../src/features/timeline/groups";

describe("the median neighborhood's count", () => {
  test("sums each group's tracts, then takes the middle group", () => {
    // Groups: a = 1 + 2 = 3, b = 10, c = 4 + 0 (no value) = 4. Median of 3, 4, 10 is 4.
    const v = Uint16Array.from([1, 2, 10, 4, NO_VALUE]);
    expect(medianOfGroups(v, ["a", "a", "b", "c", "c"])).toBe(4);
  });
  test("tracts with no group are left out, and the scale applies", () => {
    expect(medianOfGroups([5, 100], ["a", undefined], 2)).toBe(10);
  });
  test("no groups, no median", () => {
    expect(medianOfGroups([1, 2], [undefined, undefined])).toBeNull();
  });
});
