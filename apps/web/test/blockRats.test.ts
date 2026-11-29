import { describe, expect, test } from "bun:test";
import type { Lot } from "@bludhaven/schema/building";
import { ratQuestion } from "../src/lib/askLocal";
import { blockRats } from "../src/lib/blockRats";

const lot = (a: string, lat: number, e: Lot["e"]): Lot => ({ a, u: 10, t: "1", lon: -73.94, lat, e } as Lot);
const RATS = "rodent:FAILED FOR RAT ACTIVITY";

describe("blockRats", () => {
  const lots = {
    me: lot("1 A ST", 40.7, { rodent: [300, 2], "rodent:PASSED": [300, 2] }),
    near: lot("3 A ST", 40.7002, { rodent: [310, 1], "rodent:PASSED": [310, 1] }),
    rats: lot("9 A ST", 40.7008, { rodent: [305, 2, 320, 1], [RATS]: [305, 1, 320, 1] }),
    old: lot("11 A ST", 40.7009, { rodent: [100, 3], [RATS]: [100, 3] }),
    none: lot("13 A ST", 40.701, { permits: [310, 1] }),
  };
  const r = blockRats(lots, "me", 290, 330);
  test("the building's own inspections", () => {
    expect(r.here).toMatchObject({ inspections: 2, rats: 0, lastRats: -1, last: 300 });
  });
  test("other lots with rats first, then nearest; only the window counts", () => {
    expect(r.rows.map((x) => x.bbl)).toEqual(["rats", "near"]);
    expect(r.rows[0]).toMatchObject({ inspections: 3, rats: 2, lastRats: 320 });
    expect(Math.round(r.rows[1]!.m!)).toBe(22);
  });
  test("counts lots inspected and lots with rats, the building included", () => {
    expect(r).toMatchObject({ lots: 5, inspected: 3, withRats: 1 });
  });
});

test("ratQuestion: rats, mice and rodents, not restaurant pests", () => {
  expect(ratQuestion("Are there rats on this street?")).toBe(true);
  expect(ratQuestion("mice in this building")).toBe(true);
  expect(ratQuestion("restaurants with rats near me")).toBe(false);
});
