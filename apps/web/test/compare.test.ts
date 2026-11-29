import { describe, expect, test } from "bun:test";
import { comparable } from "../src/features/place/comparable";

describe("compare", () => {
  test("keeps record types and leaves out lists of places", () => {
    expect(comparable("hpd")).toBe(true);
    expect(comparable("311x")).toBe(true);
    for (const ds of ["pluto", "subway", "citibike", "trees", "311", "geo"])
      expect(comparable(ds)).toBe(false);
  });
});
