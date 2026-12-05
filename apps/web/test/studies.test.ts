import { describe, expect, test } from "bun:test";
import { ALL_STUDY_CARDS, HIDDEN_STUDIES, STUDY_CARDS, studiesFor } from "../src/features/studies/cards";
import { studyAsked } from "../src/features/studies/asked";
import { STUDIES, studyOf, studyPath, type EventStudy, type MythStudy, type SeasonStudy } from "../src/features/studies/data.server";

const ev = (slug: string) => studyOf(slug) as EventStudy;
const season = () => studyOf("cheapest-month-to-rent") as SeasonStudy;

describe("studies", () => {
  test("each study has a year either side of the event for both groups", () => {
    for (const st of STUDIES) {
      if (st.kind !== "event") continue;
      expect(st.months.sold).toHaveLength(25);
      expect(st.months.control).toHaveLength(25);
    }
  });
  test("slugs are unique and resolve", () => {
    expect(new Set(STUDIES.map((s) => s.slug)).size).toBe(STUDIES.length);
    for (const st of STUDIES) expect(studyOf(st.slug)).toBe(st);
    expect(studyOf("nope")).toBeNull();
    expect(studyPath("a")).toBe("/s/a");
  });
  test("the sale study stays a draft until it is approved", () => {
    expect(studyOf("building-sales-and-construction")?.approved).toBe(false);
  });
  test("the headline ratio matches the chart: bought buildings, year after over year before", () => {
    const st = ev("building-sales-and-construction");
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    const after = sum(st.months.sold.slice(13)) / sum(st.months.sold.slice(0, 12));
    expect(Math.abs(after - st.ratio)).toBeLessThan(0.5);
    expect(sum(st.months.control.slice(13)) / sum(st.months.control.slice(0, 12))).toBeLessThan(1.1);
  });
});

describe("where the sale study leads", () => {
  test("bought buildings lose more stabilized apartments than unsold ones, and more again with any complaint", () => {
    const [unsold, none, ...some] = ev("building-sales-and-construction").leads!.rows;
    expect(none!.share).toBeGreaterThan(unsold!.share);
    for (const r of some) expect(r.share).toBeGreaterThan(none!.share);
  });
});

describe("the cheapest month to rent", () => {
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  test("stays a draft until it is approved", () => {
    expect(season().approved).toBe(false);
  });
  test("every monthly series has twelve months, and the rent series average to the trend", () => {
    const st = season();
    for (const a of [st.rent.long, st.rent.recent, st.listings, st.cuts]) expect(a).toHaveLength(12);
    expect(Math.abs(sum(st.rent.long) / 12)).toBeLessThan(0.05);
    expect(Math.abs(sum(st.rent.recent) / 12)).toBeLessThan(0.05);
  });
  test("the headline gap is the chart's lowest month to its highest", () => {
    const { long } = season().rent;
    expect(Math.round(Math.max(...long) - Math.min(...long))).toBe(season().figure);
  });
  test("winter is the cheap end and summer the dear end of the chart", () => {
    const { long } = season().rent;
    const at = (i: number[]) => sum(i.map((m) => long[m]!)) / i.length;
    expect(at([0, 1])).toBeLessThan(at([6, 7]));
  });
  test("neighborhoods are sorted from the biggest winter saving, and counts fit their years", () => {
    const rows = season().places.rows;
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.gap).toBeGreaterThanOrEqual(rows[i - 1]!.gap);
    for (const r of rows) expect(r.won).toBeLessThanOrEqual(r.years);
  });
});

test("the stabilized lead explains the routes and what the data cannot say", () => {
  const r = ev("building-sales-and-construction").leads?.routes;
  expect(r?.items.length).toBeGreaterThanOrEqual(4);
  expect(r?.limits).toContain("not which");
});

describe("is Greenpoint toxic", () => {
  const st = () => studyOf("is-greenpoint-toxic") as MythStudy;
  test("is listed: approved", () => {
    expect(st().kind).toBe("myth");
    expect(st().approved).toBe(true);
  });
  test("checks the claims people make, with myths and truths both", () => {
    const v = st().claims.map((c) => c.verdict);
    expect(v.length).toBeGreaterThanOrEqual(5);
    expect(v).toContain("myth");
    expect(v).toContain("true");
    for (const c of st().claims) expect(c.evidence.length).toBeGreaterThan(0);
  });
  test("every block tells a renter what to do", () => {
    for (const b of st().blocks.rows) expect(b.todo.length).toBeGreaterThan(20);
  });
  test("ranks fit the neighborhoods counted, and the headline matches the first measure", () => {
    for (const r of st().measures.rows) if (r.rank) expect(r.rank).toBeLessThanOrEqual(r.of!);
    expect(st().figure).toBe(`${Math.round(st().measures.rows[0]!.place)}%`);
  });
});

describe("study cards", () => {
  test("a hidden study is off the list, its place pages and search", () => {
    for (const slug of HIDDEN_STUDIES) {
      const card = ALL_STUDY_CARDS.find((c) => c.slug === slug);
      expect(card).toBeDefined();
      expect(STUDY_CARDS.some((c) => c.slug === slug)).toBe(false);
      for (const nta of card?.nta ?? []) expect(studiesFor({ nta }).map((c) => c.slug)).not.toContain(slug);
    }
    if (HIDDEN_STUDIES.has("is-greenpoint-toxic")) expect(studyAsked("is greenpoint toxic")).toBeUndefined();
  });
  test("every card is an approved study, and every approved study has a card", () => {
    for (const c of ALL_STUDY_CARDS) expect(studyOf(c.slug)?.approved).toBe(true);
    for (const st of STUDIES) if (st.approved) expect(ALL_STUDY_CARDS.some((c) => c.slug === st.slug)).toBe(true);
  });
  test("Greenpoint's pages, its ZIP and its tracts link the study; other places don't", () => {
    expect(studiesFor({ nta: "BK0101" }, ALL_STUDY_CARDS).map((c) => c.slug)).toContain("is-greenpoint-toxic");
    expect(studiesFor({ zip: "11222" }, ALL_STUDY_CARDS).map((c) => c.slug)).toContain("is-greenpoint-toxic");
    expect(studiesFor({ nta: "BK0102", zip: "11211" }, ALL_STUDY_CARDS).map((c) => c.slug)).not.toContain("is-greenpoint-toxic");
    expect(studiesFor({ nta: "BK0601" }, ALL_STUDY_CARDS).map((c) => c.slug)).not.toContain("you-might-be-rent-stabilized");
    expect(studiesFor({}, ALL_STUDY_CARDS)).toHaveLength(0);
  });
  test("questions about pollution in Greenpoint ask for it; other Greenpoint questions don't", () => {
    for (const q of ["is greenpoint toxic?", "Greenpoint pollution", "was greenpoint built on a landfill", "is the tap water in greenpoint safe", "newtown creek", "oil spill 11222"])
      expect(studyAsked(q, ALL_STUDY_CARDS)?.slug).toBe("is-greenpoint-toxic");
    for (const q of ["greenpoint rent", "rats in greenpoint", "is bushwick toxic", "greenpoint"]) expect(studyAsked(q, ALL_STUDY_CARDS)).toBeUndefined();
  });
});

describe("the renter studies", () => {
  const myth = (slug: string) => studyOf(slug) as MythStudy;
  test("both are listed, with a card, and every claim has its evidence", () => {
    for (const slug of ["you-might-be-rent-stabilized", "the-building-not-the-block"]) {
      const st = myth(slug);
      expect(st.kind).toBe("myth");
      expect(st.approved).toBe(true);
      expect(ALL_STUDY_CARDS.some((c) => c.slug === slug)).toBe(true);
      for (const c of st.claims) expect(c.evidence.length).toBeGreaterThan(0);
      for (const b of st.blocks.rows) expect(b.todo.length).toBeGreaterThan(20);
      expect(st.notShown.length).toBeGreaterThan(40);
    }
  });
  test("the stabilized table is sorted by share, ranks fit, and the typical share is the same on every row", () => {
    const rows = myth("you-might-be-rent-stabilized").measures.rows;
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.place).toBeLessThanOrEqual(rows[i - 1]!.place);
    for (const r of rows) expect(r.rank!).toBeLessThanOrEqual(r.of!);
    expect(new Set(rows.map((r) => r.typical)).size).toBe(1);
  });
  test("the building study's top 2% always draws far more than its share of homes", () => {
    for (const r of myth("the-building-not-the-block").measures.rows) {
      expect(r.place).toBeGreaterThan(r.typical * 4);
      expect(r.extra).toMatch(/^\d+%$/);
    }
  });
});
