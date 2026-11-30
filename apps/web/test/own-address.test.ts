// The home report's first screen for ordinary apartment buildings (Nov 30 audit of 20 homes).
import { expect, test } from "bun:test";
import { aOrAn, candidates, type HomeFacts } from "../src/features/dossier/headlines";
import { monthIndex, type Lot } from "@bludhaven/schema/building";

const END = monthIndex(2026, 11);
const lot = (x: Partial<Lot> = {}): Lot =>
  ({
    a: "1 EXAMPLE PLACE",
    z: "10009",
    t: null,
    u: 55,
    ut: 55,
    y: 1934,
    f: 6,
    c: "D1",
    lu: "2",
    lon: null,
    lat: null,
    e: {},
    ...x,
  }) as Lot;
const heat = (n: number, homes = 55): HomeFacts => ({
  bbl: "4000010001",
  end: END,
  // n complaints in January 2026, the last full heat season.
  lot: lot({ u: homes, ut: homes, e: { "hpdcomp:HEAT/HOT WATER": [monthIndex(2026, 1), n] } }),
});
const find = (f: HomeFacts, key: string) => candidates(f).find((h) => h.key === key);

test("a few heat complaints for the size are said, but don't lead", () => {
  const h = find(heat(4), "heat")!;
  expect(h.score).toBeLessThan(62);
  expect(h.body).toContain("most apartment buildings had none");
});

test("many heat complaints for the size still lead", () => {
  const h = find(heat(20), "heat")!;
  expect(h.score).toBeGreaterThanOrEqual(80);
  expect(h.body).toContain("That's a lot");
});

test("a building next door reads with the right article", () => {
  const title = (stories: number) =>
    find(
      { ...heat(0), planned: { stories, distM: 40, side: "west", status: "permitted" } as HomeFacts["planned"] },
      "planned",
    )!.title;
  expect(title(11)).toMatch(/^An 11-story/);
  expect(title(8)).toMatch(/^An 8-story/);
  expect(title(14)).toMatch(/^A 14-story/);
  expect([18, 80, 110, 7].map(aOrAn)).toEqual(["An", "An", "A", "A"]);
});
