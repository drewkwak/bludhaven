// What the command line does with the first things people type (an address in a sentence, a ZIP).
import { describe, expect, test } from "bun:test";
import { addressesIn } from "../src/lib/askLocal";
import { zipOnly } from "../src/lib/parse";

describe("an address inside a sentence goes to the address", () => {
  test.each([
    ["is 475 tompkins avenue a good building to rent in?", "475 tompkins avenue"],
    ["who owns 475 tompkins ave brooklyn", "475 tompkins ave"],
    ["is 475 tompkins avenue brooklyn a good building", "475 tompkins avenue"],
  ])("%s", (q, a) => expect(addressesIn(q)).toEqual([a]));
  test("questions without an address stay with the parser", () => {
    for (const q of [
      "rent in astoria",
      "evictions in 2024",
      "rats in bushwick",
      "where did rent rise fastest since 2010",
    ])
      expect(addressesIn(q)).toEqual([]);
  });
});

describe("a ZIP code alone opens its page", () => {
  test.each([
    ["11216", "11216"],
    [" zip 11216 ", "11216"],
    ["ZIP code 10001", "10001"],
  ])("%s", (q, z) => expect(zipOnly(q)).toBe(z));
  test("a ZIP inside a question is not a ZIP page", () => {
    for (const q of ["rent in 11216", "11216 evictions", "1121", "112160"]) expect(zipOnly(q)).toBeUndefined();
  });
});

describe("the examples under the command line", () => {
  test("address examples are read as addresses, the rest are not", async () => {
    const { EXAMPLES } = await import("../src/lib/examples");
    const { looksLikeAddress } = await import("../src/lib/parse");
    for (const x of EXAMPLES) {
      const isAddress = looksLikeAddress(x.q) || addressesIn(x.q).length > 0;
      expect([x.q, isAddress]).toEqual([x.q, x.group === "Addresses" || x.group === "Sunlight" || (x.group === "" && /\d+ \w+ (St|Ave)\b/.test(x.q))]);
    }
    expect(EXAMPLES.filter((x) => zipOnly(x.q)).map((x) => x.q)).toEqual(["11216"]);
  });
});
