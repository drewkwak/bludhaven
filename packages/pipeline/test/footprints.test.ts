import { expect, test } from "bun:test";
import { decodeRing } from "@bludhaven/schema/footprints";
import { area2, footRows } from "../src/sets/footprints";

// 475 Tompkins Avenue's outline, clockwise as some rows arrive, with a closing vertex.
const lot = [
  [-73.94342, 40.68115],
  [-73.94335, 40.68115],
  [-73.94335, 40.68127],
  [-73.94342, 40.68127],
  [-73.94342, 40.68115],
].reverse();
const row = (o: Record<string, unknown>) => ({
  geom: { type: "MultiPolygon", coordinates: [[lot]] },
  bbl: "3018520001",
  base: "3018520001",
  height: "43",
  ground: "70",
  code: "2100",
  ...o,
});

test("a building becomes one cell row: PLUTO BBL, heights in dm, the outside counter-clockwise", () => {
  const out = footRows(row({}))!;
  expect(out).toHaveLength(1);
  const [bbl, roof, ground, rings] = out[0]!.row;
  expect([bbl, roof, ground]).toEqual(["3018520001", 131, 213]);
  const ring = decodeRing(rings[0]!, out[0]!.cell);
  expect(ring).toHaveLength(4);
  expect(area2(ring)).toBeGreaterThan(0);
});

test("skybridges, cantilevers and outlines without a height are left out", () => {
  expect(footRows(row({ code: "2110" }))).toBeNull();
  expect(footRows(row({ code: "1006" }))).toBeNull();
  expect(footRows(row({ height: "" }))).toBeNull();
  expect(footRows(row({ height: "0" }))).toBeNull();
});

test("the base BBL stands in when PLUTO's is missing; placeholder BBLs are dropped", () => {
  expect(footRows(row({ bbl: null, base: "3018520001.00000000" }))![0]!.row[0]).toBe("3018520001");
  expect(footRows(row({ bbl: "3000000000", base: null }))![0]!.row[0]).toBeNull();
});

test("a merged one-dataset upload leaves the shared pointers and other datasets' control files alone", async () => {
  const { mergeKey } = await import("../src/publish/sync");
  expect(mergeKey("pub/footprints/ab12cd34/cells/1_2.json", "footprints")).toBe(true);
  expect(mergeKey("pub/manifests/footprints/v1.json", "footprints")).toBe(true);
  expect(mergeKey("control/footprints.json", "footprints")).toBe(true);
  for (const k of ["pub/manifest.json", "pub/changelog.json", "pub/releases.json", "control/buildings.json"])
    expect(mergeKey(k, "footprints")).toBe(false);
});
