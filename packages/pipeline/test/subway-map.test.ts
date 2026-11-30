import { describe, expect, test } from "bun:test";
import { routeLines, simplify } from "../src/sets/subwayMap";

const shape = (id: string, pts: [number, number][]) =>
  pts.map(([lon, lat], i) => ({
    shape_id: id,
    shape_pt_sequence: String(i),
    shape_pt_lon: String(lon),
    shape_pt_lat: String(lat),
  }));

describe("subway map lines", () => {
  test("simplify drops points on a straight run", () => {
    const line: [number, number][] = [
      [0, 0],
      [50, 0.5],
      [100, 0],
      [100, 100],
    ];
    expect(simplify(line, 6)).toEqual([
      [0, 0],
      [100, 0],
      [100, 100],
    ]);
  });
  test("the other direction and short-turns aren't drawn twice; express folds into its line", () => {
    const main: [number, number][] = [
      [-73.99, 40.7],
      [-73.99, 40.72],
      [-73.99, 40.74],
    ];
    const feed = {
      calendar: [{ service_id: "Weekday", monday: "1" }],
      trips: [
        { route_id: "6", service_id: "Weekday", shape_id: "6N" },
        { route_id: "6", service_id: "Weekday", shape_id: "6S" },
        { route_id: "6X", service_id: "Weekday", shape_id: "6XN" },
        { route_id: "6", service_id: "Saturday", shape_id: "6W" },
      ],
      shapes: [
        ...shape("6N", main),
        ...shape("6S", [...main].reverse()),
        ...shape("6XN", [
          [-73.99, 40.74],
          [-73.95, 40.76],
        ]),
        ...shape("6W", [
          [-73.9, 40.6],
          [-73.8, 40.6],
        ]),
      ],
    };
    const r = routeLines(feed);
    expect(Object.keys(r)).toEqual(["6"]);
    // The northbound line, then only the express branch beyond it (joined at its first point).
    expect(r["6"]!.length).toBe(2);
    expect(r["6"]![1]![0]).toEqual([-73.99, 40.74]);
  });
});
