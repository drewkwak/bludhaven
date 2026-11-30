import { describe, expect, test } from "bun:test";
import { kindSlug, type KindEntry, type KindRow } from "@bludhaven/schema/businesses";
import { kindAsked, kindOf, pinView } from "../src/lib/kinds";
import { withKinds } from "../src/ask/catalog";

const rows: KindRow[] = [
  ["BA-1-2022", "A DELI", "10 MAIN ST, Brooklyn", -73.94, 40.68, 1],
  ["BA-2-2022", "B SMOKE", "", -73.95, 40.69, 0],
];

test("a category's businesses as pins, bright when licensed, with what the list misses", () => {
  const v = pinView("Tobacco Retail Dealer", rows);
  expect(v.legend.map((l) => l.n)).toEqual([1, 1]);
  expect(v.card(0)).toMatchObject({ title: "A DELI", lines: ["10 MAIN ST, Brooklyn"], dot: { on: true } });
  expect(v.points.features.map((f) => [f.id, f.properties.on, f.geometry.coordinates])).toEqual([
    [0, 1, [-73.94, 40.68]],
    [1, 0, [-73.95, 40.69]],
  ]);
  expect(v.gap).toContain("without a license");
  expect(pinView("Laundries", rows).gap).toBeUndefined();
});

test("a kind's key is the dcwp cube's category key", () => {
  expect(kindSlug("Tobacco Retail Dealer")).toBe("tobacco-retail-dealer");
  expect(kindSlug("Games of Chance & Raffles")).toBe("games-of-chance-and-raffles");
  expect(kindOf([["laundries", "Laundries", 3, 2]], "laundries")?.[1]).toBe("Laundries");
  expect(kindOf([["laundries", "Laundries", 3, 2]], undefined)).toBeUndefined();
});

test("the catalog lists every license category, the cube's first, each once", () => {
  const cats = withKinds(
    [{ key: "tobacco-retail-dealer", label: "Tobacco Retail Dealer" }],
    [
      ["tobacco-retail-dealer", "Tobacco Retail Dealer", 333, 300],
      ["laundries", "Laundries", 900, 800],
    ],
  );
  expect(cats.map((c) => c.key)).toEqual(["tobacco-retail-dealer", "laundries"]);
});

describe("the license category a question names (QA-187)", () => {
  const kinds: KindEntry[] = [
    ["tobacco-retail-dealer", "Tobacco Retail Dealer", 3000, 2000],
    ["electronic-cigarette-dealer", "Electronic Cigarette Dealer", 900, 600],
    ["laundries", "Laundries", 218, 0],
    ["pawnbroker", "Pawnbroker", 120, 100],
    ["home-improvement-contractor", "Home Improvement Contractor", 9000, 8000],
  ];
  test("by everyday words", () => {
    expect(kindAsked("smoke shops in Bed-Stuy", kinds)?.[0]).toBe("tobacco-retail-dealer");
    expect(kindAsked("smokeshops in bedstuy", kinds)?.[0]).toBe("tobacco-retail-dealer");
    expect(kindAsked("vape shops in astoria", kinds)?.[0]).toBe("electronic-cigarette-dealer");
    expect(kindAsked("laundromats in Astoria", kinds)?.[0]).toBe("laundries");
  });
  test("by a distinctive word of the label", () => {
    expect(kindAsked("pawnbrokers in harlem", kinds)?.[0]).toBe("pawnbroker");
  });
  test("not by a generic word, and not when nothing is named", () => {
    expect(kindAsked("gyms in bed-stuy", kinds)).toBeUndefined();
    expect(kindAsked("best dealer in town", kinds)).toBeUndefined();
    expect(kindAsked("rats in astoria", kinds)).toBeUndefined();
  });
});

test("street words never name a license category (QA-299)", () => {
  const kinds: KindEntry[] = [
    ["temporary-street-fair-vendor-permit", "Temporary Street Fair Vendor Permit", 55, 10],
    ["pawnbroker", "Pawnbroker", 120, 90],
  ];
  expect(kindAsked("Flushing Main Street", kinds)).toBeUndefined();
  expect(kindAsked("rats on Grand Avenue", kinds)).toBeUndefined();
  expect(kindAsked("street fair vendors in Astoria", kinds)?.[0]).toBe("temporary-street-fair-vendor-permit");
  expect(kindAsked("pawnbrokers in Harlem", kinds)?.[0]).toBe("pawnbroker");
});
