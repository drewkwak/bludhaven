// Lots and buildings like them (ADR 0020). A lot's peers share its borough, size band and era, so a
// big old walk-up is compared with big old walk-ups, not with its borough. Used by the lot standouts
// (standouts/lots.ts) and the owner network test (discover/networks.ts). Reads the lot warehouse
// that buildings:build writes; nothing here is published as is.
import { existsSync } from "node:fs";
import { monthOf } from "@bludhaven/schema/building";
import { paths } from "../config";
import type { Duck } from "../duck";
import { q } from "../duck";

/** The building lanes the scans read: lanes that count a problem, plus the sums and categories below. */
export const LOT_SCAN_LANES = ["hpdviol", "hpdcomp", "litig", "bedbug.units", "rodent", "dobviol", "ecb", "dobcomp", "evict", "311"] as const;

/** One measure: its key (URL-safe), the lane it belongs to (one standout per lane), its words and weight. */
export interface LotMeasure { key: string; lane: string; label: string; relevance: number; /** Inside a sentence: "the {phrase} per home". */ phrase: string }

const HOUSING = 1, BUILDINGS = 0.85;
/** Whole-lane measures. Rodent inspections on their own count visits, so only failed ones are a measure. */
const TOTALS: LotMeasure[] = [
  { key: "hpdviol", lane: "hpdviol", label: "HPD violations", relevance: HOUSING, phrase: "HPD violations" },
  { key: "hpdcomp", lane: "hpdcomp", label: "Problems reported to HPD", relevance: HOUSING, phrase: "problems reported to HPD" },
  { key: "litig", lane: "litig", label: "Housing court cases brought by HPD or tenants", relevance: HOUSING, phrase: "housing court cases" },
  { key: "bedbug.units", lane: "bedbug", label: "Bedbugs: infested units reported", relevance: HOUSING, phrase: "units reported with bedbugs" },
  { key: "dobviol", lane: "dobviol", label: "DOB violations", relevance: BUILDINGS, phrase: "DOB violations" },
  { key: "ecb", lane: "ecb", label: "ECB violations", relevance: BUILDINGS, phrase: "ECB violations" },
  { key: "dobcomp", lane: "dobcomp", label: "DOB complaints", relevance: BUILDINGS, phrase: "DOB complaints" },
  { key: "evict", lane: "evict", label: "Evictions carried out by city marshals", relevance: HOUSING, phrase: "evictions" },
  { key: "311", lane: "311", label: "311 requests", relevance: BUILDINGS, phrase: "311 requests" },
];
const RODENT_ACTIVE = ["FAILED FOR RAT ACTIVITY", "FAILED FOR RAT ACTIVITY AND OTHER REASON"];

/** A category as a URL-safe key part: "HEAT/HOT WATER" -> "heat-hot-water". */
export const slug = (c: string) => c.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** SQL turning warehouse events (lane, bbl, m, c, n) into (key, bbl, m, n) rows for every measure. */
export const MEASURE_SQL = (src: string) => `
  SELECT lane AS key, bbl, m, sum(n)::BIGINT n FROM ${src} WHERE lane IN (${TOTALS.map((t) => q(t.key)).join(",")}) GROUP BY ALL
  UNION ALL SELECT 'hpdviol.c', bbl, m, sum(n)::BIGINT FROM ${src} WHERE lane = 'hpdviol' AND c = 'C' GROUP BY ALL
  UNION ALL SELECT 'rodent.active', bbl, m, sum(n)::BIGINT FROM ${src} WHERE lane = 'rodent' AND c IN (${RODENT_ACTIVE.map(q).join(",")}) GROUP BY ALL
  UNION ALL SELECT 'hpdcomp.' || c, bbl, m, sum(n)::BIGINT FROM ${src} WHERE lane = 'hpdcomp' AND c IS NOT NULL AND c <> '' GROUP BY ALL`;

/** A measure key from MEASURE_SQL as a LotMeasure; categories of HPD complaints keep their words. */
export function measureOf(key: string): LotMeasure {
  const t = TOTALS.find((x) => x.key === key);
  if (t) return t;
  if (key === "hpdviol.c") return { key, lane: "hpdviol", label: "HPD violations: class C, immediately hazardous", relevance: HOUSING, phrase: "class C (immediately hazardous) HPD violations" };
  if (key === "rodent.active") return { key, lane: "rodent", label: "Rodent inspections: rats seen", relevance: HOUSING, phrase: "failed rodent inspections" };
  const cat = key.slice("hpdcomp.".length);
  return { key: `hpdcomp.${slug(cat)}`, lane: "hpdcomp", label: `Problems reported to HPD: ${cat.toLowerCase()}`, relevance: HOUSING, phrase: `${cat.toLowerCase()} problems reported to HPD` };
}

/** Size bands by homes, lower bounds; a lot below the first is not compared. */
export const BANDS = [3, 6, 20, 50, 100] as const;
/** Eras by year built: [from, to], inclusive; null is open. Unknown years form their own era. */
export const ERAS: [number | null, number | null][] = [[null, 1939], [1940, 1979], [1980, null]];

export function bandOf(homes: number): [number, number | null] | null {
  let i = -1;
  for (let j = 0; j < BANDS.length; j++) if (homes >= BANDS[j]!) i = j;
  return i < 0 ? null : [BANDS[i]!, i + 1 < BANDS.length ? BANDS[i + 1]! - 1 : null];
}
export function eraOf(built: number | null | undefined): [number | null, number | null] {
  if (!built || built < 1800) return [null, null];
  return ERAS.find(([a, b]) => (a == null || built >= a) && (b == null || built <= b))!;
}
/** Fewer lots than this in a peer group and its era is dropped (borough and size only); still fewer, not compared. */
export const MIN_PEERS = 50;

/**
 * Each lot's peer group, widened where it is small: a group of 28 big new Staten Island buildings
 * ranks its members against too few others. Returns lots with `group` set and whether the era held.
 */
export function widenGroups(lots: readonly LotRow[]): (LotRow & { era: boolean })[] {
  const size = (ls: readonly LotRow[], key: (l: LotRow) => string) => { const m = new Map<string, number>(); for (const l of ls) m.set(key(l), (m.get(key(l)) ?? 0) + 1); return m; };
  const full = size(lots, (l) => l.group);
  const wide = (l: LotRow) => l.group.split("|").slice(0, 2).join("|") + "|*";
  const out = lots.map((l) => ((full.get(l.group) ?? 0) >= MIN_PEERS ? { ...l, era: true } : { ...l, group: wide(l), era: false }));
  const after = size(out, (l) => l.group);
  return out.filter((l) => (after.get(l.group) ?? 0) >= MIN_PEERS);
}

/** The peer group's key: borough digit, band floor, era start ("u" for unknown). */
export function groupOf(boro: string, homes: number, built: number | null | undefined): string | null {
  const b = bandOf(homes);
  if (!b) return null;
  const e = eraOf(built);
  return `${boro}|${b[0]}|${e[0] ?? (e[1] == null ? "u" : "-")}`;
}

export interface LotRow { bbl: string; boro: string; homes: number; built: number | null; group: string }
/** measure key -> year -> bbl -> count */
export type YearCounts = Map<string, Map<number, Map<string, number>>>;
export interface LotData {
  lots: LotRow[];
  counts: YearCounts;
  /** measure key -> its latest full year (from the lane's newest month). */
  latest: Map<string, number>;
  /** Newest month in the warehouse, as months since 2000-01. */
  lastMonth: number;
  /** measure key -> its words, from the raw category ("paint/plaster", not the key's "paint-plaster"). */
  measures: Map<string, LotMeasure>;
}

const FACTS = () => paths.warehouse("lots", "facts.parquet");
const EVENTS = () => paths.warehouse("lots", "events.parquet");
export const hasLotWarehouse = () => existsSync(FACTS()) && existsSync(EVENTS());

/** The lots and their yearly counts for each measure's latest full year and the year before. */
export async function loadLots(d: Duck): Promise<LotData> {
  const facts = await d.all<{ bbl: string; boro: string; u: number; y: number | null }>(`SELECT bbl, boro, u, y FROM read_parquet(${q(FACTS())})`);
  const lots: LotRow[] = facts.flatMap((f) => {
    const group = groupOf(f.boro, Number(f.u), f.y == null ? null : Number(f.y));
    return group ? [{ bbl: f.bbl, boro: f.boro, homes: Number(f.u), built: f.y == null ? null : Number(f.y), group }] : [];
  });
  await d.run(`CREATE OR REPLACE TEMP VIEW lot_ev AS ${MEASURE_SQL(`read_parquet(${q(EVENTS())})`)}`);
  const lastMonth = (await d.one<{ m: number | null }>(`SELECT max(m) m FROM lot_ev`))?.m ?? 0;
  // A lane's last full year: the year of its newest month when that is December, else the year before.
  const ends = await d.all<{ key: string; m: number }>(`SELECT key, max(m) m FROM lot_ev GROUP BY key`);
  const latest = new Map(ends.map((e) => { const { year, month } = monthOf(Number(e.m)); return [e.key, month === 12 ? year : year - 1] as const; }));
  const rows = await d.all<{ key: string; y: number; bbl: string; n: number }>(`SELECT key, 2000 + m // 12 AS y, bbl, sum(n)::BIGINT n FROM lot_ev GROUP BY ALL`);
  const counts: YearCounts = new Map();
  for (const r of rows) {
    const k = measureOf(r.key).key, y = Number(r.y), want = latest.get(r.key)!;
    if (y !== want && y !== want - 1) continue;
    const byY = counts.get(k) ?? counts.set(k, new Map()).get(k)!;
    const byL = byY.get(y) ?? byY.set(y, new Map()).get(y)!;
    byL.set(r.bbl, (byL.get(r.bbl) ?? 0) + Number(r.n));
  }
  const latestByKey = new Map([...latest].map(([k, y]) => [measureOf(k).key, y] as const));
  const measures = new Map([...latest.keys()].map((k) => [measureOf(k).key, measureOf(k)] as const));
  return { lots, counts, latest: latestByKey, lastMonth: Number(lastMonth), measures };
}

/** Pooled rate per home of a measure in each peer group, from one year's counts. */
export function groupRates(lots: readonly LotRow[], counts: ReadonlyMap<string, number> | undefined): Map<string, { n: number; homes: number; rate: number }> {
  const g = new Map<string, { n: number; homes: number; rate: number }>();
  for (const l of lots) {
    const x = g.get(l.group) ?? g.set(l.group, { n: 0, homes: 0, rate: 0 }).get(l.group)!;
    x.n += counts?.get(l.bbl) ?? 0;
    x.homes += l.homes;
  }
  for (const x of g.values()) x.rate = x.homes > 0 ? x.n / x.homes : 0;
  return g;
}
