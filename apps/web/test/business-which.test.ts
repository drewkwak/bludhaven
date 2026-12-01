// A chain named in full ("sugarfish") asks which location, and the line comes with the locations to
// pick from: a line that names a list is never shown without it.
import { describe, expect, test } from "bun:test";
import type { NameEntry } from "@bludhaven/schema/businesses";
import { nameMatch } from "../src/lib/businessName";

const rows: NameEntry[] = [
  ["11", "SUGARFISH", "33 E 20TH ST, Manhattan", "A"],
  ["12", "SUGARFISH", "202 MOTT ST, Manhattan", "A"],
  ["13", "SUGARFISH", "88 N 6TH ST, Brooklyn", "A"],
  ["14", "SUGAR HILL CAFE", "1 X ST, Manhattan", "A"],
];
const files = {
  manifest: async () => ({ files: { names: "names/" } }) as never,
  read: async <T>() => rows as T,
};

describe("a chain named in full", () => {
  test("lists every location with the line asking which", async () => {
    const m = await nameMatch("sugarfish", files);
    expect(m && "which" in m).toBe(true);
    if (!m || !("which" in m)) return;
    expect(m.which).toMatch(/3 locations\. Which one\?/);
    expect(m.branches.map((b) => b.id)).toEqual(expect.arrayContaining(["11", "12", "13"]));
    expect(m.branches).toHaveLength(3);
    expect(m.branches[0]!.label).toMatch(/^Sugarfish, /);
  });
  test("a street picks one", async () => {
    expect(await nameMatch("sugarfish mott", files)).toEqual({ id: "12" });
  });
});
