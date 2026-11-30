import { expect, test } from "bun:test";
import type { AcsSet } from "@bludhaven/schema";
import { ntaCounts, typicalLine } from "../src/features/place/EventTypical";

// Twenty neighborhoods of 1,000 homes each; MN0601 is the one asked about.
const ids = Array.from({ length: 20 }, (_, i) => `MN06${String(i + 1).padStart(2, "0")}`);
const acs = {
  fields: ["population", "housing_units"],
  tract: {},
  nta: Object.fromEntries(ids.map((id) => [id, [2000, 50, 1000, 20]])),
  zip: {},
  city: { nyc: [8000000, 0, 3500000, 0] },
} as unknown as AcsSet;

test("QA-232: a neighborhood's count says whether it is common, per 1,000 homes against the typical neighborhood", () => {
  const by = new Map(ids.map((id, i) => [id, i === 0 ? 241 : 100]));
  const line = typicalLine(acs, by, ["MN0601"], "homes", "heat/hot water");
  expect(line).toBe(
    "Is that a lot? About 2.4 times the typical neighborhood's rate of heat/hot water: 241 per 1,000 homes here against 100 for the typical neighborhood, the highest of 20 neighborhoods.",
  );
  const low = typicalLine(
    acs,
    new Map(ids.map((id, i) => [id, i === 0 ? 30 : 100 + i])),
    ["MN0601"],
    "homes",
    "heat/hot water",
  );
  expect(low).toContain("Under half the typical neighborhood's rate");
});

test("too few people for a rate: the count against the typical neighborhood's count", () => {
  const small = { ...acs, nta: { ...acs.nta, MN0601: [100, 10, 40, 5] } } as unknown as AcsSet;
  const by = new Map(ids.map((id, i) => [id, i === 0 ? 150 : 100]));
  expect(typicalLine(small, by, ["MN0601"], "homes", "heat/hot water")).toBe(
    "Is that a lot? The typical neighborhood had 100, so this is more than any other neighborhood (compared by count, since a rate per resident would mislead here).",
  );
});

test("tract counts are summed into their neighborhoods", () => {
  const by = ntaCounts(
    {
      level: "tract",
      frame: { ids: ["t1", "t2", "t3"], areas: [{ value: 5 }, { value: 7 }, { value: null }] },
    } as never,
    { tract: { t1: ["Tract 1", "MN0601"], t2: ["Tract 2", "MN0601"], t3: ["Tract 3", "MN0602"] } } as never,
  );
  expect([...by]).toEqual([["MN0601", 12]]);
});
