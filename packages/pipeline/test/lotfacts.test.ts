import { describe, expect, test } from "bun:test";
import { footCentre, stationsOf, type Entrance } from "../src/sets/lotfacts";

describe("lot facts: building centres for many-building lots (QA-207)", () => {
  test("the mean of the outer ring's corners, the closing corner once", () => {
    const sq = [
      [
        [0, 0],
        [2, 0],
        [2, 2],
        [0, 2],
        [0, 0],
      ],
    ];
    expect(footCentre({ type: "Polygon", coordinates: sq })).toEqual([1, 1]);
    expect(
      footCentre({
        type: "MultiPolygon",
        coordinates: [
          sq,
          [
            [
              [10, 10],
              [11, 10],
              [11, 11],
              [10, 10],
            ],
          ],
        ],
      }),
    ).toEqual([1, 1]);
  });
  test("nothing for a missing or empty outline", () => {
    expect(footCentre(null)).toBeNull();
    expect(footCentre({ type: "Point", coordinates: [1, 2] })).toBeNull();
    expect(footCentre({ type: "Polygon", coordinates: [] })).toBeNull();
  });
});

describe("lot facts: subway stations from their entrances", () => {
  const e = (stop: string | null, complex: string, name: string, routes: string, lon: number, lat: number): Entrance => ({ stop, complex, name, routes, lon, lat });
  // As the source files them: one Herald Sq stair under Union Sq's complex, Union Sq stairs under Herald Sq's.
  const ents = [
    e("R17", "602", "34 St-Herald Sq", "B D F M N Q R W", -73.98850, 40.74855),
    e("R20", "602", "14 St-Union Sq", "4 5 6 L N Q R W", -73.99030, 40.73460),
    e("R20", "607", "14 St-Union Sq", "4 5 6 L N Q R W", -73.98990, 40.73560),
    e("R17", "607", "34 St-Herald Sq", "B D F M N Q R W", -73.98800, 40.74900),
    e("R17", "607", "34 St-Herald Square", "B D F M N Q R W", -73.98880, 40.74885),
  ];
  test("each entrance counts for the stop it enters, not the complex it is filed under", () => {
    const { stations, keyOf, stray } = stationsOf(ents);
    expect(stations.R17![0]).toBe("34 St-Herald Sq");
    expect(stations.R17![1]).not.toMatch(/\b[456L]\b/);
    expect(stations.R20![0]).toBe("14 St-Union Sq");
    expect(keyOf(ents[1]!)).toBe("R20");
    expect(stray).toEqual([]);
  });
  test("an entrance with no stop id falls back to its complex", () => {
    expect(stationsOf([e(null, "611", "Times Sq-42 St", "1 2 3", -73.987, 40.755)]).stations.c611).toBeDefined();
  });
  test("an entrance a kilometre from its stop's others is left out and named", () => {
    const mixed = [
      e("R17", "607", "34 St-Herald Sq", "B D F M", -73.988, 40.749),
      e("R17", "607", "34 St-Herald Sq", "B D F M", -73.9882, 40.7488),
      e("R17", "607", "14 St-Union Sq", "4 5 6 L", -73.99, 40.7346),
    ];
    const { stations, kept, stray } = stationsOf(mixed);
    expect(stations.R17).toEqual(["34 St-Herald Sq", "B D F M", -73.9881, 40.7489]);
    expect(kept).toHaveLength(2);
    expect(stray[0]).toMatch(/^R17 14 St-Union Sq \(\d+ m off\)/);
  });
});
