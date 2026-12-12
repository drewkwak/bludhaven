import { describe, expect, test } from "bun:test";
import { ACS_FIELD_NAMES, acsValue, decodeRoot, parseSearch, restoreSearch, RESTAURANT_FAIL, RESTAURANT_FIELDS, serializeSearch } from "../src";
import { businessKind, businessShard, BUSINESS_SHARDS, nameKeys, nameWords } from "../src/businesses";

describe("owner network on the map", () => {
  test("net is a 10-hex-digit id, kept through a round trip and cleared on restore", () => {
    const s = parseSearch({ net: "0123456789" });
    expect(s.net).toBe("0123456789");
    expect(serializeSearch(s).net).toBe("0123456789");
    expect(parseSearch({ net: "../../etc" }).net).toBeUndefined();
    expect(parseSearch({ net: "0123456789A" }).net).toBeUndefined();
    expect("net" in restoreSearch({}) && restoreSearch({}).net).toBeFalsy();
  });
});

describe("sets", () => {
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
});

describe("businesses", () => {
  test("apostrophes and case don't split a word", () => {
    expect(nameWords("GREENBERG'S BAGELS")).toEqual(["greenbergs", "bagels"]);
    expect(nameWords("Greenberg’s Bagel")).toEqual(["greenbergs", "bagel"]);
    expect(nameWords("Café Habana & Co.")).toEqual(["cafe", "habana", "and", "co"]);
  });
  test("names files skip stop words", () => {
    expect(nameKeys("THE GREENBERG'S BAGELS LLC")).toEqual(["gr", "ba"]);
  });
  test("ids and shards", () => {
    expect(businessKind("50012345")).toBe("r");
    expect(businessKind("BA-1234567-2022")).toBe("d");
    expect(businessKind("../x")).toBeNull();
    const s = Number(businessShard("50012345"));
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThan(BUSINESS_SHARDS);
    expect(businessShard("50012345")).toBe(businessShard("50012345"));
  });
});

describe("root manifest decoding", () => {
  test("validates root manifest and rejects bad schema version or entries", () => {
    const root = decodeRoot({
      schema_version: 1,
      generated_at: "2026-12-01T00:00:00Z",
      datasets: { rent: { version: "v1", manifest: "rent/v1.json", refreshed_at: "2026-12-01T00:00:00Z" } },
    });
    expect(root.datasets.rent?.version).toBe("v1");
    expect(() => decodeRoot({ schema_version: 2, generated_at: "t", datasets: {} })).toThrow();
    expect(() => decodeRoot({ schema_version: 1, generated_at: "t", datasets: { rent: { version: 1 } } })).toThrow();
  });
});
