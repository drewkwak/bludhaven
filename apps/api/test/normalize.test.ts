import { expect, test } from "bun:test";
import { ftsQuery, fuzzyQuery, normalizeTokens, typedOrder } from "../src/normalize";

test("typed addresses become the index's forms", () => {
  expect(normalizeTokens("350 5th Avenue, New York NY")).toEqual(["350", "5", "AVE"]);
  expect(normalizeTokens("230 west 55th street")).toEqual(["230", "W", "55", "ST"]);
  expect(normalizeTokens("10-38 45 av")).toEqual(["10", "38", "45", "AVE"]);
});
test("the last word is a prefix so typing works", () => {
  expect(ftsQuery("1 centre st")).toBe('"1" "CENTRE" "ST"');
  expect(ftsQuery("1 centre str")).toBe('"1" "CENTRE" "ST"');
  expect(ftsQuery("1 stuyvesant ov")).toBe('"1" "STUYVESANT" "OV"*');
  expect(ftsQuery("   ")).toBeNull();
});

test("a forgiving query for did-you-mean: exact number, nicknames spelled out, street words by their first letters", () => {
  expect(fuzzyQuery("100 brodway bklyn")).toBe('"100" "BRODW"* "BROOKLYN"');
  expect(fuzzyQuery("1 stuyvsnt oval")).toBe('"1" "STUYV"* "OVA"*');
  expect(fuzzyQuery("broadway")).toBeNull();
  expect(fuzzyQuery("100")).toBeNull();
});

test("messy addresses (Nov 30): a whole street kind is exact, street numbers spelled out, borough nicknames", () => {
  // "1 center st" is a street: ST is not a prefix of STATEN ("1 Center Pl, Staten Island").
  expect(ftsQuery("1 center st")).toBe('"1" "CENTER" "ST"');
  expect(ftsQuery("350 fifth avenue")).toBe('"350" "5" "AVE"');
  expect(ftsQuery("209 joralemon st bklyn")).toBe('"209" "JORALEMON" "ST" "BROOKLYN"*');
  expect(ftsQuery("1 centre s")).toBe('"1" "CENTRE" "S"*');
});

test("a misspelled street number is offered as did-you-mean, not as an answer", () => {
  expect(fuzzyQuery("350 fith ave")).toBe('"350" "5"');
  expect(fuzzyQuery("350 secnd ave")).toBe('"350" "2"');
  expect(fuzzyQuery("1 fort hamilton pkwy")).toBe('"1" "FOR"* "HAMIL"*');
});

test("the address as typed outranks one with the same numbers in another order", () => {
  const typed = normalizeTokens("43-31 57 St, Queens");
  expect(typedOrder(typed, "43-31", "57 ST")).toBe(4);
  expect(typedOrder(typed, "31-57", "43 ST")).toBe(0);
  // A typed avenue still reaches the street name.
  expect(typedOrder(normalizeTokens("350 Fifth Avenue"), "350", "5 AVENUE")).toBe(3);
});
