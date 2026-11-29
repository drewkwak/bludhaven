import { describe, expect, test } from "bun:test";
import { businessKind, businessShard, BUSINESS_SHARDS, nameKeys, nameWords } from "../src/businesses";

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
