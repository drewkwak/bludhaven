import { expect, test } from "bun:test";
import { stabLosses } from "../src/lib/stabilized";

test("largest losses first, small places and gaps left out, gains at the end", () => {
  const rows = stabLosses(
    ["a", "b", "c", "d", "e"],
    [1000, 500, 50, null, 300],
    [700, 100, 0, 10, 400],
  );
  expect(rows.map((r) => r.id)).toEqual(["b", "a", "e"]);
  expect(rows[0]).toEqual({
    id: "b",
    first: 500,
    last: 100,
    lost: 400,
    share: 0.8,
  });
  expect(rows[2]!.lost).toBe(-100);
});

import { stabQuery } from "../src/lib/askLocal";
test("stabilized-loss questions, not this building's", () => {
  expect(
    stabQuery("Where are rent-stabilized units disappearing?")?.measures,
  ).toEqual([{ dataset: "rentstab", cat: "lost" }]);
  expect(
    stabQuery("which neighborhoods lost the most stabilized apartments"),
  ).toBeDefined();
  expect(stabQuery("is my apartment rent stabilized")).toBeUndefined();
});

import { newHomesQuery } from "../src/lib/askLocal";
test("new apartments, not affordable or this building", () => {
  expect(
    newHomesQuery("Where are new apartments being built?")?.measures,
  ).toEqual([{ dataset: "housing-database-project-level", cat: "net_units" }]);
  expect(
    newHomesQuery("which neighborhoods built the most new housing"),
  ).toBeDefined();
  expect(
    newHomesQuery("where is affordable housing being built"),
  ).toBeUndefined();
  expect(
    newHomesQuery("is there construction planned next door"),
  ).toBeUndefined();
});
