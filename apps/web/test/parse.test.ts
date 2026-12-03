import { describe, expect, test } from "bun:test";
import { parseQuestion, zipTopic } from "../src/lib/parse";
import { addressesIn } from "../src/lib/addresses";
import { canopyQuestion, hourNoiseQuestion, noiseHourAsked, trendQuestion } from "../src/lib/questions";
import type { Places } from "../src/lib/data";
import { topicsNamed } from "../src/lib/placeVerdict";

const places = {
  tract: {},
  borough: { "4": ["Queens", -73.8, 40.7], "3": ["Brooklyn", -73.95, 40.65] },
  nta: {
    QN0101: ["Astoria (Central)", "Queens", -73.92, 40.765],
    QN0102: ["Astoria (East)", "Queens", -73.91, 40.765],
    QN0201: ["Long Island City-Hunters Point", "Queens", -73.95, 40.745],
    MN1101: ["East Harlem (South)", "Manhattan", -73.94, 40.79],
    MN1001: ["Harlem (South)", "Manhattan", -73.95, 40.80],
    BK0401: ["Bushwick (West)", "Brooklyn", -73.92, 40.70],
    BK0402: ["Bushwick (East)", "Brooklyn", -73.91, 40.69],
    BK0301: ["Bedford-Stuyvesant (West)", "Brooklyn", -73.95, 40.68],
    BK0302: ["Bedford-Stuyvesant (East)", "Brooklyn", -73.93, 40.68],
    MN0601: ["Stuyvesant Town-Peter Cooper Village", "Manhattan", -73.98, 40.73],
    MN0303: ["East Village", "Manhattan", -73.98, 40.727],
  },
  zip: {},
} as unknown as Places;

describe("compare by name", () => {
  test("two neighborhoods in the order typed, with every part while they fit", () => {
    const p = parseQuestion("Astoria vs Long Island City", places);
    expect(p.understood).toBe(true);
    expect(p.compare?.map((x) => x.id)).toEqual(["QN0101", "QN0102", "QN0201"]);
  });
  test("aliases and a longer name don't also match its shorter part", () => {
    expect(parseQuestion("rent in east harlem versus lic", places).compare?.map((x) => x.id)).toEqual(["MN1101", "QN0201"]);
  });
  test("every part of each name while they fit in a selection (ADR 0036)", () => {
    const ids = parseQuestion("bushwick vs bed stuy vs astoria", places).compare?.map((x) => x.id);
    expect(ids).toEqual(["BK0401", "BK0402", "BK0301", "BK0302", "QN0101", "QN0102"]);
  });
  test("one place or no compare word is not a compare", () => {
    expect(parseQuestion("astoria vs the city", places).compare).toBeUndefined();
    expect(parseQuestion("astoria and long island city", places).compare).toBeUndefined();
  });
});

test("tree cover questions go to the canopy ranking; street-tree questions stay on the map", () => {
  expect(canopyQuestion("Where are the fewest trees?")).toBe(true);
  expect(canopyQuestion("greenest neighborhoods")).toBe(true);
  expect(canopyQuestion("street trees in poor condition")).toBe(false);
  expect(canopyQuestion("trees on my block")).toBe(false);
});

test("night noise questions", () => {
  expect(hourNoiseQuestion("How noisy is this block at night?")).toBe(true);
  expect(hourNoiseQuestion("is it quiet enough to sleep in Bushwick")).toBe(true);
  expect(hourNoiseQuestion("noise complaints in Astoria")).toBe(false);
  expect(hourNoiseQuestion("noise complaints in Astoria, in the morning")).toBe(true);
  expect(hourNoiseQuestion("noise in Astoria during the day")).toBe(true);
});

test("the hour a noise question asks about leads its answer", () => {
  expect(noiseHourAsked("noise complaints in Astoria, in the morning")).toBe("day");
  expect(noiseHourAsked("noise in Astoria during the day")).toBe("day");
  expect(noiseHourAsked("how noisy is Bushwick at night")).toBe("night");
  expect(noiseHourAsked("is it loud from morning until late")).toBe("night");
  // A follow-up turn adds its hour after the one asked before: the later one is asked.
  expect(noiseHourAsked("how noisy is Astoria at night, in the morning")).toBe("day");
  expect(noiseHourAsked("noise in Astoria in the morning, at night")).toBe("night");
});

test("trend questions", () => {
  expect(trendQuestion("Is crime going up in my neighborhood?")).toBe(true);
  expect(trendQuestion("are shootings falling in the Bronx")).toBe(true);
  expect(trendQuestion("crime in Bushwick")).toBe(false);
});

test("a rank of a move ranks the change, falls first when falling", () => {
  const up = parseQuestion("Where is rent rising fastest?", places).patch;
  expect([up.lens, up.rank]).toEqual(["change", "top"]);
  const down = parseQuestion("where is rent falling fastest", places).patch;
  expect([down.lens, down.rank]).toEqual(["change", "bottom"]);
  expect(parseQuestion("highest rent in Queens", places).patch.lens).toBe("amount");
  expect(parseQuestion("flood risk in Queens", places).patch.lens).not.toBe("change");
});

test("a rent-change ranking stays on tracts: neighborhood rent has no 5-year baseline to change from", () => {
  // Neighborhood medians start in 2020-24, so at that level the map fell back to rent itself and
  // "Where is rent rising fastest?" answered with the highest rents (staging, after #247).
  expect(parseQuestion("Where is rent rising fastest?", places).patch).toMatchObject({ lens: "change", rank: "top" });
  expect(parseQuestion("Where is rent rising fastest?", places).patch.level).toBeUndefined();
  expect(parseQuestion("which tracts saw rent rise fastest", places).patch.level).toBe("tract");
  expect(parseQuestion("highest rent in Queens", places).patch.level).toBeUndefined();
});

describe("the level a ranking names (QA-57)", () => {
  test("'neighborhood(s) in X' ranks neighborhoods; 'in my neighborhood' doesn't", () => {
    expect(parseQuestion("cheapest neighborhood in manhattan", undefined).patch.level).toBe("nta");
    expect(parseQuestion("most expensive neighborhoods in brooklyn", undefined).patch.level).toBe("nta");
    expect(parseQuestion("rents in my neighborhood", undefined).patch.level).toBeUndefined();
    expect(parseQuestion("cheapest tracts in queens", undefined).patch.level).toBe("tract");
  });
});

describe("a ZIP code with a topic", () => {
  const zips = { "11211": [0, 0], "10027": [0, 0] };
  const isAddress = (t: string) => addressesIn(t).length > 0;
  test("before or after the topic, with or without 'zip'", () => {
    expect(zipTopic("11211 rent", zips, isAddress)).toEqual({ zip: "11211", rest: "rent" });
    expect(zipTopic("rent in 11211", zips, isAddress)).toEqual({ zip: "11211", rest: "rent" });
    expect(zipTopic("10027 crime", zips, isAddress)).toEqual({ zip: "10027", rest: "crime" });
    expect(zipTopic("crime in zip code 10027?", zips, isAddress)).toEqual({ zip: "10027", rest: "crime?" });
  });
  test("a house number before a street is still an address", () => {
    expect(zipTopic("11211 Bedford Ave", zips, isAddress)).toBeUndefined();
  });
  test("a number that isn't a city ZIP, or a ZIP alone, is not a ZIP topic", () => {
    expect(zipTopic("12345 rent", zips, isAddress)).toBeUndefined();
    expect(zipTopic("11211", zips, isAddress)).toBeUndefined();
  });
});

test("plain topic words open their datasets, and a named dataset still wins", () => {
  expect(parseQuestion("is bushwick safe", places).patch.layers).toEqual(["nypd", "boro"]);
  expect(parseQuestion("is bushwick safe", places).place?.kind).toBe("nta");
  expect(parseQuestion("how loud is astoria", places).patch.layers).toEqual(["311x", "boro"]);
  expect(parseQuestion("where to eat in astoria", places).patch.layers).toEqual(["restaurants", "boro"]);
  expect(parseQuestion("safest streets for crashes", places).patch.layers).toEqual(["collisions", "boro"]);
});

describe("a subject the parser doesn't know goes to Ask, never to the place's rent", () => {
  test("<thing> in <place>, whatever the thing", () => {
    for (const q of ["smokeshops in bedstuy", "smoke shops in Bed-Stuy", "vape shops in astoria", "laundromats in Bushwick", "gyms in bed-stuy", "hair salons near Astoria"])
      expect(parseQuestion(q, places).understood).toBe(false);
  });
  test("a place alone, or with its borough, is still the place", () => {
    for (const q of ["bushwick", "Bushwick, Brooklyn", "the astoria area"]) expect(parseQuestion(q, places).understood).toBe(true);
  });
  test("a named measure with a place is understood", () => {
    expect(parseQuestion("rent in bushwick", places).understood).toBe(true);
    expect(parseQuestion("rats in bed stuy", places).understood).toBe(true);
  });
});

test("the place on screen ('here', 'my block') is Ask's to read, not the parser's (QA-146)", () => {
  for (const q of ["highest noise complaints here", "rats on my block", "crime near me", "rent in this neighborhood"])
    expect(parseQuestion(q, places).understood).toBe(false);
  expect(parseQuestion("highest noise complaints in bushwick", places).understood).toBe(true);
  expect(parseQuestion("highest noise complaints", places).understood).toBe(true);
});

test("a word that names a category of its dataset picks it: noise is 311's Noise, not every request (QA-146)", () => {
  expect(parseQuestion("highest noise complaints in bushwick", places).patch).toMatchObject({ layers: ["311x", "boro"], cat: "noise" });
  expect(parseQuestion("quietest neighborhoods", places).patch.cat).toBe("noise");
  expect(parseQuestion("311 complaints in astoria", places).patch.cat).toBeUndefined();
});

test("'here' is the place on screen; a rank on one tract ranks its neighborhood, with no Ask call (QA-146)", () => {
  const withTract = { ...places, tract: { "36047001100": ["Census tract 11", "BK0401", "Brooklyn", -73.98, 40.69] } } as unknown as Places;
  const here = { kind: "tract" as const, id: "36047001100", name: "Census tract 11, Brooklyn", center: [-73.98, 40.69] as [number, number] };
  const p = parseQuestion("highest noise complaints here", withTract, here);
  expect(p.understood).toBe(true);
  expect(p.place).toMatchObject({ kind: "nta", id: "BK0401" });
  expect(p.patch).toMatchObject({ layers: ["311x", "boro"], cat: "noise", rank: "top" });
  expect(parseQuestion("noise complaints here", withTract, here).place).toMatchObject({ kind: "tract", id: "36047001100" });
  // Nothing named to measure: still Ask's.
  expect(parseQuestion("is it nice here", withTract, here).understood).toBe(false);
});

test("a compare in a sentence, with a New Yorker's short name, is a compare (QA-182)", () => {
  const p = parseQuestion("my friend lives in stuy town, is it a good deal compared to the east village?", places);
  expect(p.compare?.map((x) => x.id)).toEqual(["MN0601", "MN0303"]);
});

describe("ranking words and rent changes (Ask audit, Nov 30)", () => {
  test("most affordable neighborhoods ranks rent from the bottom, not affordable housing", () => {
    const p = parseQuestion("most affordable neighborhoods", places);
    expect(p.patch.layers ?? []).not.toContain("affordable");
    expect(p.patch.rank).toBe("bottom");
    expect(p.patch.level).toBe("nta");
  });
  test("affordable housing still means the affordable housing layer", () => {
    expect(parseQuestion("affordable housing in the Bronx", places).patch.layers?.[0]).toBe("affordable");
  });
  test("noisiest neighborhoods ranks noise from the top", () => {
    const p = parseQuestion("noisiest neighborhoods", places);
    expect(p.patch.rank).toBe("top");
    expect(p.patch.level).toBe("nta");
  });
  test("is rent going up reads as a recent change, not fifteen years", () => {
    expect(parseQuestion("is rent going up", places).patch.from).toBe(new Date().getFullYear() - 7);
  });
});

test('"bedbugs" maps units reported with bedbugs, not the yearly filings (QA-122)', () => {
  const p = parseQuestion("bedbugs in bed-stuy", places).patch;
  expect(p.layers?.[0]).toBe("bedbugs");
  expect(p.cat).toBe("infested_units");
});

test("a frame for a measure published as its own cube fits the view that asked for it (QA-285)", async () => {
  const { frameFits } = await import("../src/lib/eventFrame");
  const cats = [{ key: "felony", label: "Felony" }] as never;
  expect(frameFits({ cat: "infested_units", categories: [] }, "infested_units")).toBe(true);
  expect(frameFits({ cat: undefined, categories: [] }, "made_up")).toBe(true);
  expect(frameFits({ cat: "felony", categories: cats }, "felony")).toBe(true);
  expect(frameFits({ cat: undefined, categories: cats }, "felony")).toBe(false);
  expect(frameFits({ cat: "felony", categories: cats }, undefined)).toBe(false);
});

test("a record word after a measure is that measure's, not a second one", () => {
  const p = parseQuestion("rat complaints in Bushwick", places);
  expect(p.patch.layers?.[0]).toBe("rodents");
  expect(p.measures).toBeUndefined();
  // Two measures named are still two.
  expect(parseQuestion("rats and noise complaints in Bushwick", places).measures?.length).toBe(2);
});

test("a compare keeps each named place whole, every part selected (QA-332)", () => {
  const places = {
    tract: {},
    nta: {
      QN0101: ["Astoria (North)-Ditmars-Steinway", "Queens", -73.91, 40.776],
      QN0102: ["Old Astoria-Hallets Point", "Queens", -73.93, 40.772],
      QN0103: ["Astoria (Central)", "Queens", -73.92, 40.765],
      QN0104: ["Astoria (East)-Woodside (North)", "Queens", -73.9, 40.76],
      MN1001: ["Harlem (South)", "Manhattan", -73.95, 40.806],
      MN1002: ["Harlem (North)", "Manhattan", -73.94, 40.817],
    },
    borough: {},
    zip: {},
  } as unknown as Parameters<typeof parseQuestion>[1];
  const p = parseQuestion("Astoria vs Harlem for rent and safety", places);
  expect(p.compare?.map((x) => x.id)).toEqual(["QN0101", "QN0102", "QN0103", "QN0104", "MN1001", "MN1002"]);
  expect(p.compareWhole).toEqual([
    { name: "Astoria", ids: ["QN0101", "QN0102", "QN0103", "QN0104"] },
    { name: "Harlem", ids: ["MN1001", "MN1002"] },
  ]);
});

test("the judgments a question names, in the order typed", () => {
  expect(topicsNamed("Astoria vs Harlem for rent and safety")).toEqual(["rent", "safety"]);
  expect(topicsNamed("is it quieter, with fewer rats and less crime")).toEqual(["noise", "rats", "safety"]);
  expect(topicsNamed("Astoria vs Harlem")).toEqual([]);
});

test("a day-hours noise question asks for the day count", async () => {
  const { nightNoiseQuery } = await import("../src/lib/askLocal");
  expect(nightNoiseQuery([{ kind: "nta", id: "QN0101" }], noiseHourAsked("noise in Astoria in the morning")).measures).toEqual([{ dataset: "noise311", cat: "day" }]);
  expect(nightNoiseQuery([{ kind: "nta", id: "QN0101" }]).measures).toEqual([{ dataset: "noise311", cat: "night" }]);
});
