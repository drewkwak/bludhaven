// The keyword shortlist on the Ask eval's questions, offline: a catalog of every indexed dataset's
// name and plain words (no manifests), so the narrow cases are checked without a model or network.
import { describe, expect, test } from "bun:test";
import { DATASET_INDEX } from "@bludhaven/catalog";
import { CASES } from "../evals/ask/cases";
import { findDatasets, namedDatasets, namesOwnWord, NARROW_WORDS, RENT_WORDS, wordsOf, type AskCatalog, type AskDataset } from "../src/ask/catalog";
import { looksJoined, shortlist } from "../src/ask/decide";

const catalog = (narrow: boolean): AskCatalog => {
  const datasets: AskDataset[] = DATASET_INDEX.map((e) => ({
    id: e.id,
    name: e.name,
    noun: "records",
    kind: "count",
    levels: ["nta"],
    years: [2020, 2024],
    categories: [],
    words: wordsOf(e.id, narrow),
  }));
  return {
    version: narrow ? "with" : "without",
    datasets,
    byId: new Map(datasets.map((d) => [d.id, d])),
    places: { tract: {}, nta: {}, borough: {} } as AskCatalog["places"],
  };
};
const withWords = catalog(true);
const without = catalog(false);
const want = (c: (typeof CASES)[number]) => [c.expect?.dataset ?? []].flat();
const listed = (cat: AskCatalog, q: string) => shortlist(cat, q).list.map((d) => d.id);

describe("everyday words for narrower record sets", () => {
  test("every word list is for an indexed dataset, and no phrase sits on two", () => {
    const ids = new Set(DATASET_INDEX.map((e) => e.id));
    for (const id of Object.keys(NARROW_WORDS)) expect(ids.has(id)).toBe(true);
    const all = Object.values(NARROW_WORDS).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  test("each narrow eval question gets one of its datasets offered", () => {
    const narrow = CASES.filter((c) => c.group === "narrow");
    const missed = narrow.filter((c) => !want(c).some((id) => listed(withWords, c.q).includes(id))).map((c) => c.q);
    const before = narrow.filter((c) => !want(c).some((id) => listed(without, c.q).includes(id))).length;
    // Before these words, 17 of 22 were missed offline.
    expect(before).toBeGreaterThan(10);
    expect(missed).toEqual([]);
  });

  test("no other eval question's shortlist changes, and none turns into a join", () => {
    const changed = CASES.filter(
      (c) => c.group !== "narrow" && listed(withWords, c.q).join() !== listed(without, c.q).join(),
    ).map((c) => c.q);
    expect(changed).toEqual([]);
    const joined = CASES.filter((c) => looksJoined(withWords, c.q) !== looksJoined(without, c.q)).map((c) => c.q);
    expect(joined).toEqual([]);
  });

  test("place names that share a word stay out", () => {
    for (const q of ["rent in Kew Gardens", "evictions in Snapple Plaza", "crime near Union Square"])
      expect(shortlist(withWords, q).narrow.size).toBe(shortlist(without, q).narrow.size);
  });
});

test("a word a dataset owns beats a word that only appears in another's name", () => {
  const found = findDatasets(withWords, "is joe's pizza clean", 3).map((d) => d.id);
  expect(found[0]).toBe("restaurants");
  expect(found.some((id) => /clean|truck|heat/i.test(id))).toBe(false);
});

test("a question about no dataset suggests none (QA-163)", () => {
  // "new york" is in some dataset names, but no dataset's own words are asked about.
  expect(namedDatasets(withWords, "who is the mayor of new york", 3)).toEqual([]);
  expect(namedDatasets(withWords, "rats in astoria", 3).length).toBeGreaterThan(0);
});

test("bare hits among a long category list name nothing (QA-188)", () => {
  // Business licenses carry dozens of category labels, so "who", "new" and "york" can each hit one.
  const dcwp = withWords.byId.get("dcwp")!;
  const piled = { ...dcwp, categories: [{ label: "Newsstand" }, { label: "New York tours" }, { label: "Who's who" }] } as typeof dcwp;
  const cat = { ...withWords, datasets: [piled], byId: new Map([["dcwp", piled]]) } as AskCatalog;
  expect(namedDatasets(cat, "who is the mayor of new york", 3)).toEqual([]);
  expect(namedDatasets(cat, "smoke shops in bed stuy", 3).map((d) => d.id)).toEqual(["dcwp"]);
});

test("smoke shops reach business licenses, not cannabis (QA-166)", () => {
  expect(findDatasets(withWords, "smoke shops in Bed-Stuy", 1).map((d) => d.id)).toEqual(["dcwp"]);
  expect(listed(withWords, "vape shops in astoria")).toContain("dcwp");
});

test("\"how much\" alone never names rent: a question about sun gets no rent suggestion", () => {
  const rent = { words: RENT_WORDS } as AskDataset;
  for (const q of ["How much sun does 350 5th Ave get?", "how much noise is there in Astoria", "how much light does Stuy Town get"])
    expect([q, namesOwnWord(rent, q)]).toEqual([q, false]);
  for (const q of ["how much is rent in Astoria", "how much is a 2 bedroom in Bushwick", "what does an apartment cost in Harlem", "is Astoria expensive"])
    expect([q, namesOwnWord(rent, q)]).toEqual([q, true]);
});
