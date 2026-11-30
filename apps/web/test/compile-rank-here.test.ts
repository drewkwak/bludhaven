import { expect, test } from "bun:test";
import type { AskCatalog } from "../src/ask/catalog";
import { rankNeighborhood } from "../src/ask/compile";

test("'highest noise complaints here' on one tract ranks its neighborhood's tracts", () => {
  const cat = {
    places: { tract: { "36047002300": ["Census tract 23", "BK0202"] }, nta: {}, borough: {} },
  } as unknown as AskCatalog;
  expect(rankNeighborhood(cat, { rank: "top" }, { kind: "tract", id: "36047002300" })).toBe("BK0202");
  // Not a ranking, or not a tract: unchanged.
  expect(rankNeighborhood(cat, {}, { kind: "tract", id: "36047002300" })).toBeUndefined();
  expect(rankNeighborhood(cat, { rank: "top" }, { kind: "nta", id: "BK0202" })).toBeUndefined();
});
