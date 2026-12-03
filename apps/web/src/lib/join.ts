// Joined questions (ADR 0012): a second dataset picks the areas, the primary colors them. Both
// sides are values per area keyed by the same id list, so the join is a walk over one array. Pure,
// so the map, the slots, the dossier and the tests always agree.
import { type ViewSearch, type WhereCmp } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadCube, loadIds, loadManifest, type Places } from "./data";
import { eventFrame } from "./eventFrame";
import { metricOf } from "./stats";
import { frame, resolve } from "./view";
import { m } from "../paraglide/messages.js";

/** Areas in the top (or bottom) fifth of the second dataset count as "where it is highest". */
export const TOP_SHARE = 0.2;

export interface Series {
  level: "tract" | "nta" | "zip";
  ids: string[];
  values: (number | null)[];
  /** Rent is a median per area (compared by the median of areas); counts are compared per area on average. */
  kind: "rent" | "count";
  /** What one value is, in plain words: "evictions", "rent change". */
  label: string;
  period?: string;
}

export interface JoinStats {
  cmp: WhereCmp;
  level: Series["level"];
  /** The areas the second dataset picks (every area with both values, for "vs"). */
  lit: Set<string>;
  inN: number;
  outN: number;
  /** The primary in the lit areas and in the other areas: median for rent, mean per area for counts. */
  inValue: number | null;
  outValue: number | null;
  /** inValue / outValue, when both are positive. */
  ratio: number | null;
  /** Spearman rank correlation of the two measures over areas with both values. */
  rho: number | null;
  /** The value that splits the second dataset (its top- or bottom-fifth cut). */
  cut?: number;
  pairs: { id: string; a: number; b: number }[];
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** Ranks with ties averaged (1-based). */
function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0]);
  const out: number[] = Array.from({ length: xs.length }, () => 0);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k]![1]] = r;
    i = j + 1;
  }
  return out;
}

export function spearman(a: number[], b: number[]): number | null {
  if (a.length < 8 || a.length !== b.length) return null;
  const ra = ranks(a), rb = ranks(b);
  const ma = mean(ra)!, mb = mean(rb)!;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < ra.length; i++) {
    const x = ra[i]! - ma, y = rb[i]! - mb;
    num += x * y; da += x * x; db += y * y;
  }
  return da && db ? num / Math.sqrt(da * db) : null;
}

/** Tract counts summed into NTAs, so a tract dataset can join a primary drawn by neighborhood. */
export function toNta(s: Series, places: Places): Series {
  if (s.level !== "tract" || s.kind !== "count") return s;
  const sums = new Map<string, number>();
  s.ids.forEach((id, i) => {
    const v = s.values[i];
    const nta = places.tract[id]?.[1];
    if (v == null || !nta) return;
    sums.set(nta, (sums.get(nta) ?? 0) + v);
  });
  const ids = [...sums.keys()];
  return { ...s, level: "nta", ids, values: ids.map((id) => sums.get(id)!) };
}

/**
 * A focused place's tracts as ids at the join's level: the tracts, their NTAs, or the ZIP code
 * whose center is nearest each tract's center (ZIP codes and tracts do not nest).
 */
export function withinAt(level: Series["level"], tracts: Set<string> | undefined, places: Places | undefined): Set<string> | undefined {
  if (!tracts || level === "tract" || !places) return tracts;
  const out = new Set<string>();
  const zips = Object.entries(places.zip ?? {});
  for (const id of tracts) {
    const t = places.tract[id];
    if (!t) continue;
    if (level === "nta") { out.add(t[1]); continue; }
    let best: string | undefined, d = Infinity;
    for (const [z, [x, y]] of zips) { const e = (x - t[3]) ** 2 + (y - t[4]) ** 2; if (e < d) { d = e; best = z; } }
    if (best) out.add(best);
  }
  return out;
}

/**
 * Join a primary and a second dataset on the area. `within` limits both sides (a focused place).
 * Areas missing either value are left out of every number.
 */
export function joinStats(a: Series, b: Series, cmp: WhereCmp, within?: Set<string>): JoinStats | undefined {
  if (a.level !== b.level) return undefined;
  const bv = new Map<string, number>();
  b.ids.forEach((id, i) => {
    const v = b.values[i];
    // A count dataset has no row for an area with nothing in it; treat a missing count as zero.
    if (v != null) bv.set(id, v);
  });
  const rows: { id: string; a: number; b: number }[] = [];
  a.ids.forEach((id, i) => {
    const av = a.values[i];
    if (av == null || (within && !within.has(id))) return;
    const v = bv.get(id) ?? (b.kind === "count" ? 0 : undefined);
    if (v === undefined) return;
    rows.push({ id, a: av, b: v });
  });
  if (!rows.length) return undefined;
  let pick: (r: { b: number }) => boolean;
  let cut: number | undefined;
  const sorted = rows.map((r) => r.b).sort((p, q) => p - q);
  if (cmp === "top" || cmp === "bottom") {
    const k = Math.max(1, Math.round(sorted.length * TOP_SHARE));
    cut = cmp === "top" ? sorted[sorted.length - k]! : sorted[k - 1]!;
    // Counts with many ties at zero: "bottom" is the areas with none, never a fifth chosen at random.
    if (cmp === "bottom" && b.kind === "count" && cut === 0) pick = (r) => r.b === 0;
    else pick = cmp === "top" ? (r) => r.b >= cut! && (b.kind !== "count" || r.b > 0) : (r) => r.b <= cut!;
  } else if (cmp === "any") pick = (r) => r.b > 0;
  else if (cmp === "none") pick = (r) => r.b <= 0;
  else pick = () => true;
  const lit = new Set<string>();
  const ins: number[] = [], outs: number[] = [];
  for (const r of rows) {
    if (pick(r)) { lit.add(r.id); ins.push(r.a); } else outs.push(r.a);
  }
  const agg = a.kind === "rent" ? median : mean;
  const inValue = agg(ins), outValue = cmp === "vs" ? null : agg(outs);
  const ratio = inValue != null && outValue != null && inValue > 0 && outValue > 0 && a.kind === "count" ? inValue / outValue : null;
  return {
    cmp, level: a.level, lit, inN: ins.length, outN: outs.length, inValue, outValue, ratio,
    rho: spearman(rows.map((r) => r.a), rows.map((r) => r.b)), cut, pairs: rows,
  };
}

/**
 * A 95% interval for a rank correlation over n areas (Fisher z, with the Spearman standard error
 * 1.06/sqrt(n-3) of Fieller, Hartley and Pearson); undefined under 10 areas.
 */
export function rhoInterval(rho: number, n: number): [number, number] | undefined {
  if (n < 10) return undefined;
  const z = Math.atanh(Math.max(-0.9999, Math.min(0.9999, rho))), se = 1.06 / Math.sqrt(n - 3);
  return [Math.tanh(z - 1.96 * se), Math.tanh(z + 1.96 * se)];
}

/**
 * The areas furthest off the pattern, by rank (x and y from 0 to 1): high on y but low on x, and
 * low on y but high on x, `k` of each, furthest first. Against a positive link these break it;
 * against a negative one, they are the places that follow it hardest.
 */
export function offPattern<P extends { x: number; y: number }>(points: readonly P[], k: number): { upLeft: P[]; downRight: P[] } {
  const by = (sign: number) => points.filter((p) => sign * (p.y - p.x) > 0.5).sort((a, b) => sign * (b.y - b.x) - sign * (a.y - a.x)).slice(0, k);
  return { upLeft: by(1), downRight: by(-1) };
}

/** Plain words for a rank correlation, with its number: "moderate, 0.42". */
export function corrWords(rho: number): string {
  const r = Math.abs(rho);
  const w = r < 0.1 ? "none" : `${r < 0.3 ? "weak" : r < 0.5 ? "mod" : r < 0.7 ? "strong" : "vstrong"}_${rho > 0 ? "pos" : "neg"}`;
  return m.tpl_corr({ w, r: `${rho < 0 ? "−" : ""}${r.toFixed(2)}` });
}

/** The second dataset of a where step, as values per area at the level asked. */
export async function loadSecond(boot: Boot, search: ViewSearch, step: { dataset: string; x?: string }, level: Series["level"], places?: Places): Promise<Series | undefined> {
  if (step.dataset === "rent") {
    const rent = boot.datasets.rent!;
    const lens = step.x === "amount" ? "amount" : "change";
    const r = resolve(rent, { ...search, level: level === "zip" ? "zip" : level, lens, year: undefined, from: undefined });
    if (!r || r.info.level !== level) return undefined;
    const e = r.info.entry;
    const cur = e.slices[r.year]?.[r.basis];
    const base = lens === "change" ? e.slices[r.from]?.[r.basis] : undefined;
    if (!cur) return undefined;
    const [ids, c, b] = await Promise.all([loadIds(e.ids), loadCube(cur), base ? loadCube(base) : undefined]);
    const fr = frame(r, rent, ids, c, b);
    const per = (y: number) => e.periods[y] ?? String(y);
    return { level, ids, values: ids.map((_, i) => metricOf(r, fr, i)), kind: "rent", label: lens === "change" ? "rent change" : "median rent",
      period: lens === "change" ? `${per(r.from)} to ${per(r.year)}` : per(r.year) };
  }
  const m = await loadManifest(boot.root, boot.datasets, step.dataset);
  const ev = m ? await eventFrame(m, search.year ?? 9999, step.x, undefined, level) : undefined;
  if (!ev) return undefined;
  const s: Series = { level: ev.level, ids: ev.frame.ids, values: ev.frame.areas.map((x) => x.value), kind: "count", label: `${ev.catLabel ? `${ev.catLabel.toLowerCase()} ` : ""}${ev.unit.split(".")[0]!.replace(/[_-]+/g, " ")}`, period: ev.period };
  return s.level === level ? s : level === "nta" && places ? toNta(s, places) : undefined;
}
