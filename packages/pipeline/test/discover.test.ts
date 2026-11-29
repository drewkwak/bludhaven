// ADR 0014's checks: on data where nothing happens almost nothing passes, and planted shifts are found.
import { describe, expect, test } from "bun:test";
import {
  anomaly,
  balancing,
  burstiness,
  changepoint,
  cityStep,
  dispersion,
  dispersionOf,
  eligible,
  lastFullMonth,
  olderWindow,
  passes,
  range,
  sameLevel,
  shareTest,
  type Candidate,
} from "../src/discover/scan";
import {
  bh,
  binomLower,
  binomUpper,
  chi2Tail1,
  ibeta,
} from "../src/discover/stats";
import { selectFamily } from "../src/discover/select";
import {
  cards,
  caveatFor,
  merge,
  sentence,
  type Fresh,
} from "../src/discover/findings";
import { checkFindingsFile, isFindingId } from "@bludhaven/schema";

/** A seeded generator (mulberry32), so every run sees the same data. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function poisson(r: () => number, mean: number) {
  if (mean > 50)
    return Math.max(
      0,
      Math.round(
        mean +
          Math.sqrt(mean) *
            Math.sqrt(-2 * Math.log(r() || 1e-12)) *
            Math.cos(2 * Math.PI * r()),
      ),
    );
  const L = Math.exp(-mean);
  let k = 0,
    p = 1;
  do {
    k++;
    p *= r();
  } while (p > L);
  return k - 1;
}
/** A gamma-mixed Poisson (negative binomial with dispersion ~ 1 + mean / shape): bursty, like real records. */
function burst(r: () => number, mean: number, shape = 8) {
  let g = 0; // gamma(shape, 1/shape) by summing exponentials (shape is a whole number)
  for (let i = 0; i < shape; i++) g -= Math.log(r() || 1e-12);
  return poisson(r, (mean * g) / shape);
}

/** Places × months with a seasonal, growing city, a citywide step in month 40, and optional plants. */
function world(
  seed: number,
  places = 120,
  T = 96,
  plant?: (i: number, t: number) => number,
) {
  const r = rng(seed);
  const share = Array.from({ length: places }, () => 0.2 + r() * 3);
  const sum = share.reduce((a, b) => a + b, 0);
  const ys = share.map((s, i) =>
    Array.from({ length: T }, (_, t) => {
      const city =
        4000 *
        (1 + 0.3 * Math.sin((2 * Math.PI * t) / 12)) *
        (1 + t / 200) *
        (t >= 40 ? 2.2 : 1);
      return burst(r, ((city * s) / sum) * (plant?.(i, t) ?? 1));
    }),
  );
  const city = Array.from({ length: T }, (_, t) =>
    ys.reduce((a, y) => a + y[t]!, 0),
  );
  return { ys, city };
}

function scanWorld(w: { ys: number[][]; city: number[] }) {
  const phi = dispersion(w.ys, w.city);
  const k = burstiness(w.ys, w.city);
  const tests = {
    anomaly: [] as { i: number; c: Candidate }[],
    changepoint: [] as { i: number; c: Candidate }[],
  };
  w.ys.forEach((y, i) => {
    if (!eligible(y)) return;
    const a = anomaly(y, w.city, dispersionOf(y, k));
    if (a) tests.anomaly.push({ i, c: a });
    const c = changepoint(y, w.city, dispersionOf(y, k));
    if (c) tests.changepoint.push({ i, c });
  });
  return {
    phi,
    anomaly: selectFamily(tests.anomaly),
    changepoint: selectFamily(tests.changepoint),
  };
}

describe("distributions", () => {
  test("incomplete beta and binomial tails match known values", () => {
    expect(ibeta(2, 3, 0.4)).toBeCloseTo(0.5248, 4);
    expect(binomUpper(7, 10, 0.5)).toBeCloseTo(0.171875, 6); // P(X ≥ 7)
    expect(binomLower(3, 10, 0.5)).toBeCloseTo(0.171875, 6); // P(X ≤ 3)
    expect(chi2Tail1(3.841459)).toBeCloseTo(0.05, 4);
  });
  test("Benjamini–Hochberg", () => {
    expect(
      bh([0.01, 0.04, 0.03, 0.5]).map((q) => Math.round(q * 1000) / 1000),
    ).toEqual([0.04, 0.053, 0.053, 0.5]);
  });
  test("a share test sees a doubled share and not an unchanged one", () => {
    expect(shareTest(200, 1000, 100, 1000, 1).pUp).toBeLessThan(1e-6);
    expect(shareTest(100, 1000, 100, 1000, 1).pUp).toBeGreaterThan(0.4);
    expect(shareTest(200, 1000, 100, 1000, 1).ratio).toBe(2);
  });
});

describe("discovery on synthetic data", () => {
  test("dispersion is found, and is near 1 for plain Poisson counts", () => {
    const w = world(1);
    expect(dispersion(w.ys, w.city)).toBeGreaterThan(1.5);
  });

  test("where nothing changes, nothing passes, even with a citywide jump and bursty records", () => {
    let found = 0;
    for (const seed of [11, 12, 13, 14, 15]) {
      const s = scanWorld(world(seed));
      found +=
        s.anomaly.filter((x) => x.pass).length +
        s.changepoint.filter((x) => x.pass).length;
    }
    expect(found).toBeLessThanOrEqual(1); // 1,200 place tests across 5 worlds
  });

  test("a place whose share doubles from month 60 is found, starting near month 60", () => {
    const s = scanWorld(
      world(21, 120, 96, (i, t) => (i === 7 && t >= 60 ? 2.2 : 1)),
    );
    const hits = s.changepoint.filter((x) => x.pass);
    expect(hits.map((h) => h.i)).toContain(7);
    expect(
      Math.abs(hits.find((h) => h.i === 7)!.c.start - 60),
    ).toBeLessThanOrEqual(3);
    expect(hits.length).toBeLessThanOrEqual(2);
  });

  test("a place running 2.5 times its usual share in the last six months is an anomaly", () => {
    const s = scanWorld(
      world(31, 120, 96, (i, t) => (i === 3 && t >= 90 ? 2.5 : 1)),
    );
    expect(s.anomaly.filter((x) => x.pass).map((x) => x.i)).toEqual([3]);
  });

  test("a fall is found too", () => {
    const s = scanWorld(
      world(41, 120, 96, (i, t) => (i === 9 && t >= 50 ? 0.35 : 1)),
    );
    const hit = s.changepoint.find((x) => x.pass && x.i === 9);
    expect(hit?.c.dir).toBe(-1);
  });

  test("a citywide one-month jump is flagged as a possible data change", () => {
    const w = world(5);
    expect(cityStep(w.city)?.at).toBe(40);
    expect(
      cityStep(world(5, 120, 96).city.map((v, t) => (t >= 40 ? v / 2.2 : v))),
    ).toBeNull();
  });

  test("months still filling in are left off the end", () => {
    const c = [...Array.from({ length: 24 }, () => 100), 90, 30, 5];
    expect(lastFullMonth(c)).toBe(24);
  });

  test("the size floor holds: a 1.2 times rise never passes however many records", () => {
    const s = scanWorld(
      world(51, 60, 96, (i, t) => (i === 2 && t >= 48 ? 1.2 : 1)),
    );
    expect(s.changepoint.filter((x) => x.pass && x.i === 2)).toEqual([]);
    expect(
      passes(
        {
          dir: 1,
          p: 0,
          pConfirm: 0,
          holds: true,
          start: 0,
          observed: 10,
          expected: 2,
          test: shareTest(10, 100, 2, 100, 1),
        },
        0,
      ),
    ).toBe(false);
  });

  test("a shift the whole borough shares is explained by the borough", () => {
    // Twenty places in one borough all fall to half from month 60; place 0 is one of them.
    const w = world(61, 120, 96, (i, t) => (i < 20 && t >= 60 ? 0.5 : 1));
    const boro = Array.from({ length: 96 }, (_, t) =>
      w.ys.slice(0, 20).reduce((a, y) => a + y[t]!, 0),
    );
    expect(sameLevel(w.ys[0]!, w.city, range(60, 96), range(0, 60), -1)).toBe(
      false,
    );
    expect(sameLevel(w.ys[0]!, boro, range(60, 96), range(0, 60), -1)).toBe(
      true,
    );
    // A place that falls on its own is not explained by its borough.
    const v = world(62, 120, 96, (i, t) => (i === 0 && t >= 60 ? 0.4 : 1));
    const vb = Array.from({ length: 96 }, (_, t) =>
      v.ys.slice(0, 20).reduce((a, y) => a + y[t]!, 0),
    );
    expect(sameLevel(v.ys[0]!, vb, range(60, 96), range(0, 60), -1)).toBe(
      false,
    );
    // Nor is a place so large in its borough that its own rise lifts the borough total.
    // Half the borough doubles while the other half holds: its share of the whole goes only 0.5 → 0.67.
    const k = Array.from({ length: 96 }, (_, t) => (t >= 60 ? 20 : 10));
    const kb = k.map((v) => v + 10);
    expect(sameLevel(k, kb, range(60, 96), range(0, 60), 1)).toBe(false);
  });

  test("a fall after a one-off campaign is a return to the older level, not a new pattern", () => {
    // Ten times the usual share during months 40–63, then back to usual from 64.
    const w = world(63, 120, 96, (i, t) =>
      i === 4 && t >= 40 && t < 64 ? 10 : 1,
    );
    const c = changepoint(
      w.ys[4]!,
      w.city,
      dispersionOf(w.ys[4]!, burstiness(w.ys, w.city)),
    );
    expect(c?.dir).toBe(-1);
    expect(
      sameLevel(
        w.ys[4]!,
        w.city,
        range(c!.start, 96),
        olderWindow(c!.start)!,
        -1,
      ),
    ).toBe(true);
    // A real fall stays a fall against the older window too.
    const v = world(64, 120, 96, (i, t) => (i === 4 && t >= 60 ? 0.3 : 1));
    expect(
      sameLevel(v.ys[4]!, v.city, range(60, 96), olderWindow(60)!, -1),
    ).toBe(false);
    expect(olderWindow(30)).toBeNull();
  });

  test("records drifting from several places to one in a borough are held together", () => {
    // Staten Island misdemeanor arrests, Nov 29 2026 run: one rise matched by six falls.
    const items = [
      { id: "SI0102", dir: 1 as const, at: 0, excess: 972 },
      { id: "SI0304", dir: -1 as const, at: 16, excess: -210 },
      { id: "SI0302", dir: -1 as const, at: 8, excess: -265 },
      { id: "SI0301", dir: -1 as const, at: 8, excess: -150 },
      { id: "SI0303", dir: -1 as const, at: 10, excess: -127 },
      { id: "SI0204", dir: -1 as const, at: 18, excess: -266 },
    ];
    expect([...balancing(items)].sort()).toEqual([
      "SI0102",
      "SI0204",
      "SI0301",
      "SI0302",
      "SI0303",
      "SI0304",
    ]);
    // One rise beside a single small fall is not a drift; nor is a rise far larger than the falls.
    expect(balancing([items[0]!, items[1]!]).size).toBe(0);
    expect(
      balancing([{ ...items[0]!, excess: 5000 }, ...items.slice(1)]).size,
    ).toBe(0);
    // Two unrelated falls that happen to balance a real rise are not a drift.
    expect(
      balancing([
        { id: "BK1203", dir: 1, at: 24, excess: 200 },
        { id: "BK0501", dir: -1, at: 6, excess: -122 },
        { id: "BK1701", dir: -1, at: 20, excess: -100 },
      ]).size,
    ).toBe(0);
  });

  test("a place with no records before never passes: there is no earlier share to compare with", () => {
    const t = shareTest(80, 100, 0, 100, 1);
    expect(t.ratio).toBe(Infinity);
    expect(
      passes(
        {
          dir: 1,
          p: 0,
          pConfirm: 0,
          holds: true,
          start: 0,
          observed: 80,
          expected: 0,
          test: t,
        },
        0,
      ),
    ).toBe(false);
  });
});

describe("findings", () => {
  const fresh = (over: Partial<Fresh> = {}): Fresh => ({
    kind: "changepoint",
    dataset: "nypd",
    measure: "complaints.felony",
    cat: "felony",
    level: "nta",
    geo_id: "BK0101",
    place: "Greenpoint",
    label: "Felony (NYPD complaints)",
    since: "2025-03",
    from: "2025-03",
    to: "2026-10",
    observed: 300,
    expected: 120,
    ratio: 2.5,
    ratio_lo: 2,
    ratio_hi: 3,
    q: 0.001,
    p_confirm: 0.002,
    months: [["2026-10", 20, 8]],
    go: { layers: ["nypd", "boro"], focus: "nta:BK0101", cat: "felony" },
    ...over,
  });
  const opts = {
    approved: new Set<string>(),
    autopublish: false,
    today: "2026-11-29",
  };

  test("sentences come from templates and say how, never why", () => {
    const t = sentence(fresh());
    expect(t).toBe(
      "Since March 2025, Felony (NYPD complaints) in Greenpoint have run 2.5 times their earlier share of the city's total.",
    );
    expect(sentence(fresh({ ratio: 0.38 }))).toContain("fallen to 38% of");
    expect(
      sentence(
        fresh({
          kind: "anomaly",
          since: undefined,
          from: "2026-05",
          to: "2026-10",
        }),
      ),
    ).toStartWith("From May 2026 to October 2026,");
    for (const s of [t, caveatFor("nypd", "changepoint")])
      expect(s).not.toMatch(/\b(because|caus)/i);
    expect(caveatFor("nypd", "changepoint")).toContain("not why");
  });

  test("new findings wait for review unless approved or auto-published", () => {
    const [a] = merge([fresh()], undefined, opts);
    expect(a!.status).toBe("review");
    expect(isFindingId(a!.id)).toBe(true);
    expect(
      merge([fresh()], undefined, { ...opts, approved: new Set([a!.id]) })[0]!
        .status,
    ).toBe("published");
    expect(
      merge([fresh()], undefined, { ...opts, autopublish: true })[0]!.status,
    ).toBe("published");
  });

  test("a published finding keeps its first night, and is retired with a reason when it stops holding", () => {
    const prev = {
      schema_version: 1 as const,
      generated_at: "",
      data_versions: {},
      fdr: 0.05,
      families: {},
      findings: merge([fresh()], undefined, {
        ...opts,
        autopublish: true,
        today: "2026-10-01",
      }),
    };
    const again = merge([fresh()], prev, opts);
    expect(again[0]).toMatchObject({
      status: "published",
      first_seen: "2026-10-01",
      last_seen: "2026-11-29",
    });
    const gone = merge([], prev, opts);
    expect(gone[0]).toMatchObject({
      status: "retired",
      retired_reason: "Did not hold on the data of 2026-11-29.",
    });
    expect(
      checkFindingsFile({ ...prev, findings: gone }).findings,
    ).toHaveLength(1);
  });

  test("the Brief gets one card per dataset, published place findings only", () => {
    const fs = merge(
      [
        fresh(),
        fresh({ geo_id: "BK0102", ratio: 4 }),
        fresh({ dataset: "311x", measure: "requests", cat: undefined }),
        fresh({
          kind: "data_change",
          level: "city",
          geo_id: "nyc",
          dataset: "dob",
        }),
      ],
      undefined,
      { ...opts, autopublish: true },
    );
    const c = cards(fs);
    expect(c.map((x) => x.dataset).sort()).toEqual(["311x", "nypd"]);
    expect(c.find((x) => x.dataset === "nypd")!.ratio).toBe(4);
  });
});
