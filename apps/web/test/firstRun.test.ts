// What the command line does with the first things people type (an address in a sentence, a ZIP).
import { describe, expect, test } from "bun:test";
import { addressesIn } from "../src/lib/askLocal";
import { zipOnly } from "../src/lib/parse";

describe("an address inside a sentence goes to the address", () => {
  test.each([
    ["is 350 5th avenue a good building to rent in?", "350 5th avenue"],
    ["who owns 350 5th ave brooklyn", "350 5th ave"],
    ["is 350 5th avenue brooklyn a good building", "350 5th avenue"],
  ])("%s", (q, a) => expect(addressesIn(q)).toEqual([a]));
  test("questions without an address stay with the parser", () => {
    for (const q of [
      "rent in astoria",
      "evictions in 2024",
      "rats in bushwick",
      "where did rent rise fastest since 2010",
    ])
      expect(addressesIn(q)).toEqual([]);
  });
});

describe("a ZIP code alone opens its page", () => {
  test.each([
    ["10001", "10001"],
    [" zip 10001 ", "10001"],
    ["ZIP code 10001", "10001"],
  ])("%s", (q, z) => expect(zipOnly(q)).toBe(z));
  test("a ZIP inside a question is not a ZIP page", () => {
    for (const q of ["rent in 10001", "10001 evictions", "1000", "100010"]) expect(zipOnly(q)).toBeUndefined();
  });
});

describe("the examples under the command line", () => {
  test("address examples are read as addresses, the rest are not", async () => {
    const { EXAMPLES } = await import("../src/lib/examples");
    const { looksLikeAddress } = await import("../src/lib/parse");
    for (const x of EXAMPLES) {
      const isAddress = looksLikeAddress(x.q) || addressesIn(x.q).length > 0;
      expect([x.q, isAddress]).toEqual([x.q, x.kind === "address" || x.kind === "sun"]);
    }
  });
  test("one example of each kind, and never more than eight rows with recent searches", async () => {
    const { EXAMPLES, exampleRows, MAX_ROWS } = await import("../src/lib/examples");
    expect(new Set(EXAMPLES.map((x) => x.kind)).size).toBe(EXAMPLES.length);
    const all = { help: {} };
    expect(exampleRows([], all).length).toBeLessThanOrEqual(MAX_ROWS);
    const rows = exampleRows(["a", "b", "c", "d", "Astoria"], all);
    expect(rows.length).toBeLessThanOrEqual(MAX_ROWS);
    expect(rows.filter((x) => x.kind === "recent").map((x) => x.q)).toEqual(["a", "b", "c"]);
    // An example just searched is not offered again under it.
    expect(exampleRows(["astoria"], all).filter((x) => x.q === "Astoria")).toHaveLength(0);
  });
});

describe("every example lands", () => {
  test("each example, in both languages and for a place in view, is on a golden search list and answered right", async () => {
    const { EXAMPLES, exampleRows } = await import("../src/lib/examples");
    const en: Record<string, string> = (await import("../evals/search/baseline.json")).default;
    const es: Record<string, string> = (await import("../evals/search/baseline.es.json")).default;
    const right = (floor: Record<string, string>, q: string) =>
      Object.entries(floor).some(([k, v]) => k.toLowerCase() === q.toLowerCase() && v === "right");
    const missed: string[] = [];
    const place = exampleRows([], {}, { name: "Greenpoint", building: false })[0]!;
    for (const x of [...EXAMPLES, { ...place, es: "¿Es seguro Greenpoint?" }]) {
      if (!right(en, x.q)) missed.push(x.q);
      if (x.es && !right(es, x.es)) missed.push(x.es);
    }
    expect(missed).toEqual([]);
  });
});
