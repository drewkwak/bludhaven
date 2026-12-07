import { describe, expect, test } from "bun:test";
import type { Places } from "../src/lib/data";
import { frameBox } from "../src/lib/chainBox";

const places: Pick<Places, "bbox"> = {
  bbox: { "nta:A": [-74, 40.6, -73.9, 40.7], "nta:B": [-73.8, 40.8, -73.7, 40.9] },
};
const scope: [number, number, number, number] = [-74.3, 40.5, -73.7, 40.9];

describe("the box a stack frames", () => {
  test("the matches together, never the whole scope (QA-501)", () => {
    expect(frameBox(scope, places, ["nta:A", "nta:B"])).toEqual([-74, 40.6, -73.7, 40.9]);
  });
  test("one area picked (QA-500)", () => {
    expect(frameBox(scope, places, ["nta:A"])).toEqual([-74, 40.6, -73.9, 40.7]);
  });
  test("areas with no box on file keep the scope", () => {
    expect(frameBox(scope, places, ["tract:1"])).toEqual(scope);
    expect(frameBox(scope, places, [])).toEqual(scope);
  });
});
