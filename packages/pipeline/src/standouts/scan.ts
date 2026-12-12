// The standouts scan for one level (ADR 0018): polarity, relevance, flood-capped filtering, and
// scanning every measure and place against its borough. Pure: run.ts reads the cubes and writes files.
import { domainOfId, indexEntry, PRESETS } from "@bludhaven/catalog";
import type { Standout, StandoutLevel } from "@bludhaven/schema";
import { bh, binomLower, binomUpper, median } from "../stats";

export type Polarity = "worse" | "better" | "neutral";

/** By catalog domain: what bears on living in a place first. Unknown domains read as reference. */
export const DOMAIN_WEIGHT: Record<string, number> = {
  housing: 1, safety: 1, health: 1, buildings: 0.85, "311": 0.85, transit: 0.7, education: 0.7,
  business: 0.5, social: 0.45, government: 0.25, reference: 0.25,
};

const PRESET_POLARITY = new Map<string, Polarity>(
  Object.values(PRESETS).flatMap((p) => p.groups.flatMap((g) => g.measures.flatMap((m) => (m.dataset ? [[m.cat ? `${m.dataset}.${m.cat}` : m.dataset, m.polarity] as const] : [])))),
);

const WORSE = /\b(violations?|complaints?|fail(ed|ures?)?|active|infest\w*|injur\w*|kill\w*|deaths?|fatal\w*|crimes?|felon\w*|shoot\w*|arrests?|evict\w*|vacate|hazard\w*|illegal|unsafe|lead|mold|rats?|rodents?|pests?|bedbugs?|noise|leaks?|crash\w*|collisions?|litigation|harass\w*|stop work|unsanitary|heat|hot water|homeless\w*|overdose\w*|spills?|asbestos|defective|inoperative|broken|damaged|dangerous|abandoned|dirty|odou?rs?|smoke|fires?|floods?|flooding|sewers?|garbage|trash|graffiti|dumping|no permit)\b/i;
const BETTER = /\b(passed|trees?|good|gardens?|parks?|green\w*|libraries|library|farmers markets?|bike lanes?|planted|affordable)\b/i;

/** A measure's polarity: the catalog's, else from the words that name it, else neutral. */
export function polarityOf(m: string, label: string, catLabel?: string): Polarity {
  const p = PRESET_POLARITY.get(m);
  if (p) return p;
  const words = catLabel ?? label;
  return BETTER.test(words) ? "better" : WORSE.test(words) ? "worse" : "neutral";
}

/** Relevance 0..1 of a dataset's measure before learned multiplier. */
export function relevanceOf(dataset: string, latestYear: number, nowYear: number, years: number): number {
  const e = indexEntry(dataset);
  const d = DOMAIN_WEIGHT[domainOfId(dataset)] ?? DOMAIN_WEIGHT.reference!;
  return d * (nowYear - latestYear > 2 ? 0.3 : 1) * (e?.archived ? 0.4 : 1) * (e && e.tier > 1 ? 0.6 : 1) * (years < 2 ? 0.6 : 1);
}

/** How a direction reads for a polarity: a problem, a plain fact, or good news. */
export const dirWeight = (polarity: Polarity, dir: 1 | -1) =>
  polarity === "worse" ? (dir === 1 ? 1 : 0) : polarity === "better" ? (dir === -1 ? 1 : 0.4) : dir === 1 ? 0.6 : 0;

/** A capped spot as the manifest lists it (headline.floods.cells). */
export interface CappedCell { year: number; tract?: string; nta?: string; zip?: string }

/** The place ids at a level that had a capped spot in a year. */
export const cappedPlaces = (cells: readonly CappedCell[] | undefined, level: StandoutLevel, year: number) =>
  new Set((cells ?? []).flatMap((c) => (c.year === year && c[level] ? [c[level]] : [])));

/** The values without the places that had a capped spot that year. */
export function withoutCapped<V>(values: Map<string, V>, cells: readonly CappedCell[] | undefined, level: StandoutLevel, year: number) {
  const out = cappedPlaces(cells, level, year);
  return out.size ? new Map([...values].filter(([id]) => !out.has(id))) : values;
}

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

/** The bar a standout must clear (ADR 0018, 3). */
export const RULES = { minCount: 20, ratio: 2, z: 2.5, zPrev: 1.5, q: 0.01, madFloor: 0.35, zCap: 6, keep: 6, where: 20, oneSource: 0.5 } as const;

/** Robust z of log rates per place against its borough: (x − median) ÷ (1.4826 · MAD), MAD floored. */
export function robustZ(places: readonly Place[], counts: ReadonlyMap<string, number>): Map<string, number> {
  const lr = new Map(places.map((p) => [p.id, Math.log(((counts.get(p.id) ?? 0) + 0.5) / p.homes)]));
  const out = new Map<string, number>();
  for (const ps of groupBy(places, (p) => p.borough).values()) {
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

/** Standouts per place at one level, strongest first and one per dataset. */
export function scanLevel(places: readonly Place[], measures: readonly MeasureIn[], minHomes: number): Map<string, Standout[]> {
  const ok = places.filter((p) => p.homes >= minHomes);
  const byB = groupBy(ok, (p) => p.borough);
  const cands: Cand[] = [];
  let untested = 0;
  for (const me of measures) {
    const z = robustZ(ok, me.cur);
    const zp = me.prev ? robustZ(ok, me.prev) : undefined;
    const rates = ok.map((p) => (me.cur.get(p.id) ?? 0) / p.homes).sort((a, b) => a - b);
    const total = ok.reduce((a, p) => a + (me.cur.get(p.id) ?? 0), 0);
    const spread = ok.filter((p) => (me.cur.get(p.id) ?? 0) > 0).length >= 20;
    for (const [borough, ps] of byB) {
      if (ps.length < 5) continue;
      const N = ps.reduce((a, p) => a + (me.cur.get(p.id) ?? 0), 0);
      const H = ps.reduce((a, p) => a + p.homes, 0);
      if (N < RULES.minCount) continue;
      const R = N / H;
      const coverage = Math.min(ps.filter((p) => (me.cur.get(p.id) ?? 0) > 0).length / ps.length / 0.5, 1);
      const sorted = ps.map((p) => ({ id: p.id, r: (me.cur.get(p.id) ?? 0) / p.homes })).sort((a, b) => b.r - a.r);
      const rankHi = new Map(sorted.map((x, i) => [x.id, i + 1]));
      for (const p of ps) {
        const n = me.cur.get(p.id) ?? 0;
        if (spread && n > total * RULES.oneSource) continue;
        const share = p.homes / H, expected = R * p.homes, rate = n / p.homes;
        const zz = z.get(p.id)!, zprev = zp?.get(p.id) ?? null;
        for (const dir of [1, -1] as const) {
          const w = dir === -1 && me.m.includes(".") ? 0 : dirWeight(me.polarity, dir);
          if (w === 0) continue;
          if (dir === 1 ? n < RULES.minCount : expected < RULES.minCount) { untested++; continue; }
          const pval = dir === 1 ? binomUpper(n, N, share) : binomLower(n, N, share);
          const s: Standout = {
            m: me.m, label: me.label, dir, polarity: me.polarity, year: me.year, n, rate: Math.round(rate * 1e5) / 100,
            peer_rate: Math.round(R * 1e5) / 100, ratio: R > 0 ? Math.round((rate / R) * 100) / 100 : 0,
            rank: dir === 1 ? rankHi.get(p.id)! : ps.length + 1 - rankHi.get(p.id)!, of: ps.length, borough,
            pct: pctOf(rates, rate), z: Math.round(zz * 100) / 100, z_prev: zprev == null ? null : Math.round(zprev * 100) / 100, q: 1,
            score: Math.round((Math.min(Math.abs(zz), RULES.zCap) / RULES.zCap) * me.relevance * w * coverage * (R > 0 && rate / R > RULES.where ? 0.7 : 1) * 1000) / 1000,
          };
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
    out.set(place, cs.filter((c) => !seen.has(c.dataset) && !!seen.add(c.dataset)).slice(0, RULES.keep).map((c) => c.s));
  }
  return out;
}
