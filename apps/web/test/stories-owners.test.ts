import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isStory, isStorySpanish, storyAt, storySpanish } from "../src/features/stories/paths";
import stories from "../src/features/stories/stories.json";
import { join } from "node:path";
import { HOME_STORIES, liveStories, STORIES, storyDay } from "../src/features/stories/list";
import { storiesAsked } from "../src/lib/storiesAsked";
import { goTarget } from "../src/features/stories/go";
import { CITY_FRAME, cityXY, type NetworkKey } from "@bludhaven/schema/owners";
import { drawGround, GROUND_BOUNDS } from "../src/features/owners/ground";
import { worldX, worldY } from "../src/features/poster/geometry";
import { landlordName, linkedBy, networkTitle, keyHeads, keyText } from "../src/features/owners/words";
import { prettyOwner } from "../src/features/dossier/format";
import { lotName, day, FAIL, failing, joinPath, titleCase, toRestaurant, worstFirst } from "../src/features/place/failing";
import { notFoundHeaders, STATUS_HEADER, withPageStatus } from "../src/features/seo/status";
import { RESTAURANT_FIELDS, NO_VALUE } from "@bludhaven/schema";
import { acsRentCap, districtRent, PUMS_MEASURES, type PumsRentSet } from "../src/features/place/pumsRent";
import { medianOfGroups, middleByYear } from "../src/features/timeline/groups";

describe("story", () => {
  const STORIES = stories.map((s) => {
    const slug = s.path.slice("/s/".length);
    return { slug, file: `${slug}.html`, min: 3 };
  });

  test("every story in stories.json has its page, and every page has its entry", () => {
    const pages = readdirSync(new URL("../src/features/stories/", import.meta.url)).filter((f) => f.endsWith(".html"));
    expect(pages.sort()).toEqual(STORIES.map((s) => s.file).sort());
    for (const s of stories) expect(s.path).toMatch(/^\/s\/[a-z0-9-]+$/);
  });

  describe("story addresses", () => {
    test("a story is found with or without a trailing slash", () => {
      for (const { slug } of STORIES) {
        expect(String(storyAt(`/s/${slug}`))).toBe(`/s/${slug}`);
        expect(String(storyAt(`/s/${slug}/`))).toBe(`/s/${slug}`);
      }
      expect(isStory("/s/not-a-story")).toBe(false);
      expect(isStory("/s")).toBe(false);
    });

    test("the Spanish address is told apart from the story, so it can send readers to the English page", () => {
      for (const { slug } of STORIES)
        for (const p of [`/es/s/${slug}`, `/es/s/${slug}/`]) {
          expect(isStorySpanish(p)).toBe(true);
          expect(String(storySpanish(p))).toBe(`/s/${slug}`);
          expect(isStory(p)).toBe(false);
        }
      expect(isStorySpanish("/s/building-sales-and-construction")).toBe(false);
    });
  });

  for (const { slug, file, min } of STORIES) {
    const html = readFileSync(new URL(`../src/features/stories/${file}`, import.meta.url), "utf8");
    const dir = new URL(`../public/s/${slug}/`, import.meta.url);

    describe(`story ${slug}`, () => {
      test("share tags use the origin placeholder and the share image exists", async () => {
        for (const p of ["og:url", "og:image", "twitter:image"])
          expect(html).toMatch(new RegExp(`${p}" content="__ORIGIN__/`));
        expect(html).toContain('property="og:title"');
        expect(html).toContain('property="og:description"');
        expect(await Bun.file(new URL("og.jpg", dir)).exists()).toBe(true);
      });

      test("is indexable and names no domain", () => {
        expect(html).not.toContain('content="noindex"');
        expect(html.toLowerCase()).not.toContain("pier.nyc");
        expect(html).not.toContain("workers.dev");
      });

      // A story never ends a visit: each has a way into Pier about the reader's own place (a lookup
      // box that opens a page through /go, the workspace hand-off, or a building or business page).
      test("has a way into Pier", () => {
        expect(/\/go\?|via=page#|["'`]\/b\/|["'`]\/biz\//.test(html)).toBe(true);
      });

      test("every file it asks for is in the story's folder", async () => {
        const re = new RegExp(`/s/${slug}/([\\w./-]+\\.(?:jpg|woff2|json))`, "g");
        const paths = [...html.matchAll(re)].map((m) => m[1]!);
        expect(paths.length).toBeGreaterThan(min);
        for (const p of new Set(paths)) expect(await Bun.file(new URL(p, dir)).exists()).toBe(true);
      });
    });
  }
});

describe("stories-list", () => {
  const pub = join(import.meta.dir, "../public");

  describe("story cards", () => {
    test("only stories the Worker serves are listed, newest first", () => {
      const live = liveStories();
      expect(live.length).toBeGreaterThan(0);
      for (const s of live) expect(isStory(s.path)).toBe(true);
      expect(live.map((s) => s.date)).toEqual(
        live
          .map((s) => s.date)
          .toSorted()
          .toReversed(),
      );
      const [first] = STORIES;
      if (first) expect(liveStories([{ ...first, path: "/s/not-a-story" }])).toEqual([]);
    });
    test("every card's pictures are in public/", () => {
      for (const s of STORIES) expect(existsSync(join(pub, s.thumb))).toBe(true);
      // The share image comes with the story's page.
      for (const s of liveStories()) expect(existsSync(join(pub, s.card.split("?")[0] ?? ""))).toBe(true);
    });
    test("the home page lists a few", () => {
      expect(HOME_STORIES).toBeGreaterThanOrEqual(2);
      expect(HOME_STORIES).toBeLessThanOrEqual(4);
    });
    test("a story's day", () => {
      const now = new Date("2026-12-07T00:00:00Z");
      expect(storyDay("2026-12-06", "en-US", now)).toBe("Dec 6");
      expect(storyDay("2025-12-06", "en-US", now)).toBe("Dec 6, 2025");
    });
  });

  describe("searching for the stories", () => {
    test("the whole search asks for them", () => {
      for (const q of [
        "stories",
        "Stories",
        "latest stories",
        "pier articles",
        "all the stories",
        "news",
        "reportajes",
        "últimos reportajes",
      ])
        expect(storiesAsked(q)).toBe(true);
    });
    test("a question about data is not this", () => {
      for (const q of [
        "stories about rats",
        "rats in Bushwick",
        "two story house",
        "new stories in Astoria",
        "news stand near me",
      ])
        expect(storiesAsked(q)).toBe(false);
    });
  });
});

describe("story-go", () => {
  const lots: Record<string, string> = { "1015862": "1008350041" };
  const bblOf = async (bin: string) => lots[bin] ?? null;
  const go = (q: string) => goTarget(new URLSearchParams(q), bblOf);

  test("a building with a lot opens its building page, with the address as picked", async () => {
    expect(await go("bin=1015862&t=36061007600&a=350 5th Ave, Manhattan 10118")).toBe(
      "/b/1008350041?a=350%205th%20Ave%2C%20Manhattan%2010118#home-report",
    );
  });

  test("no lot for the BIN falls back to the tract, then to the home page", async () => {
    expect(await go("bin=1999999&t=36061007600")).toBe("/t/36061007600");
    expect(await go("bin=1999999")).toBe("/");
    expect(await go("")).toBe("/");
  });

  test("bad input never reaches the page address", async () => {
    expect(await go("bin=abc&t=../x")).toBe("/");
    expect(await go("bin=1015862&a=<script>")).toBe("/b/1008350041?a=script#home-report");
    expect(
      await goTarget(new URLSearchParams("bin=1015862"), async () => {
        throw new Error("down");
      }),
    ).toBe("/");
  });
});

describe("ground", () => {
  const z = 10;
  /** A tile whose one feature is a square ring around a point, in tile units. */
  function tileAround(lon: number, lat: number) {
    const wx = worldX(lon, z),
      wy = worldY(lat, z);
    const x = Math.floor(wx / 512),
      y = Math.floor(wy / 512);
    const px = Math.round(((wx - x * 512) / 512) * 4096),
      py = Math.round(((wy - y * 512) / 512) * 4096);
    const ring = Int32Array.from([px - 1, py - 1, px + 1, py - 1, px + 1, py + 1, px - 1, py + 1]);
    return { x, y, layer: { extent: 4096, features: [{ id: "1", rings: [ring] }] } } as never;
  }

  describe("the borough ground", () => {
    test("covers the city frame", () => {
      const [w, s, e, n] = GROUND_BOUNDS;
      expect(cityXY(w, n)).toEqual([0, 0]);
      const [x, y] = cityXY(e, s);
      expect(x).toBeCloseTo(CITY_FRAME.w, 6);
      expect(y).toBeCloseTo(CITY_FRAME.h, 6);
    });

    test("puts a tile's land where the network's lots are drawn", () => {
      const at = [-73.9857, 40.7484] as const;
      const svg = drawGround([tileAround(...at)], z);
      const [cx, cy] = cityXY(...at);
      const first = /<path id="b0" d="M([\d.]+) ([\d.]+)/.exec(svg)!;
      // The ring's first corner is one of 4,096 tile units up and left of the point: well under a frame unit.
      expect(Math.abs(Number(first[1]) - cx)).toBeLessThan(0.5);
      expect(Math.abs(Number(first[2]) - cy)).toBeLessThan(0.5);
      expect(svg).toContain(`viewBox="0 0 ${CITY_FRAME.w} ${CITY_FRAME.h}"`);
      expect(svg).toContain('clip-path="url(#c0)"');
    });

    test("an empty tile draws no land", () => {
      expect(drawGround([], z)).not.toContain("<path");
    });
  });
});

describe("leaders", () => {
  test("an address is never a landlord's name (QA-91, audit M)", () => {
    expect(networkTitle("1200 GRAND CONCOURSE", false)).toBe("An unnamed landlord group");
    expect(networkTitle("ACME MANAGEMENT LLC", false)).not.toMatch(/^Owner at/);
    expect(networkTitle("1200 GRAND CONCOURSE LLC", false)).not.toMatch(/^Owner at/);
    expect(networkTitle("97-20 57TH AVENUE", true)).toBe("An unnamed landlord group");
    expect(networkTitle("BPP ST OWNER LLC", true)).toBe(prettyOwner("BPP ST OWNER LLC"));
    // A building's landlord is its own owner of record first (audit M: Stuy Town showed a sibling LLC).
    expect(landlordName("BPP ST OWNER LLC", { name: "BPP PARKER TOWER PROPERTY OWNER LLC" })).toBe(prettyOwner("BPP ST OWNER LLC"));
    expect(landlordName("97-20 57TH AVENUE", { name: "LEFRAK CITY LLC" })).toBe(prettyOwner("LEFRAK CITY LLC"));
    expect(landlordName(null, null)).toBeNull();
  });

  test("a building without a house number says which lot on the street (QA-91)", () => {
    expect(lotName("350 5TH AVENUE", "1009720001")).toBe("350 5th Avenue");
    expect(lotName("LINCOLN AVENUE", "3012340005")).toBe("A building on Lincoln Avenue (block 1234, lot 5)");
    expect(lotName(null, "3012340005")).toBe("Tax lot 3-01234-0005");
  });

  test("owner names keep initials in capitals, not street abbreviations", () => {
    expect(prettyOwner("BPP ST OWNER LLC")).toBe("BPP St Owner LLC");
    expect(prettyOwner("BPP PCV OWNER LLC")).toBe("BPP PCV Owner LLC");
    expect(prettyOwner("ST MARKS MGMT LLC")).toBe("St Marks Mgmt LLC");
  });

  test("what ties a landlord's lots together reads as plain words", () => {
    const k = (kind: "org" | "addr" | "person" | "deed", n: number) => ({ k: kind, n }) as Parameters<typeof linkedBy>[0][number];
    expect(linkedBy([k("org", 2), k("addr", 4), k("person", 4)])).toBe(
      "the same company name on several lots, a shared business address and one officer who signs for several buildings",
    );
    expect(linkedBy([k("person", 3), k("person", 2)])).toBe("2 officers who each sign for several buildings");
  });
});

describe("owners", () => {
  describe("owner network proof sheet", () => {
    test("column heads number people and withheld offices, and never name either", () => {
      const keys: NetworkKey[] = [
        { k: "addr", label: null, hidden: "home", n: 9 },
        { k: "person", label: null, hidden: "person", n: 7 },
        { k: "person", label: null, hidden: "person", n: 3 },
        { k: "org", label: "KEW GARDENS HILLS LLC", n: 3 },
        { k: "addr", label: null, hidden: "home", n: 2 },
        { k: "deed", label: "ALPHA ONE LLC", to: "BETA TWO LLC", n: 1 },
      ];
      expect(keyHeads(keys)).toEqual(["Office", "Officer A", "Officer B", "Kew Gardens Hills", "Office 2", "Deed"]);
      expect(keyText(keys[5]!)).toBe("A deed for $100 or less from Alpha One LLC to Beta Two LLC");
    });
  });
});

describe("page-status", () => {
  test("a missing record marks the page 404; unpublished data and errors do not", () => {
    expect(notFoundHeaders({ ok: true, v: { missing: "lot" } })).toEqual({ [STATUS_HEADER]: "404" });
    expect(notFoundHeaders({ ok: true, v: { missing: true } })).toEqual({ [STATUS_HEADER]: "404" });
    expect(notFoundHeaders({ ok: true, v: { missing: "data" } })).toEqual({});
    expect(notFoundHeaders({ ok: true, v: { lot: {} } })).toEqual({});
    expect(notFoundHeaders({ ok: false })).toEqual({});
    expect(notFoundHeaders(undefined)).toEqual({});
    expect(notFoundHeaders({ ok: true, v: { f: null } }, true)).toEqual({ [STATUS_HEADER]: "404" });
  });

  test("the server sets the status and drops the marker", async () => {
    const page = new Response("<html></html>", { headers: { "content-type": "text/html", [STATUS_HEADER]: "404" } });
    const out = withPageStatus(page);
    expect(out.status).toBe(404);
    expect(out.headers.has(STATUS_HEADER)).toBe(false);
    expect(await out.text()).toBe("<html></html>");
    const ok = new Response("x");
    expect(withPageStatus(ok)).toBe(ok);
    const redirect = new Response(null, { status: 301, headers: { [STATUS_HEADER]: "404" } });
    expect(withPageStatus(redirect).status).toBe(301);
  });
});

describe("failing", () => {
  const FIELDS = [...RESTAURANT_FIELDS];
  const row = (camis: string, score: number | null, grade: string | null, failed: number, inspected = "2025-06-01") =>
    toRestaurant([camis, "JOE'S PIZZA", "12 MAIN ST", "11201", "Pizza", -73.9, 40.7, "36047000100", "BK0101", inspected, score, grade, null, null, 2, ["04L", "06C"], failed], FIELDS);

  describe("failing restaurants", () => {
    test("drops a letter grade from before the latest inspection, and the C it set", () => {
      const at = (graded: string) =>
        toRestaurant(["9", "X", "1 MAIN ST", "11201", "Pizza", -73.9, 40.7, null, "BK0101", "2025-06-01", 49, "C", graded, null, 2, [], FAIL.grade_c | FAIL.score], FIELDS);
      expect(at("2023-02-01")).toMatchObject({ grade: null, failed: FAIL.score });
      expect(at("2025-06-01")).toMatchObject({ grade: "C", failed: FAIL.grade_c | FAIL.score });
    });
    test("reads a published row by its field names", () => {
      const r = row("1", 31, "C", FAIL.grade_c | FAIL.score);
      expect(r).toMatchObject({ camis: "1", score: 31, grade: "C", critical: 2, codes: ["04L", "06C"], failed: 6 });
    });

    test("keeps only failing ones, closed first, then a C, then the highest score", () => {
      const rs = [row("ok", 10, "A", 0), row("s30", 30, null, FAIL.score), row("c", 20, "C", FAIL.grade_c), row("x", 12, null, FAIL.closed), row("s40", 40, null, FAIL.score)];
      expect(failing(rs).sort(worstFirst).map((r) => r.camis)).toEqual(["x", "c", "s40", "s30"]);
    });

    test("ties on score go to the latest inspection", () => {
      const rs = [row("old", 30, null, FAIL.score, "2024-01-01"), row("new", 30, null, FAIL.score, "2025-01-01")];
      expect(rs.sort(worstFirst).map((r) => r.camis)).toEqual(["new", "old"]);
    });

    test("formats names, dates and paths", () => {
      expect(titleCase("JOE'S PIZZA & GRILL")).toBe("Joe's Pizza & Grill");
      expect(titleCase("Joe's Pizza")).toBe("Joe's Pizza");
      expect(day("2025-03-14")).toBe("Mar 14, 2025");
      expect(day(null)).toBe("");
      expect(joinPath("pub/r/nta/", "BK01.json")).toBe("pub/r/nta/BK01.json");
      expect(joinPath("pub/r/nta", "BK01.json")).toBe("pub/r/nta/BK01.json");
    });
  });
});

describe("pumsRent", () => {
  const cell = (v: number | null, m: number | null = 100, n = 200) => [v, m, n] as [number | null, number | null, number];
  const set: PumsRentSet = {
    v: 1, measures: PUMS_MEASURES, labels: {} as PumsRentSet["labels"], years: [2019, 2022, 2023, 2024], min_sample: 30,
    puma: {
      "2020:04303": { 2023: [cell(2400), cell(2900), cell(1900), cell(2300), cell(2800), cell(3300)], 2024: [cell(2500), cell(3100), cell(null, null, 12), cell(2400), cell(2900), cell(3400)] },
      "2010:04003": { 2019: [cell(1500), cell(1800), cell(1200), cell(1400), cell(1700), cell(2000)] },
    },
    borough: {},
    city: { nyc: { 2024: [cell(1900, 20), cell(2400, 40), cell(1700), cell(1800), cell(2100), cell(2500)] } },
    tract_puma: { "36047026900": "04303" },
    nta_puma: { BK0302: "04303" },
  };

  describe("rent without the cap", () => {
    test("a tract reads its district's latest year, with the city beside", () => {
      const d = districtRent(set, "tract", "36047026900")!;
      expect(d.year).toBe(2024);
      expect(d.here.recent).toEqual([3100, 100, 200]);
      expect(d.city.recent).toEqual([2400, 40, 200]);
    });

    test("a cell below the sample floor reads as missing", () => {
      expect(districtRent(set, "tract", "36047026900")!.here.br0).toBeNull();
    });

    test("a neighborhood maps through nta_puma; an unmapped place gets nothing", () => {
      expect(districtRent(set, "nta", "BK0302")?.puma).toBe("04303");
      expect(districtRent(set, "tract", "36047999999")).toBeNull();
    });

    test("the tract tables' cap follows the estimate's last year", () => {
      expect(acsRentCap(2014)).toBe(2000);
      expect(acsRentCap(2024)).toBe(3500);
    });
  });
});

describe("groups", () => {
  describe("the median neighborhood's count", () => {
    test("sums each group's tracts, then takes the middle group", () => {
      // Groups: a = 1 + 2 = 3, b = 10, c = 4 + 0 (no value) = 4. Median of 3, 4, 10 is 4.
      const v = Uint16Array.from([1, 2, 10, 4, NO_VALUE]);
      expect(medianOfGroups(v, ["a", "a", "b", "c", "c"])).toBe(4);
    });
    test("tracts with no group are left out, and the scale applies", () => {
      expect(medianOfGroups([5, 100], ["a", undefined], 2)).toBe(10);
    });
    test("no groups, no median", () => {
      expect(medianOfGroups([1, 2], [undefined, undefined])).toBeNull();
    });
  });

  describe("middleByYear", () => {
    test("the upper middle of each year's areas, skipping no-value ones, scaled", () => {
      const cube = { years: [{ value: new Uint16Array([5, 65535, 1, 3, 9]) }, { value: new Uint16Array([65535, 65535]) }, { value: new Uint16Array([2, 4]) }] };
      // Year 1: 1 3 5 9 -> 5. Year 2: none. Year 3: 2 4 -> 4.
      expect(middleByYear(cube, 10)).toEqual([50, null, 40]);
      // Worked out once per cube; another scale reuses it.
      expect(middleByYear(cube)).toEqual([5, null, 4]);
    });
  });
});
