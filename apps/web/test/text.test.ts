import { describe, expect, test } from "bun:test";
import { nameWords, norm, normTight, ORDINAL_RE, stripDiacritics, stripOrdinal, words } from "../src/lib/text";
import { article } from "../src/lib/article";
import { countNoun } from "../src/lib/countNoun";
import { lowerName, sentenceCase } from "../src/lib/lowerName";
import { friendlyName, LAYER_INFO } from "@bludhaven/catalog";
import { isNonsense } from "../src/lib/nonsense";
import { tryParts } from "../src/lib/noteTries";
import { titleCase } from "../src/features/place/failing";
import { keepTyped, typedAs } from "../src/lib/typed";
import { defOf, loadPickable } from "../src/lib/measures";
import { landlordAsked, landlordsNamed, type LandlordFiles, type LandlordRow } from "../src/lib/landlordName";
import { percentileOf, standingOf } from "../src/lib/landlords";

describe("article", () => {
  test("a or an by sound", () => {
    expect(article("one-family home")).toBe("a");
    expect(article("unit")).toBe("a");
    expect(article("apartment building")).toBe("an");
    expect(article("elevator building")).toBe("an");
    expect(article("two-family home")).toBe("a");
    expect(article("office building")).toBe("an");
  });
});

describe("countNoun", () => {
  describe("countNoun", () => {
    test("a name that starts with a number puts the number last", () => {
      expect(countNoun("311 service requests by type")).toBe("service requests to 311");
      expect(countNoun("311 noise complaints, day and night")).toBe("noise complaints to 311, day and night");
    });
    test("a category says what the count is about", () => {
      expect(countNoun("311 service requests by type", "Noise - Residential")).toBe(
        "service requests to 311 about noise - residential",
      );
    });
    test("other names are only lowercased", () => {
      expect(countNoun("Building permits")).toBe("building permits");
    });
  });
});

describe("lowerName", () => {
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
});

describe("names", () => {
  test("listed datasets show their titles and keep the publisher's name (QA-83)", () => {
    expect(LAYER_INFO["housing-database-project-level"]).toMatchObject({
      name: "New housing projects",
      official: "Housing Database Project Level Files",
    });
    expect(LAYER_INFO.dob!.name).toBe("Building permits");
    expect(LAYER_INFO.evictions).not.toHaveProperty("official");
  });

  test("unlisted catalog names lose date tails, bare acronyms, system prefixes and cut words", () => {
    expect(friendlyName("Mined Land Permits: Beginning 1974")).toBe("Mined Land Permits");
    expect(friendlyName("Risk Based Inspections (RBIS)")).toBe("Risk Based Inspections");
    expect(friendlyName("DEP Green Infrastructure (Medians)")).toBe("DEP Green Infrastructure (Medians)");
    expect(friendlyName("DOB NOW: Safety – Facades Compliance Filings")).toBe("Facades Compliance Filings");
    expect(friendlyName("Industrial & Commercial Abatement Program (ICAP) Businesses that recei")).toBe(
      "Industrial & Commercial Abatement Program Businesses",
    );
    expect(friendlyName("City of New York Municipal Solar-Readiness Assessment (Local Law 24 of")).toBe(
      "City of New York Municipal Solar-Readiness Assessment",
    );
    expect(friendlyName("facilities")).toBe("Facilities");
  });
});

describe("nonsense", () => {
  describe("text that is no words", () => {
    test("keyboard mashing", () => {
      for (const t of ["asdfgh", "qwrtzp", "sdfg hjkl", "xkcdqw", "asdfgh qwerty", "qwer", "lkjh asdf"])
        expect(isNonsense(t)).toBe(true);
    });
    test("words, abbreviations and addresses are read", () => {
      for (const t of [
        "help",
        "nypd",
        "hpd",
        "rats in bushwick",
        "350 5th ave",
        "gentrification",
        "dob",
        "bk",
        "typewriter",
        "power tower",
        "laundromats in astoria",
        "is it safe to walk from grand central to the empire state building at night",
      ])
        expect(isNonsense(t)).toBe(false);
    });
  });
});

describe("note-text", () => {
  test("a note's suggested searches are picked out to run on a tap (QA-354)", () => {
    expect(tryParts(`Pier has no one neighbor's noise. Try "noise in bushwick".`)).toEqual([
      "Pier has no one neighbor's noise. Try ",
      { q: "noise in bushwick" },
      ".",
    ]);
    expect(tryParts(`Couldn't read "joes". Try "pizza clean".`)).toEqual([
      `Couldn't read "joes". Try `,
      { q: "pizza clean" },
      ".",
    ]);
    expect(tryParts("No match for 1 Main St.")).toEqual(["No match for 1 Main St."]);
  });
});

describe("title-case", () => {
  test("a numbered street gets its ordinal; a house number never does", () => {
    expect(titleCase("240 1 AVENUE")).toBe("240 1st Avenue");
    expect(titleCase("30-12 31 STREET")).toBe("30-12 31st Street");
    expect(titleCase("100 WEST 112 STREET")).toBe("100 West 112th Street");
    expect(titleCase("11 EAST 13 ST")).toBe("11 East 13th St");
    expect(titleCase("2 AVENUE OF THE AMERICAS")).toBe("2 Avenue Of The Americas");
    expect(titleCase("1 BROADWAY")).toBe("1 Broadway");
    expect(titleCase("Already Cased 1 Avenue")).toBe("Already Cased 1 Avenue");
  });
});

describe("typed", () => {
  test("a follow-up keeps the words typed for the question it was read as", () => {
    keepTyped("most noise complaints in Corona, by race", "by race in these tracts", "most noise complaints in Corona");
    expect(typedAs("most noise complaints in Corona, by race")).toEqual({
      typed: "by race in these tracts",
      after: "most noise complaints in Corona",
    });
    keepTyped("rats in Harlem", "rats in Harlem");
    expect(typedAs("rats in Harlem")).toBeUndefined();
    expect(typedAs(undefined)).toBeUndefined();
  });
});

describe("measure-labels", () => {
  test("a 311 category with no preset reads in plain words, never 'by type (heat hot water)' (QA-169)", async () => {
    const pick = await loadPickable();
    const label = defOf({ dataset: "311x", cat: "heat-hot-water" }, pick).label;
    expect(label).toBe("Heat and hot water complaints to 311");
    expect(defOf({ dataset: "311x", cat: "illegal-parking" }, pick).label).toBe("Illegal parking complaints to 311");
  });
});

describe("landlord-name", () => {
  const files = (rows: Record<string, LandlordRow[]>): LandlordFiles => ({
    dir: async () => "landlords/names/",
    rows: async (path) => rows[path.replace("landlords/names/", "").replace(".json", "")] ?? [],
  });
  const pi: LandlordRow[] = [
    ["Pinnacle Group", "aaaaaaaaaa", 120, 9000],
    ["Pinnacle Management Corp", "aaaaaaaaaa", 120, 9000, 1],
    ["Pine Hill Management Inc", "bbbbbbbbbb", 12, 300, 1],
    ["Pinnacle Bagels LLC", "cccccccccc", 1, 0],
  ];

  describe("landlord names", () => {
    test("a name, with or without asking words, finds the network once, by its own name", async () => {
      const f = files({ pi });
      expect((await landlordsNamed("Pinnacle Group", f)).map((h) => [h.id, h.name])).toEqual([
        ["aaaaaaaaaa", "Pinnacle Group"],
      ]);
      expect((await landlordsNamed("pinnacle landlord", f)).map((h) => h.id)).toEqual(["aaaaaaaaaa", "cccccccccc"]);
      expect((await landlordsNamed("who owns Pinnacle Management", f)).map((h) => h.name)).toEqual([
        "Pinnacle Management Corp",
      ]);
    });
    test("the last word may be cut short", async () => {
      expect((await landlordsNamed("pine hill manag", files({ pi }))).map((h) => h.id)).toEqual(["bbbbbbbbbb"]);
    });
    test("generic words alone, or asking words alone, find nothing", async () => {
      const f = files({ pi, ma: pi });
      expect(await landlordsNamed("management company", f)).toEqual([]);
      expect(await landlordsNamed("worst landlords", f)).toEqual([]);
    });
    test("asking words say a landlord is wanted", () => {
      expect(landlordAsked("pinnacle landlord")).toBe(true);
      expect(landlordAsked("Acme Realty")).toBe(true);
      expect(landlordAsked("joe's pizza")).toBe(false);
    });
  });
});

describe("landlords", () => {
  const q = Array.from({ length: 101 }, (_, p) => p / 10); // rate p/10 at percentile p

  describe("landlord standing", () => {
    test("percentileOf reads the quantiles", () => {
      expect(percentileOf(0, q)).toBe(0);
      expect(percentileOf(5, q)).toBe(50);
      expect(percentileOf(5.05, q)).toBe(51);
      expect(percentileOf(99, q)).toBe(100);
      expect(percentileOf(1, [1, 2])).toBeNull();
    });
    test("standingOf ranks only networks with enough homes", () => {
      const measures = ["hpdviol", "evict"];
      expect(standingOf([200, 10, 18, 2], measures, "hpdviol", q, 50)).toEqual({ homes: 200, lots: 10, count: 18, per100: 9, ranked: true, pct: 90, median: 5 });
      expect(standingOf([20, 2, 18, 0], measures, "hpdviol", q, 50)?.pct).toBeNull();
      expect(standingOf(undefined, measures, "hpdviol", q, 50)).toBeNull();
    });
  });
});

describe("lib/text canonical primitives", () => {
  test("stripDiacritics, norm, normTight, words, nameWords, ordinals", () => {
    expect(stripDiacritics("Taquería Café")).toBe("Taqueria Cafe");
    expect(norm("  Joe's Café — NYC! ")).toBe("joe s cafe nyc");
    expect(normTight("Joe's Café")).toBe("joes cafe");
    expect(words("  ")).toEqual([]);
    expect(words("Bed-Stuy & Crown Heights")).toEqual(["bed", "stuy", "crown", "heights"]);
    expect(nameWords("The Corner Deli", new Set(["the", "deli"]), 2)).toEqual(["corner"]);
    expect(ORDINAL_RE.test("42nd")).toBe(true);
    expect(ORDINAL_RE.test("5")).toBe(true);
    expect(ORDINAL_RE.test("Main")).toBe(false);
    expect(stripOrdinal("24th")).toBe("24");
  });
});
