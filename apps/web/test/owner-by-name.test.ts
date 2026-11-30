// "Who is the landlord of Stuyvesant Town" (QA-210): a building asked by its name.
import { afterEach, expect, test } from "bun:test";
import { ownerOfName } from "../src/lib/addresses";
import { bblOfName } from "../src/lib/askLocal";

const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});

test("the name in an owner question", () => {
  expect(ownerOfName("who is the landlord of Stuyvesant Town")).toBe("Stuyvesant Town");
  expect(ownerOfName("Who owns the Empire State Building?")).toBe("Empire State Building");
  for (const q of [
    "who owns it",
    "who owns 1 Broadway",
    "who owns the most buildings in Bushwick",
    "who runs this building",
  ])
    expect(ownerOfName(q)).toBeUndefined();
});

const venue = (label: string, bbl: string) => ({
  geometry: { coordinates: [0, 0] },
  properties: { label, addendum: { pad: { bbl } } },
});
test("a building by its name only when the city's geocoder knows a place by exactly that name", async () => {
  globalThis.fetch = (async () =>
    Response.json({
      features: [venue("STUYVESANT TOWN, New York, NY, USA", "1009720001")],
    })) as unknown as typeof fetch;
  expect(await bblOfName("Stuyvesant Town")).toBe("1009720001");
  globalThis.fetch = (async () =>
    Response.json({
      features: [venue("PARKCHESTER SCHOOL, Bronx, NY, USA", "2039460007")],
    })) as unknown as typeof fetch;
  expect(await bblOfName("Parkchester")).toBeUndefined();
});
