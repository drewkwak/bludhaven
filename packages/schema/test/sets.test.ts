import { expect, test } from "bun:test";
import { ACS_FIELD_NAMES, acsValue, RESTAURANT_FAIL, RESTAURANT_FIELDS } from "../src";

test("restaurant rows start with camis and end with the fail bits", () => {
  expect(RESTAURANT_FIELDS[0]).toBe("camis");
  expect(RESTAURANT_FIELDS.at(-1)).toBe("failed");
  expect(RESTAURANT_FAIL.closed | RESTAURANT_FAIL.grade_c | RESTAURANT_FAIL.score).toBe(7);
});

test("acsValue reads an estimate and margin pair", () => {
  const set = { fields: [...ACS_FIELD_NAMES] };
  const row = [1000, 120, 500, 40, 450, 38, 50, 20, 100, 25, 350, 35];
  expect(acsValue(set, row, "housing_units")).toEqual({ e: 500, m: 40 });
  expect(acsValue(set, row, "renter_occupied")).toEqual({ e: 350, m: 35 });
  expect(acsValue(set, undefined, "population")).toEqual({ e: null, m: null });
});

test("a set published before the race and origin fields reads them as null", () => {
  const old = { fields: ACS_FIELD_NAMES.slice(0, 8) };
  expect(acsValue(old, [1000, 120], "hispanic")).toEqual({ e: null, m: null });
  expect(ACS_FIELD_NAMES.slice(8)).toEqual(["hispanic", "nh_white", "nh_black", "nh_asian", "nh_aian", "nh_nhpi", "nh_other", "nh_two_or_more"]);
});
