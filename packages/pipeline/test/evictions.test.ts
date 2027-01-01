import { describe, expect, test } from "bun:test";
import { LOT_PULLS } from "../src/buildings/sources";
import { BOROID } from "../src/cubes/events/build";
import { Duck } from "../src/duck";
import { RECORD_SOURCES } from "../src/sets/lotrecords";
import { checkEvictionKinds, EVICTIONS, RESIDENTIAL_EVICTION, unknownKinds } from "../src/sources/socrata/evictions";
import { EVENT_SOURCES } from "../src/sources/socrata/pull";

const kinds = (rows: [string | null, number][]) =>
  rows.map(([k, n]) => ({ residential_commercial_ind: k, n: String(n) }));

describe("residential evictions", () => {
  test("the map, the building counts and the named records share one filter", () => {
    const filters = [...LOT_PULLS, ...RECORD_SOURCES, ...EVENT_SOURCES]
      .filter((s) => s.id === EVICTIONS)
      .map((s) => s.where);
    expect(filters).toEqual([RESIDENTIAL_EVICTION, RESIDENTIAL_EVICTION, RESIDENTIAL_EVICTION]);
  });
  test("both spellings count, commercial ones don't", async () => {
    const d = await Duck.open();
    const rows = await d.all<{ k: string }>(
      `SELECT residential_commercial_ind k FROM (VALUES ('Residential'), ('R'), ('r '), ('Commercial'), ('C'), (NULL)) t(residential_commercial_ind) WHERE ${RESIDENTIAL_EVICTION}`,
    );
    d.close();
    expect(rows.map((r) => r.k)).toEqual(["Residential", "R", "r "]);
  });
  test("a kind the filter doesn't know stops the pull; a few stray rows don't", async () => {
    const known: [string | null, number][] = [
      ["Residential", 122_724],
      ["R", 4188],
      ["Commercial", 11_780],
      ["C", 296],
    ];
    expect(unknownKinds(kinds(known))).toEqual([]);
    expect(unknownKinds(kinds([...known, [null, 3]]))).toEqual([]);
    expect(unknownKinds(kinds([...known, ["RES", 400]]))).toEqual(["RES"]);
    expect(checkEvictionKinds(async () => kinds([["RES", 400]]))).rejects.toThrow("unknown residential_commercial_ind");
  });
  test("boroughs written as counties land in the same county", async () => {
    const d = await Duck.open();
    const rows = await d.all<{ c: string }>(
      `SELECT ${BOROID} c FROM (VALUES ('BROOKLYN'), ('KINGS'), ('MANHATTAN'), ('NEW YORK'), ('STATEN ISLAND'), ('RICHMOND')) t(b)`,
    );
    d.close();
    expect(rows.map((r) => r.c)).toEqual(["36047", "36047", "36061", "36061", "36085", "36085"]);
  });
});
