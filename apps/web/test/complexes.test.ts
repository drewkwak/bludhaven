import { expect, test } from "bun:test";
import { buildingNamed } from "../src/lib/buildingByName";
import { indexNames, type PlaceName } from "../src/lib/namedPlaces";

const P = (n: string, b: string, k = "residential"): PlaceName => ({ n, k, x: 0, y: 0, b, s: "test" });
// As the city's name files have them: an office lot and a management office, not the homes.
const index = indexNames([P("1 Lefrak City Plaza", "4019180001"), P("Starrett City Management", "3044520135")]);

test("complexes known by a name the city files don't carry open their building (Lefrak City, Spring Creek Towers)", () => {
  expect(buildingNamed("Lefrak City", index, [])?.bbl).toBe("4019180070");
  expect(buildingNamed("spring creek towers", index, [])?.bbl).toBe("3044520001");
  expect(buildingNamed("Starrett City", index, [])?.bbl).toBe("3044520001");
  expect(buildingNamed("Lefrak Cty", index, [])?.bbl).toBe("4019180070");
  expect(buildingNamed("Spring Creek", index, [])).toBeUndefined();
});
