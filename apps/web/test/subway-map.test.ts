import { describe, expect, test } from "bun:test";
import { subwayFeatures, subwayHash, nearestStation } from "../src/lib/subwayMap";

describe("subway map layer", () => {
  test("lines take their group's color; express folds in; stations keep their index", () => {
    const f = subwayFeatures(
      {
        v: 1,
        lines: {
          "6": [
            [
              [-73.99, 40.7],
              [-73.99, 40.72],
            ],
          ],
          L: [
            [
              [-73.98, 40.73],
              [-73.95, 40.72],
            ],
          ],
        },
        stations: [["602", "14 St-Union Sq", "4 5 6 L", -73.99, 40.73, ["635"], [["Uptown", "Downtown"]], "4 6"]],
      },
      { four: "#009952", l: "#a7a9ac" },
    );
    const six = f.lines.features.find((x) => x.properties.route === "6")!;
    expect(six.properties.group).toBe("four");
    expect(six.properties.c).toMatch(/^#[0-9a-f]{6}$/);
    // Gray L under the green 6 at a shared point: lighter groups draw first.
    expect(f.lines.features[0]!.properties.route).toBe("L");
    expect(f.stations.features[0]!.id).toBe(0);
  });
  test("a building's link names the station and where the walk starts", () => {
    expect(subwayHash("#st=602&from=-73.9965,40.7445")).toEqual({ st: "602", from: [-73.9965, 40.7445] });
    expect(subwayHash("#st=602&from=bad")).toEqual({ st: "602", from: undefined });
    expect(subwayHash("")).toEqual({ st: undefined, from: undefined });
  });
});

test("LINE_HEX matches the line tokens", async () => {
  const src = await Bun.file(new URL("../../../packages/ui/src/tokens/lines.stylex.ts", import.meta.url)).text();
  const hex = src.slice(src.indexOf("LINE_HEX"));
  const LINE_HEX = Object.fromEntries([...hex.matchAll(/(\w+): "(#[0-9a-f]{6})"/g)].map((m) => [m[1], m[2]]));
  expect(Object.keys(LINE_HEX).length).toBe(11);
  for (const [k, v] of Object.entries(LINE_HEX)) expect(src).toContain(`${k}: "${v}"`);
  const vars = src.slice(0, src.indexOf("LINE_HEX"));
  for (const [k, v] of Object.entries(LINE_HEX)) expect(vars).toContain(`${k}: "${v}"`);
});

test("a building's link carries its walk in minutes", () => {
  expect(subwayHash("#st=602&from=-73.99,40.75&walk=4").walk).toBe(4);
  expect(subwayHash("#st=602&from=-73.99,40.75").walk).toBeUndefined();
  expect(subwayHash("#st=602&walk=nope").walk).toBeUndefined();
});

test("nearestStation gives the closest complex and the walk", () => {
  const n = nearestStation(
    [-73.977, 40.732],
    [
      ["L06", "1 Av", "L", -73.9819, 40.7307, [], [], "L"],
      ["635", "14 St-Union Sq", "4 5 6 L N Q R W", -73.9903, 40.7347, [], [], "4 5 6"],
    ],
  );
  expect(n?.id).toBe("L06");
  expect(n!.walk).toBeGreaterThan(0);
  expect(nearestStation([0, 0], [])).toBeNull();
});
