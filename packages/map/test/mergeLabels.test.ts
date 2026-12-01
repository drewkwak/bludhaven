import { expect, test } from "bun:test";
import { mergeLabels } from "../src/labels";

test("a name split across two parts gets one label at their middle", () => {
  const out = mergeLabels([
    [0, "Bushwick", -73.92, 40.7],
    [0, "Bushwick", -73.9, 40.69],
    [1, "BROOKLYN", -73.95, 40.65],
    [0, "Clinton Hill", -73.96, 40.69],
  ]);
  expect(out.length).toBe(3);
  const b = out.find((l) => l[1] === "Bushwick")!;
  expect(b[2]).toBeCloseTo(-73.91);
  expect(b[3]).toBeCloseTo(40.695);
});
