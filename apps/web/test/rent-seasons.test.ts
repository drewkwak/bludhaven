import { expect, test } from "bun:test";
import { seasonHeadline, seasonPlace, seasonQuestion, seasonRead } from "../src/lib/rentSeasons";
import { nightCall } from "../src/lib/nightNoise";
import { claimsLocal } from "../src/lib/askLocal";

test("questions about when rent is cheapest are season questions; ranks of places are not", () => {
  for (const q of [
    "when's the cheapest time to rent in Astoria?",
    "best month to sign a lease",
    "what's the cheapest month to rent an apartment in bushwick",
    "when do rents go down in queens",
    "are rents cheaper in winter?",
    "which month is cheapest to rent",
  ])
    expect([q, seasonQuestion(q)]).toEqual([q, true]);
  for (const q of [
    "cheapest neighborhoods to rent",
    "where is rent cheapest",
    "is bushwick expensive",
    "rent in astoria",
  ])
    expect([q, seasonQuestion(q)]).toEqual([q, false]);
  expect(claimsLocal("when's the cheapest time to rent in Astoria?")).toBe(true);
});

test("a city neighborhood name finds the study's neighborhood", () => {
  expect(seasonPlace(["Astoria (Central)"])?.name).toBe("Astoria");
  expect(seasonPlace(["Bedford-Stuyvesant (West)", "Bedford-Stuyvesant (East)"])?.name).toBe("Bedford-Stuyvesant");
  expect(seasonPlace(["Long Island City-Hunters Point"])?.name).toBe("Long Island City");
  expect(seasonPlace(["Midtown South-Flatiron-Union Square"])?.name).toBe("Midtown South");
  expect(seasonPlace([], "best month to rent in bed-stuy")?.name).toBe("Bedford-Stuyvesant");
  expect(seasonPlace(["Canarsie"])).toBeUndefined();
});

test("the answer says the cheapest month and the winter gap, or falls back to the borough and says so", () => {
  expect(seasonHeadline(seasonRead(["Astoria (Central)"], "Queens"))).toBe(
    "February is the cheapest month to rent in Astoria: asking rents in January and February run about 5% under July and August.",
  );
  expect(
    seasonHeadline(seasonRead(["SoHo-Little Italy-Hudson Square"], "Manhattan", "cheapest month to rent in soho")),
  ).toMatch(/^Winter isn't reliably cheaper in Soho: asking rents in January and February run about 9% above/);
  const c = seasonRead(["Canarsie"], "Brooklyn");
  expect(c.from).toBe("borough");
  expect(seasonHeadline(c)).toBe(
    "February is the cheapest month to rent across Brooklyn: asking rents run about 6% under August, the priciest.",
  );
  expect(seasonRead([], undefined).from).toBe("city");
});

test("night noise gets a plain call against the typical place", () => {
  expect(nightCall(40, 20, 90)).toBe("Noisier at night than most of the city");
  expect(nightCall(10, 20, 20)).toBe("Quieter at night than most of the city");
  expect(nightCall(22, 20, 70)).toBe("About typical for the city at night");
});
