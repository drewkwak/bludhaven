// Messy addresses (Nov 30): a neighborhood after an address, and one address in two boroughs.
import { describe, expect, test } from "bun:test";
import { addressInPlace, inSeveralBoroughs } from "../src/lib/addressTail";
import type { Places } from "../src/lib/data";

const places = {
  tract: {},
  zip: {},
  borough: { "4": ["Queens", 0, 0] },
  nta: { QN1201: ["Jamaica", "Queens", -73.8, 40.7], MN0502: ["Midtown-Times Square", "Manhattan", -73.98, 40.75] },
} as unknown as Places;

describe("an address with its neighborhood after it", () => {
  test("is that address in the neighborhood's borough", () => {
    expect(addressInPlace("8911 merrick blvd jamaica", places)).toBe("8911 merrick blvd, Queens");
    expect(addressInPlace("8911 Merrick Blvd, Jamaica", places)).toBe("8911 Merrick Blvd, Queens");
  });
  test("a question after the address stays a question", () => {
    expect(addressInPlace("8911 merrick blvd rats", places)).toBeUndefined();
    expect(addressInPlace("rats near 8911 merrick blvd", places)).toBeUndefined();
    expect(addressInPlace("8911 merrick blvd", places)).toBeUndefined();
  });
});

test("the same number and street in two boroughs among the suggestions", () => {
  expect(inSeveralBoroughs(["89 E 42 St, Brooklyn 11203", "89 E 42 St, Manhattan 10017"])).toBe(true);
  expect(inSeveralBoroughs(["350 5 Ave, Manhattan 10118", "350 5 Ave, Manhattan 10118"])).toBe(false);
  expect(inSeveralBoroughs(["1 Centre St, Manhattan 10007"])).toBe(false);
});
