// A landlord typed by name finds its owner network, by the network's own name or an organization's.
import { describe, expect, test } from "bun:test";
import { landlordAsked, landlordsNamed, type LandlordFiles, type LandlordRow } from "../src/lib/landlordName";

const files = (rows: Record<string, LandlordRow[]>): LandlordFiles => ({
  dir: async () => "landlords/names/",
  rows: async (path) => rows[path.replace("landlords/names/", "").replace(".json", "")] ?? [],
});
const pi: LandlordRow[] = [
  ["Pinnacle Group", "aaaaaaaaaa", 120, 9000],
  ["Pinnacle Management Corp", "aaaaaaaaaa", 120, 9000, 1],
  ["Pine Hill Management Inc", "bbbbbbbbbb", 12, 300, 1],
  ["Pinnacle Bagels LLC", "cccccccccc", 1, 0],
];

describe("landlord names", () => {
  test("a name, with or without asking words, finds the network once, by its own name", async () => {
    const f = files({ pi });
    expect((await landlordsNamed("Pinnacle Group", f)).map((h) => [h.id, h.name])).toEqual([
      ["aaaaaaaaaa", "Pinnacle Group"],
    ]);
    expect((await landlordsNamed("pinnacle landlord", f)).map((h) => h.id)).toEqual(["aaaaaaaaaa", "cccccccccc"]);
    expect((await landlordsNamed("who owns Pinnacle Management", f)).map((h) => h.name)).toEqual([
      "Pinnacle Management Corp",
    ]);
  });
  test("the last word may be cut short", async () => {
    expect((await landlordsNamed("pine hill manag", files({ pi }))).map((h) => h.id)).toEqual(["bbbbbbbbbb"]);
  });
  test("generic words alone, or asking words alone, find nothing", async () => {
    const f = files({ pi, ma: pi });
    expect(await landlordsNamed("management company", f)).toEqual([]);
    expect(await landlordsNamed("worst landlords", f)).toEqual([]);
  });
  test("asking words say a landlord is wanted", () => {
    expect(landlordAsked("pinnacle landlord")).toBe(true);
    expect(landlordAsked("Acme Realty")).toBe(true);
    expect(landlordAsked("joe's pizza")).toBe(false);
  });
});
