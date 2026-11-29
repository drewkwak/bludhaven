import { expect, test } from "bun:test";
import { ftsQuery, normalizeTokens } from "../src/normalize";

test("typed addresses become the index's forms", () => {
  expect(normalizeTokens("350 5th Avenue, New York NY")).toEqual([
    "350",
    "5",
    "AVE",
  ]);
  expect(normalizeTokens("230 west 55th street")).toEqual([
    "230",
    "W",
    "55",
    "ST",
  ]);
  expect(normalizeTokens("10-38 45 av")).toEqual(["10", "38", "45", "AVE"]);
});
test("the last word is a prefix so typing works", () => {
  expect(ftsQuery("1 centre st")).toBe('"1" "CENTRE" "ST"*');
  expect(ftsQuery("   ")).toBeNull();
});
