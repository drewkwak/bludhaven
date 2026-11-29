import { describe, expect, test } from "bun:test";
import type { AskCatalog, AskDataset } from "../src/ask/catalog";
import { shortlist, SIM_BAND, SIM_MIN } from "../src/ask/decide";
import { cardText, cardVectors, queryText, rank, similar, truncate, vectorsOf, type Embed } from "../src/ask/vectors";

const ds = (id: string, name = id): AskDataset => ({ id, name, noun: "things", kind: "count", levels: ["tract"], years: [2020, 2024], categories: [], words: [] });
// "rent" and "evictions" are tier 1 (always listed); the rest are narrower record sets.
const datasets = [ds("rent", "Median gross rent"), ds("evictions"), ds("ev-stations", "NYC EV Fleet Station Network"), ds("fire-houses", "FDNY Firehouse Listing"), ds("wifi", "NYC Wi-Fi Hotspot Locations")];
const cat: AskCatalog = { version: "v1", datasets, byId: new Map(datasets.map((d) => [d.id, d])), places: { tract: {}, nta: {}, borough: {} } };

/** A fake embedding: one axis per topic word, so similarity is predictable. */
const AXES = ["station", "fire", "wifi"];
const fake = (calls: string[][] = []): Embed => async (texts) => {
  calls.push(texts);
  return texts.map((t) => {
    const l = t.toLowerCase();
    const v = AXES.map((w) => (l.includes(w) ? 1 : 0));
    return [...v, ...Array.from({ length: 765 }, () => 0.01)];
  });
};

describe("vectors", () => {
  test("truncate keeps 256 dimensions at unit length", () => {
    const v = truncate(Array.from({ length: 768 }, (_, i) => (i < 256 ? 2 : 9)));
    expect(v.length).toBe(256);
    expect(Math.hypot(...v)).toBeCloseTo(1, 5);
  });

  test("both embedding response shapes read as one vector per text", () => {
    expect(vectorsOf({ data: [{ embedding: [1, 2] }, { embedding: [3] }] }, 2)).toEqual([[1, 2], [3]]);
    expect(vectorsOf({ data: [[1, 2]] }, 1)).toEqual([[1, 2]]);
    expect(() => vectorsOf({ data: [] }, 1)).toThrow();
  });

  test("cards and queries use EmbeddingGemma's retrieval prompts", () => {
    expect(cardText(ds("wifi", "NYC Wi-Fi Hotspot Locations"))).toStartWith("title: NYC Wi-Fi Hotspot Locations | text: ");
    expect(queryText("where is free wifi")).toBe("task: search result | query: where is free wifi");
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
    expect(await similar(cat, async () => { throw new Error("down"); }, "fire stations")).toBeUndefined();
    const slow: Embed = (t) => new Promise((r) => setTimeout(() => r(t.map(() => [1])), 200));
    expect(await similar({ ...cat, version: "slow" }, slow, "fire stations", 20)).toBeUndefined();
    expect(await similar(cat, undefined, "fire stations")).toBeUndefined();
  });
});

describe("shortlist by meaning", () => {
  test("a close narrower match joins the list even with no shared words", () => {
    const { list, narrow } = shortlist(cat, "where can I plug in my car", [["ev-stations", 0.71], ["fire-houses", 0.32], ["wifi", 0.3]]);
    expect(list.map((d) => d.id)).toContain("ev-stations");
    expect([...narrow]).toEqual(["ev-stations"]);
  });

  test("matches below the floor, or far behind the best, stay out", () => {
    const low = shortlist(cat, "rent in Bushwick", [["wifi", SIM_MIN - 0.01]]);
    expect(low.narrow.size).toBe(0);
    const band = shortlist(cat, "fire", [["fire-houses", 0.8], ["wifi", 0.8 - SIM_BAND - 0.01]]);
    expect([...band.narrow]).toEqual(["fire-houses"]);
  });

  test("tier 1 datasets are never counted as narrower, and no similarities means words only", () => {
    expect(shortlist(cat, "x", [["rent", 0.9]]).narrow.size).toBe(0);
    expect(shortlist(cat, "fdny firehouse listing").narrow.has("fire-houses")).toBe(true);
  });
});
