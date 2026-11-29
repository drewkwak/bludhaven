// What the command line does with the first things people type (an address in a sentence, a ZIP).
import { describe, expect, test } from "bun:test";
import { addressesIn } from "../src/lib/askLocal";
import { zipOnly } from "../src/lib/parse";

describe("an address inside a sentence goes to the address", () => {
  test.each([
    ["is 406 monroe street a good building to rent in?", "406 monroe street"],
    ["who owns 406 monroe st brooklyn", "406 monroe st"],
    ["is 406 monroe street brooklyn a good building", "406 monroe street"],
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
