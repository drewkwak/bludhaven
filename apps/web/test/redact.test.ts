import { describe, expect, test } from "bun:test";
import {
  coarsePlace,
  normalizeQuestion,
  redact,
} from "../src/features/analytics/redact";

describe("redact", () => {
  test.each([
    [
      "email me at jane.doe+x@gmail.com about rent",
      "email me at [email] about rent",
    ],
    ["call 212-555-0100 or (718) 555 0199", "call [phone] or [phone]"],
    ["violations at 475 Tompkins Ave apt 4B", "violations at [address] [unit]"],
    [
      "heat complaints at 10 W 74th St #5C",
      "heat complaints at [address] [unit]",
    ],
    [
      "is my landlord John Smith a bad landlord",
      "is my landlord [name] a bad landlord",
    ],
    ["what does Maria Lopez own", "what does [name] own"],
    [
      "evictions near Grand Street in Williamsburg",
      "evictions near Grand Street in Williamsburg",
    ],
    ["rent in Crown Heights since 2015", "rent in Crown Heights since 2015"],
    ["311 calls in 11216", "311 calls in 11216"],
    ["case 30182500319 owner", "case [number] owner"],
    ["see https://example.org/x?y=1", "see [url]"],
  ])("%s", (q, want) => expect(redact(q)).toBe(want));

  test("keeps no more than 300 characters", () =>
    expect(redact("a".repeat(400)).length).toBe(300));
});

test("normalizeQuestion groups the same question", () => {
  expect(normalizeQuestion("Rent in Astoria?")).toBe(
    normalizeQuestion("rent  in astoria"),
  );
  expect(normalizeQuestion("rent near [address]")).toBe("rent near [address]");
});

test("coarsePlace keeps tract grain or coarser only", () => {
  expect(coarsePlace("tract:36047042500")).toBe("tract:36047042500");
  expect(coarsePlace("nta:BK0302")).toBe("nta:BK0302");
  expect(coarsePlace("bbl:3018250031")).toBe("");
  expect(coarsePlace("point:40.7,-73.9")).toBe("");
  expect(coarsePlace(undefined)).toBe("");
});
