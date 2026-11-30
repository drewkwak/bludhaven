import { expect, test } from "bun:test";
import { pointOf, premiseOf } from "../src/sets/crimepoints";

test("NYPD's premise names read as words", () => {
  expect(premiseOf("RESIDENCE - APT. HOUSE")).toBe("Residence, apartment house");
  expect(premiseOf("STREET")).toBe("Street");
  expect(premiseOf("(null)")).toBeNull();
  expect(premiseOf("")).toBeNull();
});

test("a point NYPD placed in the city on a day since 2020, and nothing finer than its own", () => {
  expect(
    pointOf({ lon: "-73.985712345", lat: "40.748412345", day: "2024-03-04T00:00:00.000", premise: "STREET" }),
  ).toEqual({
    lon: -73.98571,
    lat: 40.74841,
    day: "2024-03-04",
    premise: "Street",
  });
  // No location, outside the city, before 2020, or no date: dropped, never guessed.
  expect(pointOf({ lon: "", lat: "", day: "2024-03-04T00:00:00.000" })).toBeNull();
  expect(pointOf({ lon: "-118.24", lat: "34.05", day: "2024-03-04T00:00:00.000" })).toBeNull();
  expect(pointOf({ lon: "-73.98", lat: "40.75", day: "2019-12-31T00:00:00.000" })).toBeNull();
  expect(pointOf({ lon: "-73.98", lat: "40.75", day: "" })).toBeNull();
});
