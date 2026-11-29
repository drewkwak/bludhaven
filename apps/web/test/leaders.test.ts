import { expect, test } from "bun:test";
import { networkTitle } from "../src/features/owners/words";
import { lotName } from "../src/features/place/failing";

test("a network filed under a street address reads as an address, not a company (QA-91)", () => {
  expect(networkTitle("1200 GRAND CONCOURSE", false)).toBe("Owner at 1200 Grand Concourse");
  expect(networkTitle("ACME MANAGEMENT LLC", false)).not.toMatch(/^Owner at/);
  expect(networkTitle("1200 GRAND CONCOURSE LLC", false)).not.toMatch(/^Owner at/);
  expect(networkTitle("185 MADISON AVENUE", true)).toBe("Office at 185 Madison Avenue");
});

test("a building without a house number says which lot on the street (QA-91)", () => {
  expect(lotName("475 TOMPKINS AVENUE", "3018520001")).toBe("475 Tompkins Avenue");
  expect(lotName("LINCOLN AVENUE", "3012340005")).toBe("A building on Lincoln Avenue (block 1234, lot 5)");
  expect(lotName(null, "3012340005")).toBe("Tax lot 3-01234-0005");
});
