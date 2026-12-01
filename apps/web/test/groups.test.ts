import { describe, expect, test } from "bun:test";
import { NO_VALUE } from "@bludhaven/schema";
import { medianOfGroups, middleByYear } from "../src/features/timeline/groups";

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

describe("middleByYear", () => {
  test("the upper middle of each year's areas, skipping no-value ones, scaled", () => {
    const cube = { years: [{ value: new Uint16Array([5, 65535, 1, 3, 9]) }, { value: new Uint16Array([65535, 65535]) }, { value: new Uint16Array([2, 4]) }] };
    // Year 1: 1 3 5 9 -> 5. Year 2: none. Year 3: 2 4 -> 4.
    expect(middleByYear(cube, 10)).toEqual([50, null, 40]);
    // Worked out once per cube; another scale reuses it.
    expect(middleByYear(cube)).toEqual([5, null, 4]);
  });
});
