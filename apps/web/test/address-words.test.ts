import { expect, test } from "bun:test";
import { addressWords } from "../src/lib/addressWords";

test("addresses read as people write them (QA-104)", () => {
  expect(addressWords("338 5 AVENUE")).toBe("338 5th Avenue");
  expect(addressWords("350 5th ave")).toBe("350 5th Avenue");
  expect(addressWords("e 14 st")).toBe("East 14th Street");
  expect(addressWords("475 TOMPKINS AVENUE")).toBe("475 Tompkins Avenue");
  expect(addressWords("1 City Point")).toBe("1 City Point");
  expect(addressWords("12-34 31 ST")).toBe("12-34 31st Street");
  expect(addressWords("100 W 112 St")).toBe("100 West 112th Street");
  expect(addressWords("444 Lexington Ave")).toBe("444 Lexington Avenue");
  expect(addressWords("350 fifth avenue")).toBe("350 Fifth Avenue");
  expect(addressWords("2 E 2 ST")).toBe("2 East 2nd Street");
  expect(addressWords("11 W 13 STREET")).toBe("11 West 13th Street");
});

test("St before a name is Saint, St at the end is Street", () => {
  expect(addressWords("306 St James Pl")).toBe("306 Saint James Place");
  expect(addressWords("4 ST MARKS PL")).toBe("4 Saint Marks Place");
  expect(addressWords("800 St. Nicholas Ave")).toBe("800 Saint Nicholas Avenue");
  expect(addressWords("100 st johns pl")).toBe("100 Saint Johns Place");
  expect(addressWords("1 W 33 St")).toBe("1 West 33rd Street");
});
