import { describe, expect, test } from "bun:test";
import type { StoryCard } from "../src/features/stories/list";
import { STORIES } from "../src/features/stories/list";
import {
  boroCode,
  buildingWant,
  PAGE_KINDS,
  placeWant,
  relatedStories,
  TOPICS,
  type Want,
} from "../src/features/stories/related";

const card = (path: string, date: string, tags: Pick<StoryCard, "on" | "topics" | "areas">): StoryCard => ({
  path,
  title: path,
  dek: "",
  date,
  cover: "",
  coverAlt: "",
  card: "",
  ...tags,
});

const heatOld = card("/s/heat-old", "2026-10-01", { on: ["building", "place"], topics: ["heat", "housing"] });
const sales = card("/s/sales", "2026-10-02", {
  on: ["building", "place"],
  topics: ["sales", "housing"],
  areas: ["BK1401"],
});
const food = card("/s/food", "2026-10-03", { on: ["biz", "place"], topics: ["restaurants", "pests"] });
const all = [heatOld, sales, food];
const TODAY = "2026-12-12";
const building = (bbl: string, tags: string[] = [], nta = "QN0101") => buildingWant({ bbl, tags, homes: 10, nta });

describe("related stories", () => {
  test("every story says which pages it fits and what it is about, in the known words", () => {
    // A story with no `on` or `topics` would never be linked from a data page.
    for (const s of STORIES) {
      expect(s.on?.length, s.path).toBeGreaterThan(0);
      expect(s.topics?.length, s.path).toBeGreaterThan(0);
      for (const k of s.on ?? []) expect(PAGE_KINDS as readonly string[]).toContain(k);
      for (const t of s.topics ?? []) expect(TOPICS as readonly string[]).toContain(t);
      for (const a of s.areas ?? []) expect(a).toMatch(/^(MN|BX|BK|QN|SI)\d{4}$/);
    }
  });

  test("a restaurant gets the restaurant story; a building never does", () => {
    const biz: Want = { kind: "biz", topics: { restaurants: 2, pests: 2 }, key: "/biz/1" };
    expect(relatedStories(biz, all, TODAY).map((s) => s.path)).toEqual(["/s/food"]);
    expect(relatedStories(building("1000010001", ["pests"]), all, TODAY).map((s) => s.path)).not.toContain("/s/food");
  });

  test("a page with nothing a story is about shows none, not an unrelated one", () => {
    expect(relatedStories({ kind: "biz", topics: {}, key: "/biz/2" }, all, TODAY)).toEqual([]);
    expect(relatedStories(buildingWant({ bbl: "1000010001", tags: [], homes: 0 }), all, TODAY)).toEqual([]);
  });

  test("a building's own headlines decide: a winter of heat complaints puts the heat story first", () => {
    const got = relatedStories(building("1000010001", ["winter heat"]), all, TODAY);
    expect(got[0]?.path).toBe("/s/heat-old");
  });

  test("a story about the page's own neighborhood ranks first there", () => {
    expect(relatedStories(building("3051230001", [], "BK1401"), all, TODAY)[0]?.path).toBe("/s/sales");
  });

  test("a new story on a topic takes over from an older one", () => {
    const heatNew = card("/s/heat-new", "2026-12-10", { on: ["building", "place"], topics: ["heat", "housing"] });
    for (const bbl of ["1000010001", "2000020002", "3000030003", "4000040004"])
      expect(relatedStories(building(bbl, ["winter heat"]), [...all, heatNew], TODAY)[0]?.path).toBe("/s/heat-new");
  });

  test("equally good stories take turns across pages, but one page always shows the same ones", () => {
    const firsts = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const w = building(`10000${String(i).padStart(5, "0")}`);
      const a = relatedStories(w, all, TODAY, 1)[0]?.path ?? "";
      expect(relatedStories(w, all, TODAY, 1)[0]?.path).toBe(a);
      firsts.add(a);
    }
    expect([...firsts].sort()).toEqual(["/s/heat-old", "/s/sales"]);
  });

  test("place pages and borough names", () => {
    expect(boroCode("Staten Island")).toBe("SI");
    expect(boroCode(null)).toBeUndefined();
    expect(placeWant({ key: "/n/BK0301", nta: "BK0301" }).boro).toBe("BK");
    expect(relatedStories(placeWant({ key: "/n/BK0301", nta: "BK0301" }), all, TODAY)).toHaveLength(2);
  });
});
