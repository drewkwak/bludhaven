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

describe("a question naming a restaurant and its street (QA-349)", () => {
  const signs: NameEntry[] = [
    ["40575863", "FAMOUS JOE'S PIZZA", "7 CARMINE STREET, Manhattan", "A"],
    ["50037645", "JOE'S PIZZA", "216 BEDFORD AVENUE, Brooklyn", "A"],
    ["50087744", "JOE'S PIZZA", "124 FULTON STREET, Manhattan", "A"],
  ];
  const signFiles = { manifest: files.manifest, read: async <T>() => signs as T };
  test("opens the location on that street, though its sign has a word more", async () => {
    expect(await nameMatch("Is Joe's Pizza, Carmine St clean?", signFiles)).toEqual({ id: "40575863" });
  });
  test("a question with no street still asks which", async () => {
    const m = await nameMatch("is joe's pizza clean", signFiles);
    expect(m && "which" in m).toBe(true);
  });
});
