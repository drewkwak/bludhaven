// The stack's scatter picks out the areas that pass every layer.
import { describe, expect, test } from "bun:test";
import type { ChainOut, ChainRow, Link } from "../src/lib/chain";
import { mapDigits, scatterOf } from "../src/lib/chainScatter";

const row = (id: string, a: number, b: number, kept: boolean): ChainRow => ({
  id,
  name: id,
  boro: "1",
  vals: [a, b],
  kept,
  through: kept ? 2 : 0,
});
const out = (rows: ChainRow[]): ChainOut => ({
  grain: "zip",
  steps: [],
  rows,
  kept: rows.filter((r) => r.kept).length,
  eligible: rows.length,
  links: [],
  sameSource: false,
});
const link: Link = { step: 1, rho: 0.5, n: 3, word: "moderate", boros: [], of: 1, above: 1, ratio: null };

describe("scatterOf", () => {
  test("marks the areas that pass every layer when the layers cut some", () => {
    const d = scatterOf(
      {
        grain: "zip",
        out: out([row("a", 1, 2, true), row("b", 3, 1, false), row("c", 2, 3, false)]),
        labels: ["Rats", "Heat"],
      },
      link,
    );
    expect(d?.points.filter((p) => p.on === true).map((p) => p.id)).toEqual(["a"]);
  });
  test("marks none when every area passes", () => {
    const d = scatterOf(
      { grain: "zip", out: out([row("a", 1, 2, true), row("b", 3, 1, true)]), labels: ["Rats", "Heat"] },
      link,
    );
    expect(d?.points.some((p) => p.on === true)).toBe(false);
  });
});

describe("mapDigits", () => {
  test("rates in the hundreds read whole; small rates keep a decimal; counts are whole", () => {
    expect(mapDigits(false, [185, 332.4, 443.9, 12])).toBe(0);
    expect(mapDigits(false, [1.4, 3.2, 150])).toBe(1);
    expect(mapDigits(true, [1.4, 3.2])).toBe(0);
  });
});
