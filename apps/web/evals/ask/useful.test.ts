import { describe, expect, test } from "bun:test";
import { OPS } from "@bludhaven/schema";
import { USEFUL, usefulTotal } from "./useful";

describe("usefulness set", () => {
  test("fifty numbered questions, each with an ideal in the grammar", () => {
    expect(USEFUL.map((c) => c.n)).toEqual(
      Array.from({ length: 50 }, (_, i) => i + 1),
    );
    for (const c of USEFUL) {
      expect(OPS).toContain(c.ideal.op);
      expect(c.ideal.measures.length).toBeGreaterThan(0);
      expect(c.today.score).toBeGreaterThanOrEqual(0);
      expect(c.today.score).toBeLessThanOrEqual(6);
    }
    expect(usefulTotal()).toBeLessThanOrEqual(300);
  });
});
