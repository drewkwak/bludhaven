import { expect, test } from "bun:test";
import { boroughList, boroughNamed, perBorough, sameAddress } from "../src/lib/addressMatch";

// QA: a bare "123 Main St" opened 719 Main Street on Roosevelt Island, the geocoder's nearest guess.
test("a geocoder's fallback is not the typed address", () => {
  expect(sameAddress("123 Main St", "719", "MAIN STREET")).toBe(false);
  expect(sameAddress("1 Main St", "1", "MAIN STREET")).toBe(true);
  expect(sameAddress("1 Main St", "1", "MAIN STREET NORTH")).toBe(false);
  expect(sameAddress("135-20 39th Ave", "135-20", "39 AVENUE")).toBe(true);
  expect(sameAddress("123 Main St, Queens", "3612", "MAIN STREET")).toBe(false);
  expect(sameAddress("350 W 42nd St", "350", "WEST 42 STREET")).toBe(true);
});

test("the same address in several boroughs is asked about once per borough", () => {
  const c = [
    { borough: "Manhattan", n: 1 },
    { borough: "Brooklyn", n: 2 },
    { borough: "Manhattan", n: 3 },
  ];
  expect(perBorough(c).map((x) => x.n)).toEqual([1, 2]);
  expect(boroughList(["Manhattan", "Brooklyn"])).toBe("Manhattan and Brooklyn");
  expect(boroughList(["Queens", "Brooklyn", "Bronx"])).toBe("Queens, Brooklyn and the Bronx");
});

test("a borough named after the address narrows it", () => {
  expect(boroughNamed("1 Main St, Brooklyn")).toBe("Brooklyn");
  expect(boroughNamed("1 Main St")).toBeUndefined();
  expect(boroughNamed("100 Queens Blvd")).toBeUndefined();
});

test("a street typed without its kind is that street (QA-200)", () => {
  expect(sameAddress("444 Lexington", "444", "LEXINGTON AVENUE")).toBe(true);
  expect(sameAddress("444 Lexington", "444", "LEXINGTON")).toBe(true);
  expect(sameAddress("444 Lexington", "445", "LEXINGTON AVENUE")).toBe(false);
  expect(sameAddress("444 Lexington", "444", "EAST LEXINGTON AVENUE")).toBe(false);
});
