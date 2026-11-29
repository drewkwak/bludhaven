import { expect, test } from "bun:test";
import { decodeRing, footCellOf, footXY, encodeRing, type FootCell } from "@bludhaven/schema/footprints";
import { area2 } from "../src/sets/footprints";
import { baseJob, believable, bisPlan, lotRing, nowPlan, planRow, standing } from "../src/sets/planned";

const TODAY = "2026-11-29";
// 918 Atlantic Avenue, Brooklyn: a 16-story new building, permitted in August 2026.
const now = (o: Record<string, unknown>) => ({
  job: "B01249710-I1",
  type: "New Building",
  status: "Permit Entire",
  borough: "BROOKLYN",
  block: "1124",
  lot: "4",
  house: "918",
  street: "ATLANTIC AVENUE",
  height: "184",
  stories: "16",
  approved: "2026-07-09T00:00:00.000",
  permitted: "2026-08-28T00:00:00.000",
  ...o,
});

test("a permitted DOB NOW new building is planned: its base job, lot, height in metres", () => {
  const p = nowPlan(now({}), TODAY)!;
  expect(p).toMatchObject({
    job: "B01249710",
    bbl: "3011240004",
    stories: 16,
    status: "permitted",
    since: "2026-08-28",
    address: "918 ATLANTIC AVENUE",
  });
  expect(p.heightM).toBeCloseTo(56.08, 1);
});

test("approved without a permit is 'approved'; later filings, sign-offs and finished jobs are not planned", () => {
  expect(nowPlan(now({ status: "Approved", permitted: null }), TODAY)).toMatchObject({
    status: "approved",
    since: "2026-07-09",
  });
  expect(nowPlan(now({ job: "B01249710-S1" }), TODAY)).toBeNull();
  expect(nowPlan(now({ signoff: "2026-10-01T00:00:00.000" }), TODAY)).toBeNull();
  expect(nowPlan(now({ status: "LOC Issued", permitted: null }), TODAY)).toBeNull();
  expect(nowPlan(now({ status: "CO Issued" }), TODAY)).toBeNull();
  expect(nowPlan(now({ type: "Alteration" }), TODAY)).toBeNull();
});

test("stale jobs are dropped: approved over five years, permitted over eight", () => {
  expect(nowPlan(now({ status: "Approved", permitted: null, approved: "2021-11-01T00:00:00.000" }), TODAY)).toBeNull();
  expect(
    nowPlan(now({ status: "Approved", permitted: null, approved: "2022-01-01T00:00:00.000" }), TODAY),
  ).not.toBeNull();
  expect(nowPlan(now({ permitted: "2018-01-01T00:00:00.000" }), TODAY)).toBeNull();
});

test("typing slips are dropped: too low, or not a believable height per story", () => {
  expect(believable(56, 16)).toBe(true);
  expect(believable(9, 3)).toBe(false);
  expect(believable(56, 2)).toBe(false);
  expect(believable(30, 20)).toBe(false);
  expect(nowPlan(now({ height: "1840" }), TODAY)).toBeNull();
});

test("BIS: document 01 of an NB job; P approved, R permitted, X never", () => {
  const bis = (o: Record<string, unknown>) => ({
    job: "321234567",
    doc: "01",
    type: "NB",
    status: "R",
    borough: "3",
    block: "5105",
    lot: "14",
    height: "179",
    stories: "17",
    approved: "02/20/2024",
    permitted: "03/01/2024",
    ...o,
  });
  expect(bisPlan(bis({}), TODAY)).toMatchObject({
    job: "321234567",
    bbl: "3051050014",
    status: "permitted",
    since: "2024-03-01",
  });
  expect(bisPlan(bis({ status: "P" }), TODAY)).toMatchObject({ status: "approved", since: "2024-02-20" });
  expect(bisPlan(bis({ status: "X" }), TODAY)).toBeNull();
  expect(bisPlan(bis({ doc: "02" }), TODAY)).toBeNull();
});

test("job numbers compare without DOB NOW's filing suffix", () => {
  expect(baseJob("b01249710-i1")).toBe("B01249710");
  expect(baseJob("321234567")).toBe("321234567");
});

const square = (lon: number, lat: number, d = 0.0002) => [
  [lon, lat],
  [lon, lat + d],
  [lon + d, lat + d],
  [lon + d, lat],
  [lon, lat],
];

test("a lot outline becomes its largest ring, counter-clockwise, stored against its first vertex's cell", () => {
  const ring = lotRing({
    type: "MultiPolygon",
    coordinates: [[square(-73.964, 40.6807, 0.00001)], [square(-73.964, 40.68, 0.0002)]],
  })!;
  expect(area2(ring)).toBeGreaterThan(0);
  expect(Math.abs(area2(ring)) / 2).toBeGreaterThan(300);
  const p = nowPlan(now({}), TODAY)!;
  const out = planRow(p, ring)!;
  const [job, bbl, h, st, status, since, , cell, rings] = out.row;
  expect([job, bbl, h, st, status, since]).toEqual(["B01249710", "3011240004", 561, 16, "permitted", "2026-08-28"]);
  expect(cell).toEqual(footCellOf(ring[0]![0], ring[0]![1]));
  expect(decodeRing(rings[0]!, cell)).toHaveLength(4);
});

test("a lot already standing near the planned height is taken as built", () => {
  const ring = lotRing({ type: "Polygon", coordinates: [square(-73.964, 40.68)] })!;
  const c = footCellOf(ring[0]![0], ring[0]![1]);
  const inner = square(-73.96395, 40.68005, 0.0001).map(([lo, la]) => footXY(lo!, la!));
  const cell: FootCell = { v: 1, c, b: [[null, 500, 0, [encodeRing(inner, c)]]] };
  expect(standing([cell], "3011240004", ring)).toBeCloseTo(50, 5);
  expect(standing([{ ...cell, b: [["3011240004", 120, 0, [encodeRing(inner, c)]]] }], "3011240004", ring)).toBeCloseTo(
    12,
    5,
  );
  expect(
    standing(
      [cell],
      "3011240004",
      ring.map(([x, y]) => [x + 500, y] as [number, number]),
    ),
  ).toBe(0);
});
