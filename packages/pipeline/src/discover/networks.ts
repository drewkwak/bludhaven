// Owner networks against buildings like theirs (ADR 0020, the plan's "network outlier"). For each
// network and problem lane: the records on its lots against what buildings like each lot would have
// (the rate of the other buildings in its peer group times the lot's homes, summed). A finding needs a large ratio that holds the
// year before, more than a few lots above their own expected count, and the ratio still high with
// the worst lot left out, so one building cannot make a landlord look bad. Never auto-published.
import { monthOf } from "@bludhaven/schema/building";
import type { Duck } from "../duck";
import { q } from "../duck";
import { ORG_RE } from "../buildings/build";
import { groupRates, measureOf, type LotData, type LotRow } from "../lots/peers";
import type { Fresh } from "./findings";
import { bh } from "./stats";
import { shareTest } from "./scan";

export const NETWORK_RULES = { minLots: 5, minHomes: 100, minCount: 20, ratio: 2, ratioPrev: 1.5, pPrev: 0.05, fdr: 0.05, above: 3, worstOut: 1.5 } as const;

export interface NetworkMeta { name: string; n: number; units: number; office: boolean }

export interface NetworkResult {
  id: string;
  key: string;
  year: number;
  observed: number;
  expected: number;
  ratio: number;
  lo: number;
  hi: number;
  q: number;
  ratioPrev: number;
  pPrev: number;
  /** Lots compared, lots above their own expected count, and the ratio without the worst lot. */
  lots: number;
  above: number;
  worstOut: number;
}

/** How far lot counts scatter beyond Poisson around their expected count: mean Pearson ratio, 1..100. */
export function lotDispersion(lots: readonly LotRow[], counts: ReadonlyMap<string, number>, rate: (l: LotRow) => number): number {
  let s = 0, k = 0;
  for (const l of lots) {
    const e = rate(l) * l.homes;
    if (e < 1) continue;
    const n = counts.get(l.bbl) ?? 0;
    s += ((n - e) * (n - e)) / e;
    k++;
  }
  return Math.min(100, Math.max(1, k ? s / k : 1));
}

/** Every network × measure test, and the ones that pass. Pure. */
export function testNetworks(data: LotData, members: ReadonlyMap<string, string>, meta: ReadonlyMap<string, NetworkMeta>): { tested: number; discovered: number; held: number; passed: NetworkResult[] } {
  const byNet = new Map<string, LotRow[]>();
  for (const l of data.lots) {
    const id = members.get(l.bbl);
    if (id && meta.has(id)) (byNet.get(id) ?? byNet.set(id, []).get(id)!).push(l);
  }
  const nets = [...byNet].filter(([id]) => nameable(meta.get(id)!)).filter(([, ls]) => ls.length >= NETWORK_RULES.minLots && ls.reduce((a, l) => a + l.homes, 0) >= NETWORK_RULES.minHomes);
  const cands: (Omit<NetworkResult, "q"> & { p: number })[] = [];
  let untested = 0;
  for (const [key, byYear] of data.counts) {
    const year = data.latest.get(key);
    const cur = year == null ? undefined : byYear.get(year);
    if (year == null || !cur) continue;
    const prev = byYear.get(year - 1);
    const rc = groupRates(data.lots, cur), rp = groupRates(data.lots, prev);
    const rateC = (l: LotRow) => rc.get(l.group)?.rate ?? 0, rateP = (l: LotRow) => rp.get(l.group)?.rate ?? 0;
    const N = [...rc.values()].reduce((a, g) => a + g.n, 0), Np = [...rp.values()].reduce((a, g) => a + g.n, 0);
    const phi = lotDispersion(data.lots, cur, rateC), phiP = prev ? lotDispersion(data.lots, prev, rateP) : phi;
    for (const [id, ls] of nets) {
      // Peers are the other buildings in each group: a large network would otherwise raise its own bar.
      const own = new Map<string, { h: number; n: number; np: number }>();
      for (const l of ls) {
        const o = own.get(l.group) ?? own.set(l.group, { h: 0, n: 0, np: 0 }).get(l.group)!;
        o.h += l.homes; o.n += cur.get(l.bbl) ?? 0; o.np += prev?.get(l.bbl) ?? 0;
      }
      const rest = (g: ReturnType<typeof groupRates>, l: LotRow, which: "n" | "np") => {
        const x = g.get(l.group), o = own.get(l.group)!;
        return x && x.homes > o.h ? Math.max(0, x.n - o[which]) / (x.homes - o.h) : 0;
      };
      let O = 0, E = 0, Op = 0, Ep = 0, above = 0, worst = { d: -Infinity, n: 0, e: 0 };
      for (const l of ls) {
        const n = cur.get(l.bbl) ?? 0, e = rest(rc, l, "n") * l.homes;
        O += n; E += e;
        Op += prev?.get(l.bbl) ?? 0; Ep += rest(rp, l, "np") * l.homes;
        if (n >= 1 && n > e) above++;
        if (n - e > worst.d) worst = { d: n - e, n, e };
      }
      if (O < NETWORK_RULES.minCount || E <= 0 || N <= O) { untested++; continue; }
      const t = shareTest(O, E, N - O, N - E, phi);
      const tp = prev && Ep > 0 && Np > Op ? shareTest(Op, Ep, Np - Op, Np - Ep, phiP) : null;
      const worstOut = E - worst.e > 0 ? (O - worst.n) / (E - worst.e) : 0;
      cands.push({ id, key, year, observed: O, expected: E, ratio: O / E, lo: t.lo, hi: t.hi, p: t.pUp, ratioPrev: tp && Ep > 0 ? Op / Ep : 0, pPrev: tp?.pUp ?? 1, lots: ls.length, above, worstOut });
    }
  }
  const qs = bh(cands.map((c) => c.p).concat(Array.from({ length: untested }, () => 1)));
  const withQ = cands.map((c, i) => ({ ...c, q: qs[i]! }));
  const found = withQ.filter((c) => c.q < NETWORK_RULES.fdr && c.ratio >= NETWORK_RULES.ratio);
  const held = found
    .filter((c) => c.ratioPrev >= NETWORK_RULES.ratioPrev && c.pPrev < NETWORK_RULES.pPrev && c.above >= NETWORK_RULES.above && c.worstOut >= NETWORK_RULES.worstOut)
    .map(({ p: _p, ...c }) => c);
  // One finding per network and lane: its complaint categories tell one story, so the strongest
  // (by the interval's low end) speaks for the lane and the rest stay in the count of tests.
  const best = new Map<string, NetworkResult>();
  for (const c of held) {
    const k = `${c.id}|${measureOf(c.key).lane}`, b = best.get(k);
    if (!b || c.lo > b.lo) best.set(k, c);
  }
  const passed = [...best.values()].sort((a, b) => b.lo - a.lo);
  return { tested: cands.length + untested, discovered: found.length, held: held.length, passed };
}

/** The finding's place words: "the network around Acme Management LLC", or "run from 185 MADISON AVE". */
export const networkPlace = (m: NetworkMeta) => (m.office ? `the network run from ${cleanName(m.name)}` : `the network around ${cleanName(m.name)}`);

/**
 * A network may be named only after an organization or an address (ADR 0013: people are never
 * shown). A name that reads as neither, such as a person or a court receiver, keeps its finding off
 * the list entirely: there is no way to write the sentence without naming someone.
 */
export const nameable = (m: NetworkMeta) => m.office || /^\d/.test(m.name.trim()) || (new RegExp(ORG_RE).test(m.name.toUpperCase()) && !/\bAS RECEIVER\b|\bRECEIVER\b/.test(m.name.toUpperCase()));

/** A name as records truncate it ("... FUN D COMPANY,"): single spaces, no trailing punctuation. */
export const cleanName = (s: string) => s.replace(/\s+/g, " ").replace(/[\s,.;:&-]+$/, "").trim();

const ym = (m: number) => { const { year, month } = monthOf(m); return `${year}-${String(month).padStart(2, "0")}`; };

/**
 * The evidence figure for each passing test: the network's records a month for the last 36 months,
 * and what buildings like its lots would have had (each peer group's monthly rate times homes).
 */
export async function networkMonths(d: Duck, data: LotData, members: ReadonlyMap<string, string>, results: readonly NetworkResult[], tmp: string): Promise<Map<string, [string, number, number][]>> {
  const out = new Map<string, [string, number, number][]>();
  if (!results.length) return out;
  const from = data.lastMonth - 35;
  const ids = new Set(results.map((r) => r.id));
  await Bun.write(tmp, data.lots.map((l) => JSON.stringify({ bbl: l.bbl, grp: l.group, homes: l.homes, net: ids.has(members.get(l.bbl) ?? "") ? members.get(l.bbl) : null })).join("\n"));
  await d.run(`CREATE OR REPLACE TEMP TABLE lotg AS SELECT * FROM read_json(${q(tmp)}, format='newline_delimited', columns={bbl: 'VARCHAR', grp: 'VARCHAR', homes: 'INT', net: 'VARCHAR'})`);
  const rawKeys = (await d.all<{ key: string }>(`SELECT DISTINCT key FROM lot_ev`)).map((r) => r.key).filter((k) => results.some((r) => r.key === measureOf(k).key));
  const homes = new Map<string, number>();
  for (const l of data.lots) homes.set(l.group, (homes.get(l.group) ?? 0) + l.homes);
  for (const raw of rawKeys) {
    const key = measureOf(raw).key;
    const grp = await d.all<{ grp: string; m: number; n: number }>(`SELECT g.grp, e.m, sum(e.n)::BIGINT n FROM lot_ev e JOIN lotg g USING (bbl) WHERE e.key = ${q(raw)} AND e.m >= ${from} GROUP BY ALL`);
    const rate = new Map(grp.map((r) => [`${r.grp}|${r.m}`, Number(r.n) / (homes.get(r.grp) ?? 1)]));
    const net = await d.all<{ net: string; m: number; n: number }>(`SELECT g.net, e.m, sum(e.n)::BIGINT n FROM lot_ev e JOIN lotg g USING (bbl) WHERE g.net IS NOT NULL AND e.key = ${q(raw)} AND e.m >= ${from} GROUP BY ALL`);
    const obs = new Map(net.map((r) => [`${r.net}|${r.m}`, Number(r.n)]));
    for (const r of results.filter((x) => x.key === key)) {
      const mine = data.lots.filter((l) => members.get(l.bbl) === r.id);
      const prev = out.get(`${r.id}|${key}`) ?? Array.from({ length: 36 }, (_, i) => [ym(from + i), 0, 0] as [string, number, number]);
      for (let i = 0; i < 36; i++) {
        const m = from + i;
        prev[i]![1] += obs.get(`${r.id}|${m}`) ?? 0;
        prev[i]![2] += mine.reduce((a, l) => a + (rate.get(`${l.group}|${m}`) ?? 0) * l.homes, 0);
      }
      out.set(`${r.id}|${key}`, prev);
    }
  }
  for (const v of out.values()) for (const row of v) row[2] = Math.round(row[2] * 10) / 10;
  return out;
}

/** A passing test as a finding for merge(); it always waits for review (findings.ts). */
export function networkFresh(r: NetworkResult, m: NetworkMeta, months: [string, number, number][], me = measureOf(r.key)): Fresh {
  return {
    kind: "network", dataset: me.lane, measure: r.key, level: "network", geo_id: r.id, place: networkPlace(m), label: me.phrase,
    from: `${r.year}-01`, to: `${r.year}-12`, observed: Math.round(r.observed), expected: Math.round(r.expected * 10) / 10,
    ratio: Math.round(r.ratio * 100) / 100, ratio_lo: Math.round(r.lo * 100) / 100, ratio_hi: Math.round(r.hi * 100) / 100,
    q: Number(r.q.toPrecision(2)), p_confirm: Number(r.pPrev.toPrecision(2)), months, go: { layers: [] },
  };
}
