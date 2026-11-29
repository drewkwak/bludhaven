import { expect, test } from "bun:test";
import { mergeLots, recordOf, RECORD_LANES } from "../src/features/dossier/lotRecords";

test("a published row reads as a named record", () => {
  expect(recordOf(["2026-04-14", "171234", "C", "Provide heat", "Open", "1", null])).toEqual({
    date: "2026-04-14",
    id: "171234",
    type: "C",
    detail: "Provide heat",
    status: "Open",
    apt: "1",
    amount: null,
  });
  expect(RECORD_LANES.has("hpdcomp") && !RECORD_LANES.has("311")).toBe(true);
});

test("v2 layers merge: newest first across past and now, cut to per_lane, totals added", () => {
  const past = {
    records: {
      hpdviol: [
        ["2025-03-01", "2", "B", null, null, null, null],
        ["2024-01-01", "1", "A", null, null, null, null],
      ] as never,
    },
    total: { hpdviol: 10 },
  };
  const now = {
    records: {
      hpdviol: [["2026-05-05", "9", "C", null, null, null, null]] as never,
      sales: [["2026-02-01", null, null, null, null, null, 1e6]] as never,
    },
    total: { hpdviol: 1, sales: 1 },
  };
  const m = mergeLots([past, now], 2);
  expect(m.records.hpdviol!.map((r) => r[1])).toEqual(["9", "2"]);
  expect(m.total).toEqual({ hpdviol: 11, sales: 1 });
});
