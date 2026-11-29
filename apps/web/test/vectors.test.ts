import { describe, expect, test } from "bun:test";
import type { AskCatalog, AskDataset } from "../src/ask/catalog";
import { shortlist, SIM_RULE, standouts } from "../src/ask/decide";
import {
  cardText,
  cardVectors,
  queryText,
  rank,
  similar,
  truncate,
  vectorsOf,
  type Embed,
} from "../src/ask/vectors";

const ds = (id: string, name = id): AskDataset => ({
  id,
  name,
  noun: "things",
  kind: "count",
  levels: ["tract"],
  years: [2020, 2024],
  categories: [],
  words: [],
});
// "rent" and "evictions" are tier 1 (always listed); the rest are narrower record sets.
const datasets = [
  ds("rent", "Median gross rent"),
  ds("evictions"),
  ds("ev-stations", "NYC EV Fleet Station Network"),
  ds("fire-houses", "FDNY Firehouse Listing"),
  ds("wifi", "NYC Wi-Fi Hotspot Locations"),
];
const cat: AskCatalog = {
  version: "v1",
  datasets,
  byId: new Map(datasets.map((d) => [d.id, d])),
  places: { tract: {}, nta: {}, borough: {} },
};

/** A fake embedding: one axis per topic word, so similarity is predictable. */
const AXES = ["station", "fire", "wifi"];
const fake =
  (calls: string[][] = []): Embed =>
  async (texts) => {
    calls.push(texts);
    return texts.map((t) => {
      const l = t.toLowerCase();
      const v = AXES.map((w) => (l.includes(w) ? 1 : 0));
      return [...v, ...Array.from({ length: 765 }, () => 0.01)];
    });
  };

describe("vectors", () => {
  test("truncate keeps 256 dimensions at unit length", () => {
    const v = truncate(
      Array.from({ length: 768 }, (_, i) => (i < 256 ? 2 : 9)),
    );
    expect(v.length).toBe(256);
    expect(Math.hypot(...v)).toBeCloseTo(1, 5);
  });

  test("both embedding response shapes read as one vector per text", () => {
    expect(
      vectorsOf({ data: [{ embedding: [1, 2] }, { embedding: [3] }] }, 2),
    ).toEqual([[1, 2], [3]]);
    expect(vectorsOf({ data: [[1, 2]] }, 1)).toEqual([[1, 2]]);
    expect(() => vectorsOf({ data: [] }, 1)).toThrow();
  });

  test("cards and queries use EmbeddingGemma's retrieval prompts", () => {
    expect(cardText(ds("wifi", "NYC Wi-Fi Hotspot Locations"))).toStartWith(
      "title: NYC Wi-Fi Hotspot Locations | text: ",
    );
    expect(queryText("where is free wifi")).toBe(
      "task: search result | query: where is free wifi",
    );
  });

  test("card vectors are built once per catalog version, in batches", async () => {
    const calls: string[][] = [];
    const embed = fake(calls);
    const a = await cardVectors(cat, embed);
    const b = await cardVectors(cat, embed);
    expect(a).toBe(b);
    expect(calls.length).toBe(1);
    expect(a.ids).toEqual(datasets.map((d) => d.id));
    await cardVectors({ ...cat, version: "v2" }, embed);
    expect(calls.length).toBe(2);
  });

  test("the closest card ranks first", async () => {
    const cards = await cardVectors({ ...cat, version: "rank" }, fake());
    const [v] = await fake()([queryText("an EV charging station")]);
    expect(rank(cards, truncate(v!))[0]![0]).toBe("ev-stations");
  });

  test("an embedding failure or a slow embedding gives no similarities", async () => {
    expect(
      await similar(
        cat,
        async () => {
          throw new Error("down");
        },
        "fire stations",
      ),
    ).toBeUndefined();
    const slow: Embed = (t) =>
      new Promise((r) => setTimeout(() => r(t.map(() => [1])), 200));
    expect(
      await similar({ ...cat, version: "slow" }, slow, "fire stations", 20),
    ).toBeUndefined();
    expect(await similar(cat, undefined, "fire stations")).toBeUndefined();
  });
});

describe("shortlist by meaning", () => {
  // Many narrower sets that all score about the same, as EmbeddingGemma does for an unrelated question.
  const crowd = (n: number, s = 0.65): [string, number][] =>
    Array.from({ length: n }, (_, i) => [`other-${i}`, s + (i % 5) * 0.004]);

  test("a close narrower match joins the list even with no shared words", () => {
    const more = [...datasets, ...crowd(40).map(([id]) => ds(id))];
    const big: AskCatalog = {
      ...cat,
      datasets: more,
      byId: new Map(more.map((d) => [d.id, d])),
    };
    const { list, narrow } = shortlist(big, "where can I plug in my car", [
      ["ev-stations", 0.82],
      ["fire-houses", 0.66],
      ["wifi", 0.65],
      ...crowd(40),
    ]);
    expect(list.map((d) => d.id)).toContain("ev-stations");
    expect([...narrow]).toEqual(["ev-stations"]);
  });

  test("a match that does not stand out from the crowd, or sits below the floor, stays out", () => {
    // High, but so is everything else: the question is about none of them.
    expect(
      standouts([["wifi", 0.7], ["fire-houses", 0.69], ...crowd(40, 0.68)]),
    ).toEqual([]);
    // Stands out, but below the floor.
    expect(
      standouts([["wifi", SIM_RULE.min - 0.01], ...crowd(40, 0.4)]),
    ).toEqual([]);
    // At most `max` join.
    expect(
      standouts([["a", 0.9], ["b", 0.89], ["c", 0.88], ...crowd(40)], {
        ...SIM_RULE,
        max: 2,
      }),
    ).toEqual(["a", "b"]);
  });

  test("tier 1 datasets are never counted as narrower, and no similarities means words only", () => {
    expect(shortlist(cat, "x", [["rent", 0.9]]).narrow.size).toBe(0);
    expect(
      shortlist(cat, "fdny firehouse listing").narrow.has("fire-houses"),
    ).toBe(true);
  });
});
