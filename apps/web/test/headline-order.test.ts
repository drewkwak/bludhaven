// What leads the home report (Nov 30 sample of 13 buildings): the surprise, not the routine.
import { describe, expect, test } from "bun:test";
import { candidates, statusCandidates, type HomeFacts, type Headline } from "../src/features/dossier/headlines";
import { pickHeadlines } from "../src/features/dossier/headlineSun";
import { diverse } from "../src/features/dossier/headlines";
import { lifeOf } from "../src/features/dossier/life";
import { monthIndex, type Lot } from "@bludhaven/schema/building";

const END = monthIndex(2026, 11);
const lot = (x: Partial<Lot> = {}): Lot =>
  ({
    a: "1 EXAMPLE PLACE",
    z: "10009",
    t: null,
    u: 343,
    ut: 343,
    y: 1952,
    f: 16,
    c: "D4",
    lu: "2",
    lon: null,
    lat: null,
    e: {},
    ...x,
  }) as Lot;
const base = (x: Partial<HomeFacts> = {}): HomeFacts => ({ bbl: "1005510001", lot: lot(), end: END, ...x });
const score = (f: HomeFacts, key: string) => candidates(f).find((h) => h.key === key)!.score;
const h = (key: string, tag: string, s: number): Headline => ({
  key,
  tag,
  tone: "typical",
  title: key,
  body: "",
  href: "#",
  go: "",
  score: s,
});

describe("hazards by the building's size", () => {
  test("a few open in a 343-home building no longer outrank everything", () => {
    expect(score(base({ open: { all: 22, c: 3 } }), "hazard")).toBeLessThan(85);
  });
  test("many for the size, or any in a small building, still lead", () => {
    expect(score(base({ open: { all: 16, c: 9 }, lot: lot({ u: 435 }) }), "hazard")).toBeGreaterThanOrEqual(92);
    expect(score(base({ open: { all: 1, c: 1 }, lot: lot({ u: 12 }) }), "hazard")).toBeGreaterThanOrEqual(92);
  });
});

test("a building going up no taller than this one ranks low", () => {
  const p = (stories: number) =>
    score(
      base({ planned: { stories, distM: 93, side: "north", status: "approved" } as HomeFacts["planned"] }),
      "planned",
    );
  expect(p(4)).toBeLessThan(55);
  expect(p(30)).toBeGreaterThan(75);
});

test("a lower building next door doesn't say to check the light (QA re-test 52)", () => {
  const body = (stories: number) =>
    candidates(base({ planned: { stories, distM: 93, side: "north", status: "approved" } as HomeFacts["planned"] })).find(
      (h) => h.key === "planned",
    )!.body;
  expect(body(4)).not.toContain("check what it would do");
  expect(body(4)).toContain("lower than this building");
  expect(body(30)).toContain("check what it would do to your light");
});

describe("the worst-buildings program", () => {
  const st = { aep: { start: "2024-01-31", status: "AEP Discharged", end: "2024-09-09" } };
  test("let out in the last few years: a headline that says so", () => {
    const a = statusCandidates(st as never, END, 403).find((x) => x.key === "aep")!;
    expect(a.title).toContain("until September 2024");
  });
  test("the timeline says when it left", () => {
    expect(lifeOf(lot(), st as never, null, false, 2026).map((e) => e.text)).toContain(
      "Let out of the worst-buildings program after repairs.",
    );
  });
});

describe("the first lines cover different things", () => {
  test("a topic's second line waits behind the next topic", () => {
    expect(
      diverse([h("lost", "rent", 85), h("taxbreak", "rent", 79), h("heat", "winter heat", 75)]).map((x) => x.key),
    ).toEqual(["lost", "heat", "taxbreak"]);
  });
  test("something urgent keeps its place", () => {
    expect(
      pickHeadlines([h("hazard", "right now", 99), h("vacate", "right now", 92), h("rats", "pests", 84)]).map(
        (x) => x.key,
      ),
    ).toEqual(["hazard", "vacate", "rats"]);
  });
});

describe("a lapsed HPD registration", () => {
  const reg = (end: string) => ({ reg: { end } }) as never;
  test("a rental whose registration ran out over half a year ago says so", () => {
    const h = statusCandidates(reg("2025-09-01"), END, 6, "rental").find((x) => x.key === "reg")!;
    expect(h.title).toContain("September 2025");
    expect(h.body).toContain("can't evict a tenant for unpaid rent");
  });
  test("not in the months after the September 1 renewal date, not for co-ops, not under 3 homes", () => {
    expect(statusCandidates(reg("2026-09-01"), END, 80, "rental").some((x) => x.key === "reg")).toBe(false);
    expect(statusCandidates(reg("2017-09-01"), END, 84, "coop").some((x) => x.key === "reg")).toBe(false);
    expect(statusCandidates(reg("2017-09-01"), END, 2, "rental").some((x) => x.key === "reg")).toBe(false);
  });
});
