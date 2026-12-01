import { expect, test } from "bun:test";
import { buildingNamed, editsBetween } from "../src/lib/buildingByName";
import { cornerReadings } from "../src/lib/corner";
import { boroughOfZip, listingAddress } from "../src/lib/listing";
import { indexNames, type PlaceName } from "../src/lib/namedPlaces";
import { zipOnly } from "../src/lib/parse";
import { cornerOf } from "../src/lib/parkPlace";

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

const P = (n: string, b: string, k = "landmark", a?: string[]): PlaceName => ({
  n,
  k,
  x: 0,
  y: 0,
  b,
  s: "test",
  ...(a ? { a } : {}),
});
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
