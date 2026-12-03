import { expect, test } from "bun:test";
import {
  decodeRing,
  encodeRing,
  floodCellCorner,
  floodCellOf,
  floodCellsIn,
  FLOOD_STEP,
} from "@bludhaven/schema/floodmap";
import { encodeGeometry, ringArea } from "../src/sets/floodmap";

test("a point's cell holds it, and the cells of a box cover its corners", () => {
  const [cx, cy] = floodCellOf(-73.9772, 40.7313);
  const [w, s] = floodCellCorner(cx, cy);
  expect(-73.9772).toBeGreaterThanOrEqual(w);
  expect(-73.9772).toBeLessThan(w + 0.01);
  expect(40.7313).toBeGreaterThanOrEqual(s);
  const keys = floodCellsIn(-73.99, 40.72, -73.97, 40.74);
  expect(keys).toContain(`${cx}_${cy}`);
  expect(keys.length).toBeGreaterThanOrEqual(4);
  expect(keys.length).toBeLessThanOrEqual(9);
});

test("rings round to a meter and come back as the same points", () => {
  const corner = floodCellCorner(...floodCellOf(-73.975, 40.735));
  const ring: [number, number][] = [
    [corner[0] + 0.001, corner[1] + 0.002],
    [corner[0] + 0.004, corner[1] + 0.002],
    [corner[0] + 0.004, corner[1] + 0.006],
  ];
  const back = decodeRing(encodeRing(ring, corner), corner);
  expect(back.length).toBe(3);
  back.forEach((p, i) => {
    expect(Math.abs(p[0] - ring[i]![0])).toBeLessThan(FLOOD_STEP);
    expect(Math.abs(p[1] - ring[i]![1])).toBeLessThan(FLOOD_STEP);
  });
});

test("points that round onto the one before are dropped", () => {
  const c: [number, number] = [-74, 40.7];
  expect(
    encodeRing(
      [
        [-74, 40.7],
        [-74 + 1e-7, 40.7],
        [-73.999, 40.7],
      ],
      c,
    ),
  ).toEqual([0, 0, 100, 0]);
});

test("outer rings come out counter-clockwise and holes clockwise, whatever the source's winding", () => {
  const c: [number, number] = [0, 0];
  const cw: [number, number][] = [
    [0, 0],
    [0, 0.001],
    [0.001, 0.001],
    [0.001, 0],
    [0, 0],
  ];
  const hole: [number, number][] = [
    [0.0002, 0.0002],
    [0.0008, 0.0002],
    [0.0008, 0.0008],
    [0.0002, 0.0008],
    [0.0002, 0.0002],
  ];
  const [poly] = encodeGeometry({ type: "Polygon", coordinates: [cw, hole] }, c);
  expect(poly!.length).toBe(2);
  expect(ringArea(decodeRing(poly![0]!, c))).toBeGreaterThan(0);
  expect(ringArea(decodeRing(poly![1]!, c))).toBeLessThan(0);
});

test("a ring that collapses under rounding is dropped, and a polygon without its outer ring with it", () => {
  const c: [number, number] = [0, 0];
  const tiny: [number, number][] = [
    [0, 0],
    [1e-7, 0],
    [1e-7, 1e-7],
    [0, 0],
  ];
  expect(encodeGeometry({ type: "MultiPolygon", coordinates: [[tiny]] }, c)).toEqual([]);
  expect(encodeGeometry({ type: "Point", coordinates: [0, 0] }, c)).toEqual([]);
});

test("a collection's polygons are kept and its lines dropped", () => {
  const c: [number, number] = [0, 0];
  const sq: [number, number][] = [
    [0, 0],
    [0.001, 0],
    [0.001, 0.001],
    [0, 0.001],
    [0, 0],
  ];
  const got = encodeGeometry(
    {
      type: "GeometryCollection",
      geometries: [
        {
          type: "LineString",
          coordinates: [
            [0, 0],
            [1, 1],
          ],
        },
        { type: "Polygon", coordinates: [sq] },
      ],
    },
    c,
  );
  expect(got.length).toBe(1);
});
