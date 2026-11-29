// The standouts scan for one level (ADR 0018): every measure, every place, against its borough.
// Pure: run.ts reads the cubes and writes the files.
import type { Standout } from "@bludhaven/schema";
import { bh, binomLower, binomUpper, median } from "../discover/stats";
import { dirWeight, type Polarity } from "./relevance";

export interface Place { id: string; borough: string; homes: number }
export interface MeasureIn {
  m: string;
  dataset: string;
  label: string;
  polarity: Polarity;
  relevance: number;
  year: number;
  cur: ReadonlyMap<string, number>;
  prev?: ReadonlyMap<string, number>;
}

const groupBy = <T>(xs: readonly T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of xs) (m.get(key(x)) ?? m.set(key(x), []).get(key(x))!).push(x);
  return m;
};

/**
 * The bar a standout must clear (ADR 0018, 3). Past `where` times the borough's rate, records
 * usually land where an agency books them (a station house, a courthouse, one serial caller), so
 * the score is cut back, though the standout stays.
 */
export const RULES = { minCount: 20, ratio: 2, z: 2.5, zPrev: 1.5, q: 0.01, madFloor: 0.35, zCap: 6, keep: 6, where: 20, oneSource: 0.5 } as const;

/** Robust z of log rates per place against its borough: (x − median) ÷ (1.4826 · MAD), MAD floored. */
export function robustZ(places: readonly Place[], counts: ReadonlyMap<string, number>): Map<string, number> {
  const lr = new Map(places.map((p) => [p.id, Math.log(((counts.get(p.id) ?? 0) + 0.5) / p.homes)]));
  const out = new Map<string, number>();
  const byB = groupBy(places, (p) => p.borough);
  for (const ps of byB.values()) {
    const xs = ps.map((p) => lr.get(p.id)!);
    const med = median(xs);
    const mad = Math.max(1.4826 * median(xs.map((x) => Math.abs(x - med))), RULES.madFloor);
    for (const p of ps) out.set(p.id, (lr.get(p.id)! - med) / mad);
  }
  return out;
}

/** Mid-rank percentile 0..100 of v among sorted values. */
export function pctOf(sorted: readonly number[], v: number): number {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m]! < v) lo = m + 1; else hi = m; }
  let eq = lo;
  while (eq < sorted.length && sorted[eq] === v) eq++;
  return sorted.length ? Math.round(((lo + (eq - lo) / 2) / sorted.length) * 1000) / 10 : 50;
}

interface Cand { s: Standout; place: string; dataset: string; p: number; expected: number }

/**
 * Standouts per place at one level, strongest first and one per dataset. `minHomes` drops places
 * too small to compare; boroughs with fewer than five such places are not ranked.
 */
export function scanLevel(places: readonly Place[], measures: readonly MeasureIn[], minHomes: number): Map<string, Standout[]> {
  const ok = places.filter((p) => p.homes >= minHomes);
  const byB = groupBy(ok, (p) => p.borough);
  const cands: Cand[] = [];
  let untested = 0;
  for (const me of measures) {
    const z = robustZ(ok, me.cur);
    const zp = me.prev ? robustZ(ok, me.prev) : undefined;
    const rates = ok.map((p) => (me.cur.get(p.id) ?? 0) / p.homes).sort((a, b) => a - b);
    // One place holding most of a widespread measure's citywide count is a record-keeping artifact
    // (one filing with every unit of a complex, one address an agency books everything to), not a pattern.
    const total = ok.reduce((a, p) => a + (me.cur.get(p.id) ?? 0), 0);
    const spread = ok.filter((p) => (me.cur.get(p.id) ?? 0) > 0).length >= 20;
    for (const [borough, ps] of byB) {
      if (ps.length < 5) continue;
      const N = ps.reduce((a, p) => a + (me.cur.get(p.id) ?? 0), 0);
      const H = ps.reduce((a, p) => a + p.homes, 0);
      if (N < RULES.minCount) continue;
      const R = N / H;
      // A measure found in few of the borough's places says where a program runs, not what stands
      // out: its score scales with the share of places that have any (full weight from one half).
      const coverage = Math.min(ps.filter((p) => (me.cur.get(p.id) ?? 0) > 0).length / ps.length / 0.5, 1);
      const sorted = ps.map((p) => ({ id: p.id, r: (me.cur.get(p.id) ?? 0) / p.homes })).sort((a, b) => b.r - a.r);
      const rankHi = new Map(sorted.map((x, i) => [x.id, i + 1]));
      for (const p of ps) {
        const n = me.cur.get(p.id) ?? 0;
        if (spread && n > total * RULES.oneSource) continue;
        const share = p.homes / H, expected = R * p.homes, rate = n / p.homes;
        const zz = z.get(p.id)!, zprev = zp?.get(p.id) ?? null;
        for (const dir of [1, -1] as const) {
          // Few of one category mostly means few records at all, so only whole measures run low.
          const w = dir === -1 && me.m.includes(".") ? 0 : dirWeight(me.polarity, dir);
          if (w === 0) continue;
          // A test that cannot pass the count floor still counts toward the false-discovery step, but
          // needs no record: at the lot level that is millions of them.
          if (dir === 1 ? n < RULES.minCount : expected < RULES.minCount) { untested++; continue; }
          const pval = dir === 1 ? binomUpper(n, N, share) : binomLower(n, N, share);
          const s: Standout = {
            m: me.m, label: me.label, dir, polarity: me.polarity, year: me.year, n, rate: Math.round(rate * 1e5) / 100,
            peer_rate: Math.round(R * 1e5) / 100, ratio: R > 0 ? Math.round((rate / R) * 100) / 100 : 0,
            rank: dir === 1 ? rankHi.get(p.id)! : ps.length + 1 - rankHi.get(p.id)!, of: ps.length, borough,
            pct: pctOf(rates, rate), z: Math.round(zz * 100) / 100, z_prev: zprev == null ? null : Math.round(zprev * 100) / 100, q: 1,
            score: Math.round((Math.min(Math.abs(zz), RULES.zCap) / RULES.zCap) * me.relevance * w * coverage * (R > 0 && rate / R > RULES.where ? 0.7 : 1) * 1000) / 1000,
          };
          // Every place and direction is a test, so the false-discovery step counts them all.
          cands.push({ s, place: p.id, dataset: me.dataset, p: pval, expected });
        }
      }
    }
  }
  const qs = bh(cands.map((c) => c.p).concat(Array.from({ length: untested }, () => 1)));
  const per = new Map<string, Cand[]>();
  cands.forEach((c, i) => {
    const s = c.s;
    s.q = Number(qs[i]!.toPrecision(2));
    const pass = s.dir === 1
      ? s.n >= RULES.minCount && s.ratio >= RULES.ratio && s.z >= RULES.z && (s.z_prev == null || s.z_prev >= RULES.zPrev)
      : c.expected >= RULES.minCount && s.ratio <= 1 / RULES.ratio && s.z <= -RULES.z && (s.z_prev == null || s.z_prev <= -RULES.zPrev);
    if (pass && s.q < RULES.q) (per.get(c.place) ?? per.set(c.place, []).get(c.place)!).push(c);
  });
  const out = new Map<string, Standout[]>();
  for (const [place, cs] of per) {
    cs.sort((a, b) => b.s.score - a.s.score || Math.abs(b.s.z) - Math.abs(a.s.z) || a.s.m.localeCompare(b.s.m));
    const seen = new Set<string>();
    const items = cs.filter((c) => !seen.has(c.dataset) && !!seen.add(c.dataset)).slice(0, RULES.keep).map((c) => c.s);
    out.set(place, items);
  }
  return out;
}
