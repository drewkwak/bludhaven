import { expect, test } from "bun:test";
import { recordOf, RECORD_LANES } from "../src/features/dossier/lotRecords";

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
