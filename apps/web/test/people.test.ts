import { expect, test } from "bun:test";
import { ACS_FIELD_NAMES } from "@bludhaven/schema";
import { sharesOf } from "../src/lib/people";

const fields = [...ACS_FIELD_NAMES];
// population … median income (8 fields), then hispanic, white, black, asian, aian, nhpi, other, two or more.
const row = (race: number[]) => [...Array(16).fill(null), ...race.flatMap((e) => [e, 10])];

test("each group's share of the place and of the city, the small groups as one row", () => {
  const city = row([300, 300, 200, 150, 5, 5, 10, 30]);
  const got = sharesOf({ fields, city: { nyc: city } }, row([500, 100, 300, 50, 0, 0, 10, 40]))!;
  expect(got.total).toBe(1000);
  expect(got.rows.map((r) => [r.label, Math.round(r.pct)])).toEqual([
    ["Hispanic or Latino", 50],
    ["White", 10],
    ["Black", 30],
    ["Asian", 5],
    ["Two or more, or another race", 5],
  ]);
  expect(Math.round(got.rows[0]!.city!)).toBe(30);
});

test("a set without the race fields, or a place with no one, shows nothing", () => {
  const old = fields.slice(0, 8);
  expect(sharesOf({ fields: old, city: { nyc: [] } }, [1000, 10])).toBeUndefined();
  expect(
    sharesOf({ fields, city: { nyc: row([1, 1, 1, 1, 1, 1, 1, 1]) } }, row([0, 0, 0, 0, 0, 0, 0, 0])),
  ).toBeUndefined();
});
