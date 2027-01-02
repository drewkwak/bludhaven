import { describe, expect, test } from "bun:test";
import { queries, todayVisits } from "../src/features/visits/sql";
import { PEOPLE, SCRAPERS } from "../src/features/visits/scrapers";
import { storyBeacon } from "../src/features/stories/beacon";
import { routeShape } from "../src/features/perf/shape";
import { readsOf, secsText } from "../src/features/visits/reads";
import { viewDetail } from "../src/features/analytics/track";
import { langOf } from "../src/features/analytics/shape";
import {
  bizIds,
  changeOf,
  countText,
  dayBefore,
  langsOf,
  offersOf,
  liveOf,
  nyMidnight,
  nyOf,
  pagesOf,
  rangeStart,
  recentOf,
  seriesOf,
  sourceKey,
  sourcesOf,
} from "../src/features/visits/report";

// 2026-12-07 01:30 UTC is Dec 6, 8:30 PM in New York (EST, UTC-5).
const NOW = Date.UTC(2026, 11, 7, 1, 30);

describe("New York days", () => {
  test("a moment's day and hour, and when a day starts", () => {
    expect(nyOf(NOW)).toEqual({ day: "2026-12-06", hour: 20 });
    expect(new Date(nyMidnight("2026-12-06")).toISOString()).toBe("2026-12-06T05:00:00.000Z");
    expect(new Date(nyMidnight("2026-07-04")).toISOString()).toBe("2026-07-04T04:00:00.000Z");
    expect(dayBefore("2026-03-09")).toBe("2026-03-08");
    expect(dayBefore("2026-12-01", 6)).toBe("2026-11-25");
  });

  test("ranges start at New York midnight", () => {
    expect(new Date(rangeStart("today", NOW)).toISOString()).toBe("2026-12-06T05:00:00.000Z");
    expect(new Date(rangeStart("7d", NOW)).toISOString()).toBe("2026-11-30T05:00:00.000Z");
  });
});

describe("the report", () => {
  test("visits are from events, views are view events, bucketed by New York hour", () => {
    const rows = [
      { t: "2026-12-07 01:00:00", k: "from", d: "phone", n: 3 },
      { t: "2026-12-07 01:00:00", k: "view", d: "phone", n: 9 },
      { t: "2026-12-06 04:00:00", k: "from", d: "desktop", n: 2 }, // 11 PM yesterday, after this time
      { t: "2026-12-06 00:00:00", k: "from", d: "desktop", n: 4 }, // 7 PM yesterday, before this time
      { t: "2026-12-06 02:00:00", k: "from", d: "desktop", n: 5 }, // 9 PM yesterday, after it
    ];
    const { days, today } = seriesOf(rows, NOW);
    expect(days).toHaveLength(30);
    expect(days.at(-1)).toEqual({ day: "2026-12-06", visits: 3, views: 9 });
    expect(days.at(-2)).toEqual({ day: "2026-12-05", visits: 11, views: 0 });
    expect(today.hours).toHaveLength(21);
    expect(today.hours[20]).toBe(3);
    expect(today.yesterday[19]).toBe(4);
    expect(today.yesterdaySoFar).toBe(4);
  });

  test("stories are counted one by one and once as a kind of page", () => {
    const { pages, stories } = pagesOf(
      [
        { x: "/", d: "", n: 5 },
        { x: "/s/a-grade-restaurants", d: "", n: 4 },
        { x: "/s/other-story", d: "", n: 2 },
        { x: "/b/:id", d: "", n: 1 },
      ],
      { "/s/a-grade-restaurants": "A-grade restaurants" },
    );
    expect(pages.map((p) => [p.label, p.n])).toEqual([
      ["Stories", 6],
      ["Map and search", 5],
      ["Building pages", 1],
    ]);
    expect(stories.map((p) => [p.label, p.n, p.href])).toEqual([
      ["A-grade restaurants", 4, "/s/a-grade-restaurants"],
      ["other-story", 2, "/s/other-story"],
    ]);
  });

  test("sources group into the sites people know", () => {
    expect(sourceKey("direct")).toBe("Direct");
    expect(sourceKey("ig")).toBe("Instagram");
    expect(sourceKey("site:t.co")).toBe("X");
    expect(sourceKey("site:old.reddit.com")).toBe("Reddit");
    expect(sourceKey("site:com.reddit.frontpage")).toBe("Reddit");
    expect(sourceKey("site:google.co.uk")).toBe("Google");
    expect(sourceKey("site:gemini.google.com")).toBe("AI assistants");
    expect(sourceKey("site:streeteasy.com")).toBe("streeteasy.com");
    const { sources, device } = sourcesOf([
      { x: "site:t.co", d: "phone", n: 2 },
      { x: "site:x.com", d: "desktop", n: 1 },
      { x: "direct", d: "phone", n: 1 },
    ]);
    expect(sources.map((s) => [s.label, s.n])).toEqual([
      ["X", 3],
      ["Direct", 1],
    ]);
    expect(device).toEqual({ phone: 3, desktop: 1 });
  });

  test("the last half hour by minute", () => {
    const live = liveOf(
      [
        { t: "2026-12-07 01:30:00", k: "view", n: 2 },
        { t: "2026-12-07 01:29:00", k: "from", n: 1 },
        { t: "2026-12-07 00:59:00", k: "view", n: 7 },
      ],
      NOW,
    );
    expect(live.views).toBe(2);
    expect(live.visits).toBe(1);
    expect(live.minutes.at(-1)).toBe(2);
  });

  test("changes need something to compare against; counts stay short", () => {
    expect(changeOf(12, 10)).toBe(20);
    expect(changeOf(3, 2)).toBeUndefined();
    expect(countText(1234)).toBe("1,234");
    expect(countText(25_800)).toBe("25.8k");
  });
});

describe("recent visits", () => {
  test("a visit's pages read in order, repeats folded, newest visit first", () => {
    const a = "0123456789abcdef";
    const b = "fedcba9876543210";
    const recent = recentOf(
      [
        { v: a, t: "2026-12-07 01:00:05", k: "view", x: "/b/:id", d: "phone", i: 1 },
        { v: a, t: "2026-12-07 01:00:05", k: "view", x: "/b/:id", d: "phone", i: 2 },
        { v: a, t: "2026-12-07 01:00:05", k: "from", x: "site:t.co", d: "phone", i: 0 },
        { v: a, t: "2026-12-07 01:00:00", k: "view", x: "/", d: "phone", i: 0 },
        { v: a, t: "2026-12-07 01:04:00", k: "view", x: "/s/a-grade-restaurants", d: "phone", i: 0 },
        { v: b, t: "2026-12-07 01:20:00", k: "view", x: "/benefits", d: "desktop", i: 0 },
        { v: "not-an-id", t: "2026-12-07 01:30:00", k: "view", x: "/", d: "desktop", i: 0 },
      ],
      { "/s/a-grade-restaurants": "A-grade restaurants" },
    );
    expect(recent.map((v) => v.id)).toEqual([b, a]);
    const [, first] = recent;
    expect(first?.source).toBe("X");
    expect(first?.device).toBe("phone");
    expect(first?.pages).toEqual([
      { label: "Map and search", href: "/", n: 1 },
      { label: "Building pages", n: 2 },
      { label: "A-grade restaurants", href: "/s/a-grade-restaurants", n: 1 },
    ]);
    expect((first?.last ?? 0) - (first?.at ?? 0)).toBe(4 * 60_000);
    expect(recent[0]?.source).toBeUndefined();
  });
});

describe("site language", () => {
  test("a page's address names its language", () => {
    expect(langOf("/")).toBe("en");
    expect(langOf("/b/1000010001")).toBe("en");
    expect(langOf("/es")).toBe("es");
    expect(langOf("/es/s/a-grade-restaurants")).toBe("es");
    expect(langOf("/zh-hans/n/BK0101")).toBe("zh-hans");
    expect(langOf("/zh-hant")).toBe("zh-hant");
    expect(langOf("/estimate")).toBe("en");
  });

  test("Chinese pages count as their English page, and a business keeps its id", () => {
    expect(routeShape("/zh-hans/b/1000010001")).toBe("/b/:id");
    expect(routeShape("/zh-hant")).toBe("/");
    expect(routeShape("/zh-hans/benefits")).toBe("/benefits");
    expect(viewDetail("/zh-hant/biz/50001001")).toBe("/biz/50001001");
  });

  test("visits by language: named, biggest first, the ones from before it was kept last", () => {
    const rows = langsOf([
      { x: "", d: "", n: 50 },
      { x: "es", d: "", n: 4 },
      { x: "en", d: "", n: 30 },
      { x: "zh-hans", d: "", n: 2 },
    ]);
    expect(rows.map((r) => [r.label, r.n])).toEqual([
      ["English", 30],
      ["Spanish", 4],
      ["Chinese (Simplified)", 2],
      ["Not recorded", 50],
    ]);
  });

  test("a recent visit lists its languages in order; old rows have none", () => {
    const a = "0123456789abcdef";
    const b = "fedcba9876543210";
    const recent = recentOf(
      [
        { v: a, t: "2026-12-07 01:00:00", k: "from", x: "direct", d: "phone", i: 0, l: "es" },
        { v: a, t: "2026-12-07 01:00:00", k: "view", x: "/", d: "phone", i: 1, l: "es" },
        { v: a, t: "2026-12-07 01:02:00", k: "view", x: "/", d: "phone", i: 0, l: "en" },
        { v: b, t: "2026-12-07 00:50:00", k: "view", x: "/", d: "desktop", i: 0, l: "" },
      ],
      {},
    );
    expect(recent.map((v) => v.langs)).toEqual([["es", "en"], []]);
  });

  test("a translated story says its language", () => {
    expect(storyBeacon("/s/assaults-on-asian-new-yorkers", "zh-hans")).toContain('l:"zh-hans"');
    expect(storyBeacon("/s/a-grade-restaurants")).toContain('l:"en"');
  });
});

describe("what is counted", () => {
  test("Spanish pages count as their English page; stories and businesses have a shape", () => {
    expect(routeShape("/es/b/1000010001")).toBe("/b/:id");
    expect(routeShape("/es")).toBe("/");
    expect(routeShape("/s/a-grade-restaurants")).toBe("/s/:id");
    expect(routeShape("/biz/12345")).toBe("/biz");
    expect(routeShape("/benefits")).toBe("/benefits");
  });

  test("a story sends its own view and visit", () => {
    const js = storyBeacon("/s/a-grade-restaurants");
    expect(js).toContain('x:"/s/a-grade-restaurants"');
    expect(js).toContain('p:"/s/:id"');
    expect(js).toContain('f="direct"');
    expect(js).toContain("/^www\\./");
    expect(js).toContain('sessionStorage.getItem("bh_v")');
    expect(js).toContain("qid:v");
  });
});

describe("business pages by name", () => {
  test("a business view counts as a business page and by name; recent visits name it", () => {
    const titles = { "/biz/50001001": "Sample Noodle House" };
    const { pages, businesses } = pagesOf(
      [
        { x: "/biz/50001001", d: "", n: 3 },
        { x: "/biz/BA-123-2024", d: "", n: 1 },
        { x: "/biz", d: "", n: 2 },
      ],
      titles,
    );
    expect(pages.map((p) => [p.label, p.n])).toEqual([["Business pages", 6]]);
    expect(businesses.map((b) => [b.label, b.n, b.href])).toEqual([
      ["Sample Noodle House", 3, "/biz/50001001"],
      ["Business BA-123-2024", 1, "/biz/BA-123-2024"],
    ]);
    expect(bizIds(["/biz/50001001", "/", "/biz/50001001", "/biz/BA-123-2024"])).toEqual(["50001001", "BA-123-2024"]);
    const v = "aaaaaaaaaaaaaaaa";
    const [one] = recentOf([{ v, t: "2026-12-07 01:00:00", k: "view", x: "/biz/50001001", d: "phone", i: 0 }], titles);
    expect(one?.pages).toEqual([{ label: "Sample Noodle House", href: "/biz/50001001", n: 1 }]);
  });

  test("the app's view names a business by its id and nothing else by more than its shape", () => {
    expect(viewDetail("/biz/50001001")).toBe("/biz/50001001");
    expect(viewDetail("/es/biz/BA-123-2024")).toBe("/biz/BA-123-2024");
    expect(viewDetail("/biz/not-an-id")).toBe("/biz");
    expect(viewDetail("/b/1009720001")).toBe("/b/:id");
  });
});

describe("how stories are read", () => {
  test("median time, halfway and end shares per story, odd rows skipped", () => {
    const rows = [
      { x: "/s/a-grade-restaurants:10:20", d: "", n: 3 },
      { x: "/s/a-grade-restaurants:90:60", d: "", n: 1 },
      { x: "/s/a-grade-restaurants:200:100", d: "", n: 1 },
      { x: "/s/building-sales-and-construction:30:90", d: "", n: 1 },
      { x: "/s/a-grade-restaurants:bad", d: "", n: 9 },
    ];
    const out = readsOf(rows, { "/s/a-grade-restaurants": "A-grade" });
    expect(out.map((r) => [r.label, r.reads, r.median, r.half, r.end])).toEqual([
      ["A-grade", 5, 10, 40, 20],
      ["building-sales-and-construction", 1, 30, 100, 100],
    ]);
    expect(secsText(45)).toBe("45s");
    expect(secsText(125)).toBe("2m 05s");
  });

  test("the story beacon sends one read event when the page is hidden", () => {
    const js = storyBeacon("/s/a-grade-restaurants");
    expect(js).toContain('k:"read",x:"/s/a-grade-restaurants"+":"');
    expect(js).toContain('addEventListener("pagehide",L)');
    expect(js).toContain("if(done)return;done=1");
    expect(js).toContain("Math.min(1800,");
  });
});

describe("language offer", () => {
  test("one line per offered language, most shown first; odd rows are skipped", () => {
    const rows = [
      { x: "shown:zh-hans", d: "", n: 20 },
      { x: "yes:zh-hans", d: "", n: 5 },
      { x: "no:zh-hans", d: "", n: 3 },
      { x: "shown:es", d: "", n: 30 },
      { x: "no:es", d: "", n: 12 },
      { x: "yes:fr", d: "", n: 9 },
      { x: "", d: "", n: 4 },
    ];
    expect(offersOf(rows)).toEqual([
      { key: "es", label: "Spanish", shown: 30, yes: 0, no: 12 },
      { key: "zh-hans", label: "Chinese (Simplified)", shown: 20, yes: 5, no: 3 },
    ]);
  });
});

describe("scrapers that were counted", () => {
  test("every count and list on the page, and the daily alert, leaves them out", () => {
    for (const [name, sql] of Object.entries(queries("ds", NOW))) expect([name, sql.includes(`WHERE ${PEOPLE} AND `)]).toEqual([name, true]);
    expect(todayVisits("ds", NOW)).toContain(`WHERE ${PEOPLE} AND `);
  });

  test("each is a closed stretch of time and names only desktop pages, so phones are never left out", () => {
    for (const s of SCRAPERS) {
      const hours = (Date.parse(s.until) - Date.parse(s.from)) / 3_600_000;
      expect(hours).toBeGreaterThan(0);
      expect(hours).toBeLessThanOrEqual(96);
      expect(s.routes).not.toContain("/s/:id");
    }
    expect(PEOPLE.split("NOT (")).toHaveLength(SCRAPERS.length + 1);
    expect(PEOPLE.match(/blob3 = 'desktop'/g)).toHaveLength(SCRAPERS.length);
  });
});
