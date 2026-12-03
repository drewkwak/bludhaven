// A building named inside a question is that building, the way its address would be.
import { expect, test } from "bun:test";
import { buildingIn } from "../src/lib/buildingByName";
import { indexNames, type PlaceName } from "../src/lib/namedPlaces";

const p = (n: string, k: string, b: string | null, extra: Partial<PlaceName> = {}): PlaceName => ({
  n,
  k,
  x: 0,
  y: 0,
  s: "poi",
  ...(b ? { b } : {}),
  ...extra,
});
const index = indexNames([
  p("Empire State Building", "landmark", "1008350041"),
  p("Chrysler Building", "landmark", "1012970023"),
  p("Stuyvesant Town", "residential", null, { lots: ["1009720001"], a: ["Stuy Town"] }),
  p("Barclays Center", "place", "3011180001"),
  p("Up the Ladder", "place", "4090510037"),
  p("Bushwick Houses", "residential", null, { lots: ["3031290001"] }),
]);
const ntas = ["Harlem (North)", "Bushwick (West)", "Stuyvesant Town-Peter Cooper Village"];

test("a name inside a question is that building, with the question's other words", () => {
  expect(buildingIn("what did the Empire State Building look like in 1924", index, ntas)).toMatchObject({
    bbl: "1008350041",
    rest: "what did look like in 1924",
  });
  expect(buildingIn("when was the chrysler building built?", index, ntas)?.bbl).toBe("1012970023");
  expect(buildingIn("is Stuy Town rent stabilized", index, ntas)?.name).toBe("Stuyvesant Town");
  expect(buildingIn("Barclays Center violations", index, ntas)?.bbl).toBe("3011180001");
  // One word stands for a name only as typed with a capital.
  expect(buildingIn("what did Barclays look like", index, ntas)?.bbl).toBe("3011180001");
});

test("never the area around a name, a neighborhood, or a question's own words", () => {
  expect(buildingIn("rent near Barclays Center", index, ntas)).toBeUndefined();
  expect(buildingIn("is it safe around the Empire State Building", index, ntas)).toBeUndefined();
  expect(buildingIn("rats in Bushwick", index, ntas)).toBeUndefined();
  // "Up the" starts a name, but a question's words are never read as the start of one.
  expect(buildingIn("going up the crime in harlem", index, ntas)).toBeUndefined();
});
