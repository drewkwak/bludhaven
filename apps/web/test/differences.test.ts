import { expect, test } from "bun:test";
import { differences } from "../src/lib/differences";
import type { RankCell } from "../src/lib/profile";

const c = (pc: number, pr: number | null = null): RankCell => [
  pc,
  pr,
  0,
  null,
  0,
];
test("largest gaps first, rate percentile over count, small gaps and missing datasets left out", () => {
  const a = {
    noise: c(90, 95),
    rats: c(50),
    permits: c(10),
    only: c(99),
    archived: c(100),
  };
  const b = { noise: c(40, 20), rats: c(45), permits: c(80), archived: c(0) };
  const out = differences([a, b], (ds) => ds !== "archived");
  expect(out.map((d) => d.ds)).toEqual(["noise", "permits"]);
  expect(out[0]).toEqual({ ds: "noise", pcts: [95, 20], gap: 75, hi: 0 });
  expect(out[1]!.hi).toBe(1);
});
