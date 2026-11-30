import { expect, test } from "bun:test";
import { noStationLine } from "../src/features/place/EventTypical";

test("an area with no station inside names the nearest one and the walk (QA-263)", () => {
  const line = noStationLine(
    "Stuyvesant Town-Peter Cooper Village",
    [-73.977, 40.732],
    [
      ["L06", "1 Av", "L", -73.9819, 40.7307, [], [], "L"],
      ["635", "14 St-Union Sq", "4 5 6 L N Q R W", -73.9903, 40.7347, [], [], "4 5 6"],
    ],
  );
  expect(line).toContain("No station sits inside Stuyvesant Town-Peter Cooper Village's boundary");
  expect(line).toContain("1 Av (L)");
  expect(line).toMatch(/about a \d+-minute walk/);
  expect(noStationLine("Nowhere", [0, 0], [])).toBeNull();
});
