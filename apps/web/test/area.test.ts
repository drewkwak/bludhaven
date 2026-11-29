import { expect, test } from "bun:test";
import { perKm2 } from "../src/lib/area";

test("per km² of land, small places left out", () => {
  expect(perKm2([{ id: "a", v: 100 }, { id: "b", v: 5 }, { id: "c", v: 9 }], { a: [2, 0.5, 0.25], b: [0.1, 0, 0] })).toEqual([{ id: "a", v: 50 }]);
});
