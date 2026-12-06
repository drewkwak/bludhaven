import { expect, test } from "bun:test";
import { split } from "./e2e-shards";

test("every test lands in exactly one shard", () => {
  const ids = Array.from({ length: 50 }, (_, i) => `t${i}`);
  const shards = split(ids, { t1: 9, t2: 3 }, 5);
  expect(shards.flat().sort()).toEqual([...ids].sort());
});

test("slow tests spread out instead of piling into one shard", () => {
  const seconds: Record<string, number> = { a: 10, b: 10, c: 10, d: 1, e: 1, f: 1 };
  const shards = split(Object.keys(seconds), seconds, 3);
  const totals = shards.map((s) => s.reduce((n, id) => n + (seconds[id] ?? 0), 0));
  expect(totals).toEqual([11, 11, 11]);
});

test("a test missing from the durations counts as the median", () => {
  const shards = split(["new", "a", "b"], { a: 5, b: 1 }, 2);
  expect(shards.find((s) => s.includes("a"))).not.toContain("new");
});
