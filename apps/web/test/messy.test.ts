import { describe, expect, test } from "bun:test";
import { buildingNamed, editsBetween } from "../src/lib/buildingByName";
import { cornerReadings, cornerOf as cornerOf_2 } from "../src/lib/corner";
import { boroughOfZip, listingAddress } from "../src/lib/listing";
import { indexNames, inParens, findLeading, leadingPlace, looseName } from "../src/lib/namedPlaces";
import { zipOnly } from "../src/lib/parse";
import { cornerOf } from "../src/lib/parkPlace";
import type { Places } from "../src/lib/data";
import { placesTyped } from "../src/lib/placeTyped";
import { placeName } from "./helpers";

describe("messy-round2", () => {
  test("a listing's address is its street and borough (messy round 2)", () => {
    expect(listingAddress("30 Rockefeller Plaza, Unit 5, New York NY")).toBe("30 Rockefeller Plaza, Manhattan");
    expect(listingAddress("1 Centre St Fl 9 New York NY 10007")).toBe("1 Centre St, Manhattan");
    expect(listingAddress("350 5th Ave #4B, New York, NY 10118")).toBe("350 5th Ave, Manhattan");
    expect(listingAddress("120-55 Queens Blvd., Kew Gardens, NY 11415")).toBe("120-55 Queens Blvd, Queens");
    expect(listingAddress("200 Eastern Pkwy Ste 3, Brooklyn NY")).toBe("200 Eastern Pkwy, Brooklyn");
    expect(listingAddress("1 E 161st St, Bronx, NY 10451, USA")).toBe("1 E 161st St, Bronx");
    // "New York" after a borough is the state, not Manhattan.
    expect(listingAddress("2800 Victory Boulevard, Staten Island, New York")).toBe("2800 Victory Boulevard, Staten Island");
    expect(listingAddress("10 Richmond Terrace, Staten Island, New York, NY")).toBe("10 Richmond Terrace, Staten Island");
    // Plain addresses are searched as typed.
    for (const q of ["350 5th Ave", "100 Broadway, Manhattan", "41 Seaver Way Queens", "8911 merrick blvd jamaica"])
      expect(listingAddress(q)).toBeUndefined();
  });

  test("ZIPs as people type or paste them", () => {
    for (const [q, z] of [
      ["11201-1234", "11201"],
      ["New York, NY 10017", "10017"],
      ["Brooklyn 11217", "11217"],
      ["zip 11201", "11201"],
      ["11216", "11216"],
    ] as const)
      expect(zipOnly(q)).toBe(z);
    expect(zipOnly("350 5th Ave 10118")).toBeUndefined();
    expect(boroughOfZip("10118")).toBe("Manhattan");
    expect(boroughOfZip("11415")).toBe("Queens");
    expect(boroughOfZip("07030")).toBeUndefined();
  });

  test("two bare numbers read as an avenue and a street first ('1st and 17th', '34th and 5th')", () => {
    expect(cornerReadings(...cornerOf("1st and 17th")!)[0]).toBe("1 AVENUE|EAST 17 STREET");
    expect(cornerReadings(...cornerOf("34th and 5th")!)[0]).toBe("5 AVENUE|EAST 34 STREET");
    expect(cornerReadings(...cornerOf("Atlantic and Flatbush")!)).toContain("ATLANTIC AVENUE|FLATBUSH AVENUE");
    expect(cornerReadings(...cornerOf("42nd and Park")!)).toContain("EAST 42 STREET|PARK AVENUE");
  });

  const P = (n: string, b: string, k = "landmark", a?: string[]) => placeName(n, b, k, a ? { a } : {});
  const index = indexNames([
    P("Empire State Building", "1008350041"),
    P("Barclays Center", "3011180001", "business"),
    P("Barclay Street Building", "1001270001"),
    P("Grand Central Terminal", "1012800001"),
    P("Stuyvesant Town", "1009720001", "residential", ["Stuy Town"]),
    P("Yankee Stadium", "2024930001", "recreation"),
  ]);

  test("a building name with a slip opens the building it misspells", () => {
    for (const [q, bbl] of [
      ["Empire State Bulding", "1008350041"],
      ["Stuyvesent Town", "1009720001"],
      ["Barclay Center", "3011180001"],
      ["Grand Centrl Terminal", "1012800001"],
      ["Yankee Stadum", "2024930001"],
    ] as const)
      expect(buildingNamed(q, index, [])?.bbl).toBe(bbl);
    // A single word, or no word spelled right, never opens a stranger's building.
    for (const q of ["Empir", "Grnad Centrl Trminal", "Starbucks"]) expect(buildingNamed(q, index, [])).toBeUndefined();
  });

  test("editsBetween counts swaps as one", () => {
    expect(editsBetween("GRNAD", "GRAND", 2)).toBe(1);
    expect(editsBetween("CENTRL", "CENTRAL", 1)).toBe(1);
    expect(editsBetween("ABC", "XYZW", 1)).toBe(2);
  });

  test("only text shaped like two streets is held back from Ask when no corner matches (QA round 68c)", async () => {
    const { streetShaped } = await import("../src/lib/corner");
    for (const q of ["1st and 17th", "Broadway & Wall St", "42nd and Park", "5th ave and 34th st", "Atlantic Ave and Flatbush Ave"]) expect(streetShaped(cornerOf(q)!)).toBe(true);
    for (const q of ["rats and mice", "Atlantic and Flatbush", "pizza and beer"]) expect(streetShaped(cornerOf(q)!)).toBe(false);
  });

  test("a standout whose measure is a cut-off title or a record's resolution text is not shown (QA-261)", async () => {
    const { readable } = await import("../src/lib/standouts");
    expect(readable("Local Law 8 of 2020 – Complaints of Illegal Parking of Vehicles Operat: the police department responded to the complaint and with the information available observed no evidence of the violation at that time.")).toBe(false);
    expect(readable("311 service requests: noise")).toBe(true);
    expect(readable("NYPD complaints: felony")).toBe(true);
    expect(readable("Rodent inspections")).toBe(true);
  });
});

describe("messy-round3", () => {
  const P = placeName;
  const index = indexNames([
    P("Metropolitan Museum of Art", "1011110001"),
    P("One Vanderbilt Avenue", "1012770027"),
    P("Brooklyn Museum", undefined, "park"),
    P("Brooklyn Museum of Art", "3011830026", "place"),
    P("Brooklyn Bridge Park", undefined, "park"),
    P("Brooklyn Bridge Park Visitor Center", "3002020001", "recreation"),
    P("Washington Square Park", undefined, "park"),
    P("Washington Square Hotel", "1005520001", "business"),
    P("Solomon R Guggenheim Museum", "1015000001", "place"),
    P("Museum of Modern Art (Moma)", "1012690020", "place"),
    P("Upper West Side Fitness Center", "1011500001", "place"),
    P("Co-Op City", "2051350051", "residential"),
    P("Whitney Museum of American Art", "1006460001", "place"),
    P("Whitney Young Manor", "1017010001", "residential"),
  ]);
  const bbl = (t: string, hoods: string[] = []) => buildingNamed(t, index, hoods)?.bbl;

  test("the start of one place's name opens it; a start several places share opens nothing", () => {
    expect(bbl("Metropolitan Museum")).toBe("1011110001");
    expect(bbl("Metropoliton Museum")).toBe("1011110001");
    expect(bbl("One Vanderbilt")).toBe("1012770027");
    // The park of the same name doesn't stop the museum.
    expect(bbl("Brooklyn Museum")).toBe("3011830026");
    expect(bbl("Brooklyn Bridge")).toBeUndefined();
    expect(bbl("Washington Square")).toBeUndefined();
    // The start of a neighborhood's name is the neighborhood on its way.
    expect(bbl("Upper West", ["Upper West Side (Central)"])).toBeUndefined();
  });

  test("one word only one name has opens it; a word several names share doesn't", () => {
    expect(bbl("Guggenheim")).toBe("1015000001");
    expect(bbl("Whitney")).toBeUndefined();
  });

  test("a short name in brackets is a name of its own (MoMA)", () => {
    expect(inParens("Museum of Modern Art (Moma)")).toEqual(["Museum of Modern Art", "Moma"]);
    expect(inParens("Rockefeller Center (Building 2)")).toEqual([]);
    expect(inParens("PS 1 (A)")).toEqual([]);
    expect(bbl("MoMA")).toBe("1012690020");
    expect(bbl("Museum of Modern Art")).toBe("1012690020");
  });

  test("a neighborhood's name with a slip is the neighborhood, never a building of that name", () => {
    expect(bbl("Co-op Cty", ["Co-op City"])).toBeUndefined();
    const places = {
      tract: {},
      zip: {},
      bbox: {},
      borough: { "2": ["Bronx", -73.86, 40.84], "3": ["Brooklyn", -73.95, 40.65] },
      nta: { BX1003: ["Co-op City", 1, -73.83, 40.87], MN1002: ["Harlem (North)", 1, -73.94, 40.81] },
    } as unknown as Places;
    expect(placesTyped("co-op cty", places)[0]?.name).toBe("Co-op City");
    expect(placesTyped("harlme", places)[0]?.name).toBe("Harlem");
    expect(placesTyped("brookyln", places)[0]?.name).toBe("Brooklyn");
    expect(placesTyped("bakery", places)).toEqual([]);
  });

  test("a floor after the address is dropped whole", () => {
    expect(listingAddress("350 Fifth Avenue, Floor 86")).toBe("350 Fifth Avenue");
    expect(listingAddress("350 5th Ave Suite 3300")).toBe("350 5th Ave");
    expect(listingAddress("1 Centre St Fl 9 New York NY 10007")).toBe("1 Centre St, Manhattan");
  });

  test("a corner typed with words around it, or with East or West and a bare number", () => {
    expect(cornerOf_2("corner of 14th st and 8th ave")).toEqual(["14th st", "8th ave"]);
    expect(cornerOf_2("the intersection of Houston & Lafayette")).toEqual(["Houston", "Lafayette"]);
    expect(cornerOf_2("Atlantic Ave & Flatbush Ave Brooklyn")).toEqual(["Atlantic Ave", "Flatbush Ave"]);
    expect(cornerReadings("Broadway", "W 42nd")).toContain("BROADWAY|WEST 42 STREET");
  });
});

describe("messy-round4", () => {
  const P = (n: string, b: string | undefined, k = "landmark", x = 0, y = 0) => placeName(n, b, k, { x, y });
  const index = indexNames([
    P("Saint Patrick'S Cathedral", "1012860001", "place", -73.976, 40.7585),
    P("Trinity Church and Graveyard", "1000490001", "landmark", -74.012, 40.708),
    P("Trinity Church Complex", "1000490001", "place", -74.012, 40.708),
    P("Washington Square Park", undefined, "park", -73.9976, 40.7309),
    P("Washington Square Park Playground", undefined, "recreation", -73.9967, 40.7308),
    P("Washington Square Hotel", "1005537501", "business", -73.9988, 40.7325),
    P("Times Square Church", "1010230001", "place", -73.985, 40.762),
    P("Times Square Hotel", "1010150001", "business", -73.99, 40.757),
    P("Times Square Museum", "1010000001", "place", -73.97, 40.75),
    P("Apollo Theater", "1019310010", "landmark", -73.95, 40.81),
  ]);
  const bbl = (t: string) => buildingNamed(t, index, [])?.bbl;

  test("St. before a name is Saint, and an apostrophe is no space (St. Patrick's Cathedral)", () => {
    expect(bbl("St. Patrick's Cathedral")).toBe("1012860001");
    expect(bbl("St Patricks Cathedral")).toBe("1012860001");
    expect(bbl("Saint Patrick's Cathedral")).toBe("1012860001");
  });

  test("two entries for one lot are one place (Trinity Church)", () => {
    expect(bbl("Trinity Church")).toBe("1000490001");
  });

  test("a name with the street it's on after it is that name", () => {
    expect(bbl("Trinity Church Wall Street")).toBe("1000490001");
    expect(bbl("Apollo Theater on 125th St")).toBe("1019310010");
    expect(bbl("Apollo Theater Broadway")).toBe("1019310010");
    // Words that are no street keep it from being a name.
    expect(bbl("Apollo Theater tickets")).toBeUndefined();
  });

  test("the start of names that are all one spot is that spot; names far apart are nothing", () => {
    expect(leadingPlace("Washington Square", index)?.n).toBe("Washington Square Park");
    expect(findLeading("Washington Square", index)?.place.n).toBe("Washington Square Park");
    expect(leadingPlace("Times Square", index)).toBeUndefined();
    expect(bbl("Washington Square")).toBeUndefined();
  });

  test("a bare street name reads as East or West too (Houston & Lafayette), the literal readings first", () => {
    const keys = cornerReadings("Houston", "Lafayette");
    expect(keys.slice(0, 24)).toContain("EAST HOUSTON STREET|LAFAYETTE STREET");
    expect(keys.indexOf("HOUSTON|LAFAYETTE")).toBeLessThan(keys.indexOf("EAST HOUSTON STREET|LAFAYETTE STREET"));
  });
});

describe("messy-round5", () => {
  const P = (n: string, b: string | undefined, k = "place", x = 0, y = 0) => placeName(n, b, k, { x, y });
  const filler = (tail: string, n: number, k = "place") =>
    Array.from({ length: n }, (_, i) =>
      P(`Filler${String.fromCharCode(65 + (i % 26))}${i} ${tail}`, `30000${10 + i}0001`, k, -73.9 + i / 100, 40.6),
    );
  const index = indexNames([
    P("Empire State Building", "1008350041", "landmark", -73.9857, 40.7484),
    P("Child Health Stat", "5000010001", "place", -74.1, 40.6),
    ...["Start Center", "Start Studio", "Start Gym", "Start Academy", "Start Lab"].map((n, i) =>
      P(n, `40000${10 + i}0001`, "business", -73.8, 40.7),
    ),
    P("State Theater", "1010000001", "place", -73.98, 40.76),
    P("Trinity Church and Graveyard", "1000490001", "landmark", -74.012, 40.708),
    P("Trinity Church Complex", "1000490001", "place", -74.012, 40.708),
    P("Trinity Ame Church", "1019320009", "place", -73.95, 40.81),
    P("Trinity Lutheran Church", "3000010001", "place", -73.92, 40.65),
    P("Washington", undefined, "transportation", -73.94, 40.85),
    P("Washington Square Park", undefined, "park", -73.9976, 40.7309),
    P("Washington Square Hotel", "1005537501", "business", -73.9988, 40.7325),
    P("Queensbridge North Houses", "4004700001", "residential", -73.945, 40.757),
    P("Queensbridge South Houses", "4004690001", "residential", -73.946, 40.754),
    ...filler("Church", 20),
    ...filler("Square", 20, "park"),
    ...filler("Houses", 20, "residential"),
  ]);
  const bbl = (t: string) => buildingNamed(t, index, [])?.bbl;

  test("a slipped word tries every word as near, not only the commonest (QA-292)", () => {
    expect(bbl("Empire Stat Building")).toBe("1008350041");
  });

  test("the names that start with the words come before a looser reading (QA-286)", () => {
    expect(bbl("Trinity Church")).toBe("1000490001");
    expect(bbl("Trinity Church Wall Street")).toBe("1000490001");
    // A lead many far-apart names share is no one place; one complex's two halves still are (QA-228).
    expect(looseName("Trinity Church", index)?.n).not.toBe("Trinity Ame Church");
    expect(bbl("Queensbridge Houses")).toBe("4004700001");
  });

  test("a park the words start beats a place called by the first word alone (QA-288)", () => {
    expect(findLeading("Washington Square", index)?.place.n).toBe("Washington Square Park");
    expect(findLeading("Washington Square", index)?.extra).toBe("");
  });
});
