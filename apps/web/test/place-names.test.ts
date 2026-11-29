import { expect, test } from "bun:test";
import { groupPlaces, placeList } from "../src/lib/placeNames";

test("a place split in parts reads as one place; different places compare (QA-93)", () => {
  expect(placeList(["Bushwick (West)", "Bushwick (East)"])).toBe("Bushwick");
  expect(placeList(["Astoria", "Sunnyside"])).toBe("Astoria vs Sunnyside");
  expect(placeList(["Astoria"])).toBe("Astoria");
});

test("a comparison treats each named place as one, its parts together (QA-103)", () => {
  const nm: Record<string, string> = { BK0101: "Williamsburg", BK0401: "Bushwick (West)", BK0402: "Bushwick (East)" };
  const of = (id: string) => nm[id] ?? id;
  expect(placeList(["Williamsburg", "Bushwick (West)", "Bushwick (East)"])).toBe("Williamsburg vs Bushwick");
  expect(groupPlaces(["BK0101", "BK0401", "BK0402"], of)).toEqual([
    { name: "Williamsburg", ids: ["BK0101"] },
    { name: "Bushwick", ids: ["BK0401", "BK0402"] },
  ]);
  // Comparing the parts themselves keeps them apart.
  expect(groupPlaces(["BK0401", "BK0402"], of).map((g) => g.name)).toEqual(["Bushwick (West)", "Bushwick (East)"]);
});
