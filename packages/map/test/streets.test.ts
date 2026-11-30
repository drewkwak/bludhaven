import { describe, expect, test } from "bun:test";
import { crossStreets, streetLine } from "../src/streets";

// A small grid near 40.69 N: two avenues running north, two streets running east.
const lat = 40.69;
const dLat = 0.0009; // about 100 m
const dLon = 0.0024; // about 200 m
const ave = (name: string, x: number) => ({
  name,
  lines: [
    [
      [x, lat - dLat],
      [x, lat + 2 * dLat],
    ] as [number, number][],
  ],
});
const st = (name: string, y: number) => ({
  name,
  lines: [
    [
      [-73.93 - dLon, y],
      [-73.93 + 2 * dLon, y],
    ] as [number, number][],
  ],
});
const roads = [
  ave("Wilson Avenue", -73.93),
  ave("Knickerbocker Avenue", -73.93 + dLon),
  st("Palmetto Street", lat),
  st("Gates Avenue", lat + dLat),
];

describe("crossStreets", () => {
  test("a point by a corner names its street and the cross street", () => {
    expect(crossStreets([-73.93 + 0.0001, lat + 0.0001], roads)).toEqual(["Wilson Avenue", "Palmetto Street"]);
  });
  test("mid-block, the cross street is a corner street, never the parallel avenue", () => {
    const s = crossStreets([-73.93 + 0.0002, lat + dLat * 0.3], roads);
    expect(s[0]).toBe("Wilson Avenue");
    expect(s[1]).toBe("Palmetto Street");
  });
  test("a split street counts once, whatever its case", () => {
    const split = [
      ...roads,
      {
        name: "wilson avenue",
        lines: [
          [
            [-73.93, lat + 2 * dLat],
            [-73.93, lat + 3 * dLat],
          ] as [number, number][],
        ],
      },
    ];
    expect(crossStreets([-73.93 + 0.0001, lat + 0.0001], split)).toEqual(["Wilson Avenue", "Palmetto Street"]);
  });
  test("nothing named nearby gives nothing", () => {
    expect(crossStreets([-73.8, 40.6], roads)).toEqual([]);
  });
  test("the card line", () => {
    expect(streetLine(["Wilson Avenue", "Palmetto Street"])).toBe("Wilson Avenue at Palmetto Street");
    expect(streetLine(["Wilson Avenue"])).toBe("Near Wilson Avenue");
    expect(streetLine([])).toBe("");
  });
});
