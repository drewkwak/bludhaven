import { describe, expect, test } from "bun:test";
import { lowerName, sentenceCase } from "../src/lib/lowerName";

test("keeps acronyms, codes and place names inside a lowered name", () => {
  expect(lowerName("DOB ECB Violations")).toBe("DOB ECB violations");
  expect(lowerName("HPD Complaints")).toBe("HPD complaints");
  expect(lowerName("311 Service Requests")).toBe("311 service requests");
  expect(lowerName("PM2.5 Air Quality")).toBe("PM2.5 air quality");
  expect(lowerName("NYPD Complaints in the Bronx")).toBe("NYPD complaints in the Bronx");
  expect(lowerName("Citi Bike Stations")).toBe("Citi Bike stations");
  expect(lowerName("Rodent Inspections")).toBe("rodent inspections");
  expect(lowerName("Heat/Hot Water")).toBe("heat/hot water");
});

test("a name in all capitals keeps only the acronyms it knows", () => {
  expect(lowerName("HEAT/HOT WATER")).toBe("heat/hot water");
  expect(lowerName("DOB ILLEGAL CONVERSION")).toBe("DOB illegal conversion");
  expect(lowerName("NOISE - STREET/SIDEWALK")).toBe("noise - street/sidewalk");
  expect(lowerName("STATEN ISLAND")).toBe("Staten Island");
});

describe("sentenceCase", () => {
  test("mostly-capital record text reads in sentence case, acronyms kept", () => {
    expect(sentenceCase("§ 27-2026 ADM CODE PROVIDE ADEQUATE SUPPLY OF COLD WATER AT APT 3, 2nd STORY, 1st APARTMENT FROM SOUTH AT WEST")).toBe(
      "§ 27-2026 adm code provide adequate supply of cold water at apt 3, 2nd story, 1st apartment from south at west",
    );
    expect(sentenceCase("HEAT/HOT WATER")).toBe("Heat/hot water");
    expect(sentenceCase("NOV SENT OUT TO HPD")).toBe("Nov sent out to HPD");
    expect(sentenceCase("Violation dismissed")).toBe("Violation dismissed");
    expect(sentenceCase(null)).toBe(null);
  });
});
