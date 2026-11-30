import { describe, expect, test } from "bun:test";
import { lotListedAt } from "../src/features/dossier/listedLot";
import type { BlockFile, Lot } from "@bludhaven/schema/building";

const lot = (a: string | null, u: number | null, mapped = true) =>
  ({ a, u, ...(mapped ? { lon: -74, lat: 40.7 } : {}) }) as unknown as Lot;
// Two public blocks the accuracy audit tripped on: Wagner Houses' block and Penn South's.
const wagner = {
  v: 1,
  lots: {
    "1018080001": lot("2342 1 AVENUE", 1815),
    "1018087501": lot("409 EAST 120 STREET", 197),
  },
} as unknown as BlockFile;
const pennSouth = {
  v: 1,
  lots: {
    "1007510001": lot("345 8TH AVENUE", 1134),
    "1007510020": lot("341 8TH AVENUE", 188, false),
    "1007517502": lot("335 8TH AVENUE", 188),
  },
} as unknown as BlockFile;

describe("the lot the city lists an address under", () => {
  test("a neighbour's lot found by the geocoder gives way to the lot listed at the address", () => {
    expect(lotListedAt(wagner, "1018087501", "2342 1st Ave")).toBe("1018080001");
  });
  test("never to a lot PLUTO doesn't place on the map: Penn South's base lot has no point (QA-204)", () => {
    expect(lotListedAt(pennSouth, "1007517502", "341 8 Avenue, Manhattan")).toBeUndefined();
  });
  test("stays put when this lot is listed at the address, nothing else is, or nothing was asked", () => {
    expect(lotListedAt(wagner, "1018080001", "2342 1st Ave")).toBeUndefined();
    expect(lotListedAt(pennSouth, "1007510001", "350 8th Ave")).toBeUndefined();
    expect(lotListedAt(pennSouth, "1007510001", undefined)).toBeUndefined();
    expect(lotListedAt(pennSouth, "1007510001", "who owns this")).toBeUndefined();
  });
  test("of a condo's billing and base lots under one address, the base lot", () => {
    const b = {
      v: 1,
      lots: {
        "1000017501": lot("1 MAIN STREET", 40),
        "1000010001": lot("1 MAIN STREET", 40),
        "1000010005": lot("3 MAIN STREET", 2),
      },
    } as unknown as BlockFile;
    expect(lotListedAt(b, "1000010005", "1 Main St")).toBe("1000010001");
  });
});
