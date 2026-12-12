import { expect, test } from "bun:test";
import { layersOverAreas } from "../src/overlays";

test("the layers drawn over the areas are found, in order, without the areas' own", () => {
  const order = [
    "land",
    "roads",
    "tf",
    "tx",
    "p-wm",
    "p-tc",
    "p-nd",
    "edges",
    "hx",
    "hx-sel",
    "hx-hov",
    "dt",
    "hov",
    "hl",
    "selg",
    "sel",
    "bl",
    "names",
  ];
  expect(layersOverAreas(order)).toEqual(["hx", "hx-sel", "hx-hov", "dt"]);
});

test("nothing to keep when the areas are not on the map", () => {
  expect(layersOverAreas(["land", "roads", "bl"])).toEqual([]);
});
