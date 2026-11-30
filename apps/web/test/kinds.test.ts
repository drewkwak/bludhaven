import { expect, test } from "bun:test";
import { kindSlug, type KindRow } from "@bludhaven/schema/businesses";
import { kindOf, pinView } from "../src/lib/kinds";
import { withKinds } from "../src/ask/catalog";

const rows: KindRow[] = [
  ["BA-1-2022", "A DELI", "10 MAIN ST, Brooklyn", -73.94, 40.68, 1],
  ["BA-2-2022", "B SMOKE", "", -73.95, 40.69, 0],
];

test("a category's businesses as pins, bright when licensed, with what the list misses", () => {
  const v = pinView("Tobacco Retail Dealer", rows);
  expect(v.active).toBe(1);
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
