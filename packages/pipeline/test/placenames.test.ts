import { expect, test } from "bun:test";
import {
  benchmarkPlaces,
  COMPLEX_MIN_HOMES,
  complexName,
  EXTRA_PLACES,
  secondName,
  lpcPlaces,
  mergePlaces,
  norm,
  parkPlaces,
  poiPlaces,
  sharedWords,
  titleCase,
} from "../src/sets/placenames";

const pt = (x: number, y: number) => ({ type: "Point", coordinates: [x, y] });

test("names read in title case, acronyms kept; mixed-case names are left alone", () => {
  expect(titleCase("GRAND CENTRAL TERMINAL")).toBe("Grand Central Terminal");
  expect(titleCase("JFK AIRPORT")).toBe("JFK Airport");
  expect(titleCase("METROPOLITAN MUSEUM OF ART")).toBe("Metropolitan Museum of Art");
  expect(titleCase("Empire State Building")).toBe("Empire State Building");
  expect(norm("The Metropolitan Museum of Art")).toBe("METROPOLITAN MUSEUM OF ART");
});

test("a complex's parent names the place and carries its member buildings' lots; members aren't names", () => {
  const bins = new Map([
    ["1000001", "1009720001"],
    ["1000002", "1009720010"],
  ]);
  const rows = [
    { name: "STUYVESANT TOWN", type: "1", saf: "G", complex: "519", bin: null, geom: pt(-73.977, 40.731) },
    { name: "STUYVESANT TOWN 270 1 AV", type: "1", saf: "X", complex: "519", bin: "1000001", geom: pt(-73.98, 40.73) },
    {
      name: "STUYVESANT TOWN 1 STUY OVAL",
      type: "1",
      saf: "X",
      complex: "519",
      bin: "1000002.0",
      geom: pt(-73.97, 40.73),
    },
    { name: "EMPIRE STATE BUILDING", type: "13", saf: "N", complex: null, bin: "1015862", geom: pt(-73.9857, 40.7484) },
  ];
  const got = poiPlaces(rows, new Map([...bins, ["1015862", "1008350041"]]));
  expect(got).toEqual([
    { n: "Stuyvesant Town", k: "residential", x: -73.977, y: 40.731, lots: ["1009720001", "1009720010"], s: "poi" },
    { n: "Empire State Building", k: "landmark", x: -73.9857, y: 40.7484, b: "1008350041", s: "poi" },
  ]);
});

test("an LPC landmark and the same place in CommonPlace are one place; short names attach to the official name", () => {
  const lpc = lpcPlaces(
    [
      { bbl: "1012800001", lm: "Grand Central Terminal", build: "Grand Central Terminal", dist: "Individual Landmark" },
      { bbl: "1005220014", lm: "0", build: "The Empire State Bank Building", dist: "NoHo Historic District" },
    ],
    new Map([["1012800001", [-73.9772, 40.7527] as [number, number]]]),
  );
  const poi = poiPlaces(
    [
      {
        name: "GRAND CENTRAL TERMINAL",
        type: "13",
        saf: "G",
        complex: "435",
        bin: "1035381",
        geom: pt(-73.977, 40.7528),
      },
    ],
    new Map([["1035381", "1012800001"]]),
  );
  const { places, unmatched } = mergePlaces(lpc, poi);
  expect(places).toEqual([
    {
      n: "Grand Central Terminal",
      k: "landmark",
      x: -73.9772,
      y: 40.7527,
      b: "1012800001",
      s: "lpc",
      a: ["Grand Central", "Grand Central Station"],
    },
  ]);
  expect(unmatched).toContain("JFK AIRPORT");
});

test("buildings listed one by one under a shared name are one place; a church and its school stay two", () => {
  expect(sharedWords(["PETER COOPER VILLAGE 1 PCV", "PETER COOPER VILLAGE 2 PCV"])).toBe("PETER COOPER VILLAGE");
  expect(sharedWords(["PETER COOPER VILLAGE - 2 PCR", "PETER COOPER VILLAGE - 370 FA"])).toBe("PETER COOPER VILLAGE");
  expect(sharedWords(["W FARMS SQ PLAZA APARTMENTS BUILDING 1", "W FARMS SQ PLAZA APARTMENTS BUILDING 2"])).toBe(
    "W FARMS SQ PLAZA APARTMENTS",
  );
  expect(sharedWords(["PS 12 ANNEX", "PS 12 MAIN"])).toBeNull();
  const pcv = (n: string, x: number, bin: string) => ({
    name: n,
    type: "1",
    saf: "N",
    complex: "517",
    bin,
    geom: pt(x, 40.735),
  });
  const got = poiPlaces(
    [
      {
        name: "STUYVESANT TOWN PETER COOPER VILLAGE",
        type: "1",
        saf: "G",
        complex: "517",
        bin: null,
        geom: pt(-73.977, 40.733),
      },
      {
        name: "STUYVESANT TOWN 270 1 AV",
        type: "1",
        saf: "X",
        complex: "517",
        bin: "1000001",
        geom: pt(-73.98, 40.73),
      },
      pcv("PETER COOPER VILLAGE - 2 PCR", -73.978, "1000003"),
      pcv("PETER COOPER VILLAGE - 370 FA", -73.977, "1000003"),
      pcv("PETER COOPER VILLAGE 441 E 20", -73.976, "1000003"),
      { name: "SACRED HEART CHURCH", type: "7", saf: "N", complex: "9", bin: null, geom: pt(-73.7, 40.7) },
      { name: "SACRED HEART SCHOOL", type: "2", saf: "N", complex: "9", bin: null, geom: pt(-73.7, 40.7) },
    ],
    new Map([
      ["1000001", "1009720001"],
      ["1000003", "1009780001"],
    ]),
  );
  expect(got.map((p) => [p.n, p.a])).toEqual([
    ["Stuyvesant Town Peter Cooper Village", ["Peter Cooper Village"]],
    ["Sacred Heart Church", undefined],
    ["Sacred Heart School", undefined],
  ]);
});

test("a park of an acre or more is a place at its box's center, and wins over CommonPlace's point for it", () => {
  const parks = parkPlaces([
    {
      name: "PROSPECT PARK",
      acres: "526",
      geom: {
        type: "MultiPolygon",
        coordinates: [
          [
            [
              [-73.98, 40.65],
              [-73.96, 40.65],
              [-73.96, 40.67],
              [-73.98, 40.67],
            ],
          ],
        ],
      },
    },
    {
      name: "TINY TRIANGLE",
      acres: "0.1",
      geom: {
        type: "MultiPolygon",
        coordinates: [
          [
            [
              [-73.9, 40.7],
              [-73.9, 40.7],
            ],
          ],
        ],
      },
    },
  ]);
  expect(parks).toEqual([
    { n: "Prospect Park", k: "park", x: -73.97, y: 40.66, bb: [-73.98, 40.65, -73.96, 40.67], s: "parks" },
  ]);
  const poi = [{ n: "Prospect Park", k: "recreation", x: -73.9695, y: 40.6605, s: "poi" as const }];
  const { places } = mergePlaces([], poi, parks);
  expect(places).toHaveLength(1);
  expect(places[0]!.s).toBe("parks");
});

test("the same name far apart stays two places; the World Trade Center is listed by hand", () => {
  const poi = [
    { n: "PS 1", k: "school", x: -73.99, y: 40.71, s: "poi" as const },
    { n: "PS 1", k: "school", x: -73.9, y: 40.8, s: "poi" as const },
  ];
  const { places, unmatched } = mergePlaces([], poi, [], EXTRA_PLACES);
  expect(places.filter((p) => p.n === "PS 1")).toHaveLength(2);
  expect(places.find((p) => p.n === "One World Trade Center")?.a).toBeDefined();
  expect(unmatched).not.toContain("WORLD TRADE CENTER");
});

test("a parent answers to its buildings' shared name only when it is the parent's second name", () => {
  expect(secondName("Stuyvesant Town Peter Cooper Village", "Peter Cooper Village")).toBe(true);
  expect(secondName("East River Houses", "East River")).toBe(false);
  expect(secondName("Coney Island Beach", "Coney Island")).toBe(false);
  expect(secondName("Franklin Ave I Conventional Houses", "Franklin Avenue I Conventional Buiding")).toBe(false);
  expect(secondName("Throggs Neck Addition Houses", "Throggs Neck")).toBe(false);
});

test("a filed benchmarking name keeps the complex's name, not the manager, address or building number", () => {
  const cases: [string, string | undefined][] = [
    ["Metro - Big Six Towers - 59-55 47TH AVE (child)", "Big Six Towers"],
    ["Mutual Redevelopment -Penn South - Building 1", "Penn South"],
    ["Century - North Shore Towers (Parent Property)", "North Shore Towers"],
    ["Esplanade Gardens Bldgs 5-6", "Esplanade Gardens"],
    ["Glen Oaks Village Section A - BIN 4453395", "Glen Oaks Village"],
    ["Glen Oaks Village Campus", "Glen Oaks Village"],
    ["Manhattan Plaza (mn38) - 400 W 43rd St Bldg A", "Manhattan Plaza"],
    ["Electchester 3rd House", "Electchester"],
    ["Spring Creek Towers", "Spring Creek Towers"],
    ["Amalgamated Housing Corporation", "Amalgamated"],
    ["LSS_59-17 Junction Blvd (1 Lefrak Plaza)", undefined],
    ["Blumberg, Lefrak, and Powerplant", undefined],
    ["153-52 76th Rd, Fresh Meadows, NY 11366", undefined],
    ["Second Section B", undefined],
    ["Tower Owners Corp", undefined],
    ["Not Available", undefined],
    // Building parts in a chain, and "/" inside brackets (the Nov 30 check of Lefrak City's filings).
    ["Lefrak City Section 1, Part 2 (La France/Paris)", "Lefrak City"],
    ["Lefrak City Section 5, Part 2 (Kyoto/Ceylon &amp;amp; Singapore) - Campus", "Lefrak City"],
    ["Lefrak City Section 1, Part 1 (London)", "Lefrak City"],
    ["Hope Gardens Buildings 1, 2 and 3", "Hope Gardens"],
    ["Southbridge Towers (Child/Parent)", "Southbridge Towers"],
    ["Century - North Shore Towers (Child", "North Shore Towers"],
    ["3457 Eastchester Road - Section I", undefined],
    ["Tower One United Nations Park", "Tower One United Nations Park"],
  ];
  for (const [filed, name] of cases) expect([filed, complexName(filed)]).toEqual([filed, name]);
});

test("benchmarking complexes: one place per name with its lots, only when large and in one place", () => {
  const row = (name: string, bbl: string, homes: number, lon: number, lat: number, year = "2025") => ({ name, bbl, homes, lon, lat, year });
  const places = benchmarkPlaces([
    row("Spring Creek Towers", "3044520085;3044520001", 4000, -73.884, 40.648),
    row("Spring Creek Towers", "3-04435-0001", 1092, -73.885, 40.651),
    // Earlier years don't add up: the largest year counts.
    row("Penn South - Building 1", "1007470001", 186, -73.998, 40.746, "2024"),
    row("Penn South - Building 2", "1007480001", 186, -73.999, 40.747, "2025"),
    // A manager filing across the city is no complex.
    row("Spread Management - Building 1", "1000010001", 400, -74.0, 40.7),
    row("Spread Management - Building 2", "4000010001", 400, -73.8, 40.75),
  ]);
  expect(places).toEqual([
    {
      n: "Spring Creek Towers",
      k: "residential",
      x: -73.8845,
      y: 40.6495,
      lots: ["3044350001", "3044520001", "3044520085"],
      s: "ll84",
    },
  ]);
  expect(COMPLEX_MIN_HOMES).toBe(300);
});
