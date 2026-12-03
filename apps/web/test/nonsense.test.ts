import { describe, expect, test } from "bun:test";
import { isNonsense } from "../src/lib/nonsense";

describe("text that is no words", () => {
  test("keyboard mashing", () => {
    for (const t of ["asdfgh", "qwrtzp", "sdfg hjkl", "xkcdqw", "asdfgh qwerty", "qwer", "lkjh asdf"])
      expect(isNonsense(t)).toBe(true);
  });
  test("words, abbreviations and addresses are read", () => {
    for (const t of [
      "help",
      "nypd",
      "hpd",
      "rats in bushwick",
      "350 5th ave",
      "gentrification",
      "dob",
      "bk",
      "typewriter",
      "power tower",
      "laundromats in astoria",
      "is it safe to walk from grand central to the empire state building at night",
    ])
      expect(isNonsense(t)).toBe(false);
  });
});
