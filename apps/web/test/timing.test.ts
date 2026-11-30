import { describe, expect, test } from "bun:test";
import { heaviest } from "../src/lib/timing.server";

describe("heaviest", () => {
  test("names the three largest and three slowest reads", () => {
    const each: [string, number, number][] = [
      ["profiles/lotstatus/v-1/3/301.json", 900 * 1024, 40],
      ["manifests/geo.json", 2 * 1024, 300],
      ["sets/a.json", 10 * 1024, 5],
      ["sets/b.json", 20 * 1024, 120],
    ];
    const [big, slow] = heaviest(each);
    expect(big).toBe('big;desc="profiles/lotstatus/301.json:900KB sets/b.json:20KB sets/a.json:10KB"');
    expect(slow).toBe('slow;desc="manifests/geo.json:300ms sets/b.json:120ms profiles/lotstatus/301.json:40ms"');
  });
  test("nothing read, nothing said", () => expect(heaviest([])).toEqual([]));
});
