import { describe, expect, test } from "bun:test";
import { footCentre } from "../src/sets/lotfacts";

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
