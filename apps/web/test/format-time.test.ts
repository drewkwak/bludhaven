import { describe, expect, test } from "bun:test";
import { monthName, num, rate, signedPct, usd } from "../src/lib/format";
import { BORO_CODE_TO_FIPS, BORO_FIPS, FIPS_TO_BORO_CODE, FIPS_TO_BORO_NAME, matchBoroughFips, metres, metresPoints } from "../src/lib/geo";
import { nyYear } from "../src/lib/calendar";
import { moved, mostMoved } from "../src/lib/changeSince";
import { freshText, latestRefresh, refreshDay, sourceAt } from "../src/lib/freshness";
import { monthIndex } from "@bludhaven/schema/building";
import { heatSeasons, seasonName, seasonOf } from "../src/lib/heatSeason";
import { versusCity } from "../src/lib/rentChange";
import { seasonHeadline, seasonPlace, seasonQuestion, seasonRead } from "../src/lib/rentSeasons";
import { nightCall } from "../src/lib/nightNoise";
import { claimsLocal } from "../src/lib/askLocal";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { yearRangeQuery } from "../src/lib/yearRange";
import { parseQuestion } from "../src/lib/parse";
import { modeYear, yearCandidates, yearMoves } from "../src/lib/yearMoves";

describe("calendar", () => {
  test("the year is New York's: New Year's Eve evening there is already the next year in UTC", () => {
    expect(nyYear(Date.parse("2027-01-01T03:00:00Z"))).toBe(2026);
    expect(nyYear(Date.parse("2027-01-01T05:30:00Z"))).toBe(2027);
  });
});

describe("changeSince", () => {
  const years = [2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019];
  const flat = years.map(() => 1000);

  test("a place that doubled while the city held leads", () => {
    const place = years.map((y) => (y < 2014 ? 20 : 40));
    const m = moved("a", { years, place, city: flat }, 2010, 2019)!;
    expect(m.from).toBe(2010);
    expect(m.pc).toBe(100);
    expect(m.cc).toBe(0);
    expect(m.rel).toBe(2);
  });

  test("a citywide rise is not the place's", () => {
    const city = years.map((y) => (y < 2014 ? 1000 : 2000));
    const place = years.map((y) => (y < 2014 ? 20 : 40));
    const m = moved("b", { years, place, city }, 2010, 2019)!;
    expect(m.rel).toBe(1);
    expect(mostMoved([m])).toEqual([]);
  });

  test("too few records, or a series that starts late, is left out", () => {
    expect(moved("c", { years, place: years.map(() => 3), city: flat }, 2010, 2019)).toBeUndefined();
    const late = years.map((y) => (y < 2015 ? null : 1000));
    expect(moved("d", { years, place: years.map(() => 50), city: late }, 2010, 2019)).toBeUndefined();
  });

  test("falls rank beside rises by how far they stray", () => {
    const down = moved("down", { years, place: years.map((y) => (y < 2014 ? 90 : 30)), city: flat }, 2010, 2019);
    const up = moved("up", { years, place: years.map((y) => (y < 2014 ? 50 : 100)), city: flat }, 2010, 2019);
    expect(mostMoved([up, down]).map((x) => x.ds)).toEqual(["down", "up"]);
  });
});

describe("freshness", () => {
  const NOW = Date.parse("2026-11-30T18:00:00Z");

  test("the catalog says when the city last updated a dataset, not only when we refreshed it", () => {
    expect(freshText("2026-11-30T12:00:00Z", "2026-11-22T15:00:00Z", NOW).text).toBe(
      "city's last update Nov 22 · refreshed Nov 30",
    );
    expect(freshText("2026-11-30T12:00:00Z", "2026-07-15T00:00:00Z", NOW).text).toBe(
      "city's last update Jul 2026 · refreshed Nov 30",
    );
    const old = freshText("2026-11-29T12:00:00Z", "2019-04-30T12:00:00Z", NOW);
    expect(old).toEqual({ text: "not updated by the city since Apr 2019 · refreshed Nov 29", old: true });
    expect(freshText("2026-11-30T12:00:00Z", undefined, NOW).text).toBe("refreshed Nov 30");
  });

  test("the source date is the newest parseable one", () => {
    expect(sourceAt({ a: "2026-10-30", b: "2026-11-10T17:38:00.000Z", c: "" })).toEqual({
      source_at: "2026-11-10T17:38:00.000Z",
    });
    expect(sourceAt({})).toEqual({});
  });

  test("an unparseable source date falls back to our refresh date", () => {
    expect(freshText("2026-11-30T12:00:00Z", "not a date", NOW).text).toBe("refreshed Nov 30");
  });

  describe("when the app's data last changed", () => {
    test("the newest publish of any dataset, not rent's alone", () => {
      const at = latestRefresh({
        rent: { refreshed_at: "2026-11-29T10:00:00Z" },
        points: { refreshed_at: "2026-12-02T13:00:48Z" },
        owners: { refreshed_at: "2026-12-02T11:37:00Z" },
      });
      expect(at).toBe("2026-12-02T13:00:48.000Z");
      expect(refreshDay(at!)).toBe("Dec 2");
    });
    test("no dates, no claim", () => {
      expect(latestRefresh({})).toBeUndefined();
      expect(latestRefresh({ x: { refreshed_at: "soon" } })).toBeUndefined();
    });
  });
});

describe("heatSeason", () => {
  test("heat seasons run October to May, named by the year they start", () => {
    expect(seasonOf(monthIndex(2024, 10))).toBe(2024);
    expect(seasonOf(monthIndex(2025, 2))).toBe(2024);
    expect(seasonOf(monthIndex(2025, 7))).toBeNull();
    expect(seasonName(2024)).toBe("2024–25");
  });

  test("counts by season, zero-filled, with summer apart", () => {
    const packed = [monthIndex(2023, 11), 2, monthIndex(2024, 1), 3, monthIndex(2024, 7), 1, monthIndex(2025, 12), 4];
    const h = heatSeasons(packed, 2022, monthIndex(2026, 1));
    expect(h.seasons.map((s) => [s.start, s.n])).toEqual([[2022, 0], [2023, 5], [2024, 0], [2025, 4]]);
    expect(h.summer).toBe(1);
    expect(h.latest).toBe(monthIndex(2025, 12));
  });
});

describe("rent-change", () => {
  describe("rent change against the city (QA-223)", () => {
    test("a fall beside a rise says so, not 'slower'", () => {
      expect(versusCity(-7.9, 19.8)).toMatch(/^while the city's typical tract rose 19\.8%$/);
    });
    test("same direction compares size", () => {
      expect(versusCity(30, 19.8)).toMatch(/^more than the city's typical tract/);
      expect(versusCity(5, 19.8)).toMatch(/^less than/);
    });
    test("close is about the same", () => {
      expect(versusCity(19, 19.8)).toMatch(/^about the same as/);
    });
  });
});

describe("rent-seasons", () => {
  test("questions about when rent is cheapest are season questions; ranks of places are not", () => {
    for (const q of [
      "when's the cheapest time to rent in Astoria?",
      "best month to sign a lease",
      "what's the cheapest month to rent an apartment in bushwick",
      "when do rents go down in queens",
      "are rents cheaper in winter?",
      "which month is cheapest to rent",
    ])
      expect([q, seasonQuestion(q)]).toEqual([q, true]);
    for (const q of [
      "cheapest neighborhoods to rent",
      "where is rent cheapest",
      "is bushwick expensive",
      "rent in astoria",
    ])
      expect([q, seasonQuestion(q)]).toEqual([q, false]);
    expect(claimsLocal("when's the cheapest time to rent in Astoria?")).toBe(true);
  });

  test("a city neighborhood name finds the study's neighborhood", () => {
    expect(seasonPlace(["Astoria (Central)"])?.name).toBe("Astoria");
    expect(seasonPlace(["Bedford-Stuyvesant (West)", "Bedford-Stuyvesant (East)"])?.name).toBe("Bedford-Stuyvesant");
    expect(seasonPlace(["Long Island City-Hunters Point"])?.name).toBe("Long Island City");
    expect(seasonPlace(["Midtown South-Flatiron-Union Square"])?.name).toBe("Midtown South");
    expect(seasonPlace([], "best month to rent in bed-stuy")?.name).toBe("Bedford-Stuyvesant");
    expect(seasonPlace(["Canarsie"])).toBeUndefined();
  });

  test("the answer says the cheapest month and the winter gap, or falls back to the borough and says so", () => {
    expect(seasonHeadline(seasonRead(["Astoria (Central)"], "Queens"))).toBe(
      "February is the cheapest month to rent in Astoria: asking rents in January and February run about 5% under July and August.",
    );
    expect(
      seasonHeadline(seasonRead(["SoHo-Little Italy-Hudson Square"], "Manhattan", "cheapest month to rent in soho")),
    ).toMatch(/^Winter isn't reliably cheaper in Soho: asking rents in January and February run about 9% above/);
    const c = seasonRead(["Canarsie"], "Brooklyn");
    expect(c.from).toBe("borough");
    expect(seasonHeadline(c)).toBe(
      "February is the cheapest month to rent across Brooklyn: asking rents run about 6% under August, the priciest.",
    );
    expect(seasonRead([], undefined).from).toBe("city");
  });

  test("night noise gets a plain call against the typical place", () => {
    expect(nightCall(40, 20, 90)).toBe("Noisier at night than most of the city");
    expect(nightCall(10, 20, 20)).toBe("Quieter at night than most of the city");
    expect(nightCall(22, 20, 70)).toBe("About typical for the city at night");
  });
});

describe("timezone", () => {
  const ROOT = join(import.meta.dir, "../../..");
  // What the browser runs: the app and the packages it renders with. The pipeline runs in one place and
  // writes Socrata's zone-less query times on purpose.
  const DIRS = [
    "apps/web/src",
    ...readdirSync(join(ROOT, "packages"))
      .filter((p) => p !== "pipeline")
      .map((p) => `packages/${p}/src`),
  ];

  function files(dir: string): string[] {
    let out: string[] = [];
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return out;
    }
    for (const n of names) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) out = out.concat(files(p));
      else if (/\.tsx?$/.test(n) && !/\.(server|test|gen)\.tsx?$/.test(n)) out.push(p);
    }
    return out;
  }

  /** The text of the call's arguments, from the "(" at `open` to its matching ")". */
  function argsAt(src: string, open: number): string {
    let depth = 0;
    for (let i = open; i < src.length; i++) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")" && --depth === 0) return src.slice(open + 1, i);
    }
    return src.slice(open + 1);
  }

  test("dates and times are formatted in a named time zone", () => {
    const bad: string[] = [];
    for (const f of DIRS.flatMap((d) => files(join(ROOT, d)))) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(
        /\.(toLocaleDateString|toLocaleTimeString|toLocaleString)\(|new Intl\.DateTimeFormat\(/g,
      )) {
        const args = argsAt(src, m.index + m[0].length - 1);
        // toLocaleString on a number (counts, money) has no zone to name.
        if (m[1] === "toLocaleString" && !/\b(month|day|weekday|hour|minute|year|dateStyle|timeStyle)\b/.test(args))
          continue;
        if (!/timeZone\b/.test(args)) bad.push(`${relative(ROOT, f)}:${src.slice(0, m.index).split("\n").length}`);
      }
      // A built date-time with no zone ("2026-09-01T12:00:00") is read in the browser's own zone.
      for (const m of src.matchAll(/T\d\d:\d\d(:\d\d)?`/g))
        bad.push(`${relative(ROOT, f)}:${src.slice(0, m.index).split("\n").length} (no Z)`);
    }
    expect(bad).toEqual([]);
  });
});

describe("year-range", () => {
  const q = (text: string) => yearRangeQuery(parseQuestion(text, undefined), 2026);

  describe("yearRangeQuery", () => {
    test("a count over the years named, citywide", () => {
      expect(q("show me the noise complaints from 2016 to 2025")).toMatchObject({
        op: "trend",
        entities: [{ kind: "city", id: "nyc" }],
        time: { kind: "span", from: 2016, to: 2025 },
        measures: [{ dataset: "311x", cat: "noise" }],
      });
    });
    test("every way of writing a range", () => {
      for (const t of [
        "rats 2018-2022",
        "rats between 2018 and 2022",
        "rats from 2018 through 2022",
        "rats 2018 to 2022",
      ])
        expect(q(t)?.time).toEqual({ kind: "span", from: 2018, to: 2022 });
    });
    test("a start alone runs to this year", () => {
      expect(q("evictions from 2019")?.time).toEqual({ kind: "span", from: 2019, to: 2026 });
    });
    test("one year, a change, a ranking or rent are other answers", () => {
      expect(q("noise complaints in 2016")).toBeUndefined();
      expect(q("where did noise complaints rise most since 2016")).toBeUndefined();
      expect(q("most noise complaints from 2016 to 2025")).toBeUndefined();
      expect(q("rent from 2016 to 2025")).toBeUndefined();
    });
  });
});

describe("yearMoves", () => {
  const items = [
    { ds: "a", year: 2025, n: 200, prev: 100 },
    { ds: "b", year: 2025, n: 110, prev: 100 },
    { ds: "c", year: 2024, n: 300, prev: 100 },
    { ds: "d", year: 2025, n: 40, prev: 100 },
    { ds: "e", year: 2025, n: 300, prev: 150 },
  ];

  test("clear one-year changes in the latest year, biggest first", () => {
    expect(yearCandidates(items, 2025).map((x) => x.ds)).toEqual(["d", "a", "e"]);
  });

  test("a citywide move is not the place's", () => {
    const m = yearMoves(yearCandidates(items, 2025), (ds) => (ds === "e" ? 100 : 0));
    expect(m.map((x) => x.ds)).toEqual(["d", "a"]);
    expect(m[1]).toMatchObject({ pct: 100, city: 0, rel: 2 });
  });

  test("the year most datasets end on", () => {
    expect(modeYear([2025, 2025, 2026, null, 2024])).toBe(2025);
    expect(modeYear([])).toBe(0);
  });
});

describe("lib/format & lib/geo canonical primitives", () => {
  test("format helpers: num, rate, signedPct, usd, monthName", () => {
    expect(num(1234)).toBe("1,234");
    expect(rate(3.46)).toBe("3.5");
    expect(rate(12.6)).toBe("13");
    expect(signedPct(12.4)).toBe("+12%");
    expect(signedPct(-4.2)).toBe("−4%");
    expect(usd(2450.4)).toBe("$2,450");
    expect(monthName(2026, 11)).toBe("Nov 2026");
  });

  test("geo helpers: metres, metresPoints, borough tables, matchBoroughFips", () => {
    const d = metres(40.7484, -73.9857, 40.758, -73.9855);
    expect(d).toBeGreaterThan(1000);
    expect(d).toBeLessThan(1100);
    expect(metresPoints([-73.9857, 40.7484], [-73.9855, 40.758])).toBeCloseTo(d, 5);
    expect(BORO_FIPS.Brooklyn).toBe("36047");
    expect(BORO_CODE_TO_FIPS.BK).toBe("36047");
    expect(FIPS_TO_BORO_CODE["36047"]).toBe("BK");
    expect(FIPS_TO_BORO_NAME["36005"]).toBe("the Bronx");
    expect(matchBoroughFips("worst landlords in the Bronx")).toBe("36005");
    expect(matchBoroughFips("safest in Staten Island")).toBe("36085");
    expect(matchBoroughFips("citywide")).toBeUndefined();
  });
});
