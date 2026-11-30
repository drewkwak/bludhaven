import { describe, expect, test } from "bun:test";
import { openCounts } from "../src/features/dossier/card";
import type { Lot } from "@bludhaven/schema/building";

// A lot whose monthly lane says 12 open (2 class C); HPD's live list says 13 (3 class C).
const lot = {
  e: { "hpdviol.open": [100, 12], "hpdviol.open:C": [100, 2], "hpdviol.open:B": [100, 10] },
} as unknown as Lot;

describe("openCounts", () => {
  test("the live open list wins, so the report card and Still open agree", () => {
    expect(openCounts(lot, { C: 3, B: 9, A: 1 })).toEqual({ all: 13, c: 3, b: 9, a: 1 });
  });
  test("falls back to the monthly lane when the live list is missing or empty", () => {
    expect(openCounts(lot, null).all).toBe(12);
    expect(openCounts(lot, {}).all).toBe(12);
  });
  test("class I orders are not counted as open violations (spot-check)", () => {
    expect(openCounts(lot, { C: 1, I: 4 })).toEqual({ all: 1, c: 1, b: 0, a: 0 });
    expect(openCounts(lot, { I: 4 }).all).toBe(0);
  });
});
