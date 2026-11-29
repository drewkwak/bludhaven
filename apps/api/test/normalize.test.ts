import { expect, test } from "bun:test";
import { ftsQuery, fuzzyQuery, normalizeTokens } from "../src/normalize";

test("typed addresses become the index's forms", () => {
  expect(normalizeTokens("350 5th Avenue, New York NY")).toEqual(["350", "5", "AVE"]);
  expect(normalizeTokens("230 west 55th street")).toEqual(["230", "W", "55", "ST"]);
  expect(normalizeTokens("10-38 45 av")).toEqual(["10", "38", "45", "AVE"]);
});
test("the last word is a prefix so typing works", () => {
  expect(ftsQuery("1 centre st")).toBe('"1" "CENTRE" "ST"*');
  expect(ftsQuery("   ")).toBeNull();
});

test("a forgiving query for did-you-mean: exact number, nicknames spelled out, street words by their first letters", () => {
  expect(fuzzyQuery("444 lexin st bklyn")).toBe('"444" "LEX"* "BROOKLYN"');
  expect(fuzzyQuery("1 stuyvsnt oval")).toBe('"1" "STUYV"* "OVA"*');
  expect(fuzzyQuery("lexington avenue")).toBeNull();
  expect(fuzzyQuery("444")).toBeNull();
});
