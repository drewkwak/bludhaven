import { expect, test } from "bun:test";
import type { Lot } from "@bludhaven/schema/building";
import { blockWork, metres } from "../src/lib/blockWork";

const lot = (a: string, lat: number, e: Lot["e"]): Lot => ({ a, z: null, t: null, u: 4, ut: 4, y: null, f: null, c: null, lu: null, lon: -73.94, lat, e });

test("a block's lots with filings or permits in the window, the building's own apart, nearest first", () => {
  const lots = {
    "3000010001": lot("1 A ST", 40.68, { permits: [300, 1] }),
    "3000010002": lot("3 A ST", 40.6801, { filings: [298, 2, 310, 1], permits: [305, 1] }),
    "3000010003": lot("9 A ST", 40.6806, { permits: [250, 4] }),
    "3000010004": lot("5 A ST", 40.6803, { filings: [301, 1] }),
  };
  const w = blockWork(lots, "3000010001", 290, 313);
  expect(w.here?.permits).toBe(1);
  expect(w.rows.map((r) => r.bbl)).toEqual(["3000010002", "3000010004"]);
  expect(w.rows[0]).toMatchObject({ filings: 3, permits: 1, last: 310 });
  expect(Math.round(w.rows[0]!.m!)).toBe(11);
});

test("metres needs both points", () => {
  expect(metres({ lon: null, lat: 1 }, { lon: 1, lat: 1 })).toBeNull();
});
