// `bun pipeline quality` (C13, ADR 0019): after the cubes, check every published dataset for what
// would make a rank, a map or an answer wrong, and write it back as metadata.
//
// In:  the root manifest, each dataset manifest and its cubes, the observation warehouse.
// Out: - cube flag bits (C3): `unreliable` and `held` areas, per year, in rewritten cube files;
//      - the manifest's `quality` (C4): per measure caps, reliability, breaks, rank levels; issues;
//      - pub/quality.json: every dataset's issues in one file.
// A dataset is republished (as a correction, kept out of the changelog) only when what was found
// changed, so a nightly run with nothing new writes one small file.
import {
  CubeFlag, decodeCube, encodeCube, NO_VALUE, QUALITY_CV_MAX, QUALITY_VERSION,
  type Cube, type CubeEntry, type DatasetManifest, type DatasetQuality, type MeasureQuality, type QualityIssue, type QualityLevel, type QualityReport,
} from "@bludhaven/schema";
import { domainOfId, loadDatasetDetails, type DatasetInfo } from "@bludhaven/catalog";
import { paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB, rebuildRoot } from "../publish/publish";
import type { Store } from "../publish/store";
import { rawDir, type PartMeta } from "../sources/points/pull";
import { POINT_SOURCES } from "../sources/points/sources";
import { CENSUS_SENTINELS, datasetHeaping, datasetPlacement, detectCap, extremeMedians, gaps, isCoarse, isStale, pileups, reportingBreaks, spikes, unreliableAreas } from "./checks";

const LEVELS = ["tract", "nta", "zip"] as const;
type Level = (typeof LEVELS)[number];
/** Units whose areas add up (counts, homes, floor area); the rest are medians or means. */
const SUMS = new Set(["count", "units", "sqft"]);
/** Mirrors apps/web/src/lib/per.ts: the base a rate needs before it can be ranked. */
const MIN_DENOMINATOR = { residents: 500, homes: 200 } as const;
const HOLD_BITS = CubeFlag.unreliable | CubeFlag.held;
const MAX_AREAS = 20;

const J = <T>(b: Uint8Array | undefined): T => JSON.parse(new TextDecoder().decode(b!)) as T;
const firstPath = (r: Record<string, string>) => r.nominal ?? Object.values(r)[0]!;

/** Facts from the warehouse, one scan per check, keyed by dataset. */
interface WarehouseFacts {
  dupes: Map<string, number>;
  offVintage: Map<string, { n: number; ids: string[] }>;
  sentinels: Map<string, { measure: string; values: number[]; n: number }[]>;
  badYears: Map<string, { years: number[]; n: number }>;
  negatives: Map<string, string[]>;
  /** "<ds>|<measure>|<level>|<year>" -> the source's yearly total over the map's places, negatives left out, and how many places were below zero. */
  totals: Map<string, { pos: number; neg: number }>;
  /** Dataset -> records by day of the month in the last full year, summed over its pulls (ADR 0022). */
  days?: Map<string, { column: string; year: number; counts: number[] }[]>;
  placement?: Map<string, NonNullable<PartMeta["placement"]>[]>;
  shared: Map<string, { source: string; with: string[] }[]>;
}

async function warehouseFacts(d: Duck, ids: Record<Level, string[]>, nowYear: number): Promise<WarehouseFacts> {
  const glob = q(paths.warehouse("obs", "**", "*.parquet"));
  await d.run(`CREATE OR REPLACE VIEW o AS SELECT *, regexp_extract(filename, 'dataset=([^/]+)', 1) AS ds, coalesce(source, regexp_extract(filename, 'source=([^/]+)', 1)) AS src,
    coalesce(TRY_CAST(year AS INT), TRY_CAST(regexp_extract(filename, 'year=([0-9]+)', 1) AS INT)) AS yr
    FROM read_parquet(${glob}, hive_partitioning=false, union_by_name=true, filename=true)`);
  await d.run(`CREATE OR REPLACE TABLE ids AS ${LEVELS.map((l) => `SELECT ${q(l)} lv, unnest(${q(JSON.stringify(ids[l]))}::VARCHAR[]) id`).join(" UNION ALL ")}`);
  const by = <T>(rows: (T & { ds: string })[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) (m.get(r.ds) ?? m.set(r.ds, []).get(r.ds)!).push(r);
    return m;
  };
  const dupes = await d.all<{ ds: string; n: number }>(`SELECT ds, (count(*) - count(DISTINCT (src, measure, geo_type, geo_vintage, geo_id, coalesce(period, yr::VARCHAR), month)))::INT n FROM o GROUP BY ds HAVING n > 0`);
  const off = await d.all<{ ds: string; n: number; ids: string[] }>(`SELECT ds, count(*)::INT n, list(DISTINCT geo_id ORDER BY geo_id)[1:${MAX_AREAS}] ids FROM o
    WHERE geo_type IN ('tract','nta','zip') AND geo_vintage = 2020 AND NOT EXISTS (SELECT 1 FROM ids WHERE ids.lv = o.geo_type AND ids.id = o.geo_id) GROUP BY ds`);
  const sent = await d.all<{ ds: string; measure: string; values: number[]; n: number }>(`SELECT ds, measure, list(DISTINCT value ORDER BY value) "values", count(*)::INT n FROM o
    WHERE value IN (${CENSUS_SENTINELS.join(",")}) GROUP BY ALL ORDER BY ALL`);
  const years = await d.all<{ ds: string; years: number[]; n: number }>(`SELECT ds, list(DISTINCT yr ORDER BY yr) "years", count(*)::INT n FROM o WHERE yr < 1902 OR yr > ${nowYear + 1} GROUP BY ds`);
  const neg = await d.all<{ ds: string; measure: string }>(`SELECT DISTINCT ds, measure FROM o WHERE value < 0 AND geo_type IN ('tract','nta','zip') ORDER BY ALL`);
  // Only the newest build's observations: an older build's files (a year counted while it was still
  // "to date") can sit beside the current ones and would double that year.
  const tot = await d.all<{ ds: string; measure: string; lv: string; yr: number; pos: number; neg: number }>(`
    WITH cur AS (SELECT * FROM o QUALIFY coalesce(source_version, '') = max(coalesce(source_version, '')) OVER (PARTITION BY ds))
    SELECT cur.ds, cur.measure, cur.geo_type lv, cur.yr,
      sum(greatest(cur.value, 0))::DOUBLE pos, count(*) FILTER (WHERE cur.value < 0)::INT neg FROM cur
      JOIN ids ON ids.lv = cur.geo_type AND ids.id = cur.geo_id
      WHERE cur.geo_vintage = 2020 AND cur.month IS NULL AND cur.yr IS NOT NULL AND cur.value IS NOT NULL GROUP BY ALL`);
  const shared = await d.all<{ source: string; dss: string[] }>(`SELECT src AS source, list(DISTINCT ds ORDER BY ds) dss FROM o WHERE src NOT LIKE 'acs%' GROUP BY src HAVING count(DISTINCT ds) > 1 ORDER BY src`);
  const sharedBy = new Map<string, { source: string; with: string[] }[]>();
  for (const s of shared) for (const ds of s.dss) (sharedBy.get(ds) ?? sharedBy.set(ds, []).get(ds)!).push({ source: s.source, with: s.dss.filter((x) => x !== ds) });
  return {
    dupes: new Map(dupes.map((r) => [r.ds, r.n])),
    offVintage: new Map(off.map((r) => [r.ds, { n: r.n, ids: r.ids }])),
    sentinels: by(sent),
    badYears: new Map(years.map((r) => [r.ds, { years: r.years, n: r.n }])),
    negatives: new Map([...by(neg)].map(([k, v]) => [k, v.map((x) => x.measure)])),
    totals: new Map(tot.map((r) => [`${r.ds}|${r.measure}|${r.lv}|${r.yr}`, { pos: Number(r.pos), neg: r.neg }])),
    shared: sharedBy,
  };
}

/** One cube's verdict: new flags per year, and what it says about its measure at its level. */
interface CubeVerdict {
  flags: Map<number, Uint8Array>;
  changed: boolean;
  held: { year: number; i: number; why: "pileup" | "spike" | "extreme" }[];
  unreliable: number;
  unreliableShare: number;
  topcoded?: { at: number; share: number; years: number[] };
  cap?: { at: number; share: number };
  coarse: boolean;
  city: { year: number; v: number }[];
  years: number[];
  latest: number;
}

export function judgeCube(entry: Pick<CubeEntry, "unit" | "measure" | "periods" | "scale">, cube: ReturnType<typeof decodeCube>): CubeVerdict {
  const scale = entry.scale ?? 1;
  const sum = SUMS.has(entry.unit);
  // Pileups and bursts are about records landing in one place; homes and floor area come in lumps.
  const records = entry.unit === "count";
  // Homes come in lumps (one 500-unit project is one year's burst by design): no burst check.
  const lumpy = entry.measure.split(".")[0]!.endsWith("units");
  const years = cube.years.map((y) => y.year);
  const partial = (y: number) => !!entry.periods[y]?.includes("to date");
  const full = cube.years.filter((y) => !partial(y.year));
  const latestY = (full.length ? full : cube.years).at(-1)!;
  const vals = (y: (typeof cube.years)[number]) => Array.from(y.value, (v) => (v === NO_VALUE ? null : v * scale));
  const flags = new Map<number, Uint8Array>();
  const held: CubeVerdict["held"] = [];
  let unreliable = 0, withValue = 0;
  for (const y of cube.years) {
    const f = Uint8Array.from(y.flags, (x) => x & ~HOLD_BITS);
    const v = vals(y);
    const rows = v.flatMap((x, i) => (x == null ? [] : [{ i, v: x }]));
    const hold = (i: number, why: CubeVerdict["held"][number]["why"]) => { f[i]! |= CubeFlag.held; held.push({ year: y.year, i, why }); };
    if (records) for (const i of pileups(rows)) hold(i, "pileup");
    else if (!sum) for (const i of extremeMedians(rows)) hold(i, "extreme");
    const moe = Array.from(y.moe, (m) => (m === NO_VALUE ? null : m * scale));
    if (moe.some((m) => m != null)) {
      const u = unreliableAreas(v, moe, (i) => (y.flags[i]! & CubeFlag.topCoded) !== 0);
      for (const i of u) f[i]! |= CubeFlag.unreliable;
      if (y === latestY) { unreliable = u.size; withValue = rows.length; }
    }
    flags.set(y.year, f);
  }
  if (records && !lumpy && full.length >= 4) {
    const fy = full.map((y) => y.year);
    for (const s of spikes(fy, full.map((y) => vals(y).map((x) => x ?? 0)), cube.nAreas)) {
      const f = flags.get(s.year)!;
      if (!(f[s.i]! & CubeFlag.held)) { f[s.i]! |= CubeFlag.held; held.push({ ...s, why: "spike" }); }
    }
  }
  let changed = false;
  for (const y of cube.years) if (!changed && flags.get(y.year)!.some((x, i) => x !== y.flags[i])) changed = true;

  // Caps: the source's own top-code flags first, else a mass at the maximum.
  const tc = cube.years.filter((y) => y.flags.some((x) => x & CubeFlag.topCoded));
  let topcoded: CubeVerdict["topcoded"];
  if (tc.length) {
    const ly = tc.at(-1)!;
    const at = ly.value.find((v, i) => (ly.flags[i]! & CubeFlag.topCoded) !== 0 && v !== NO_VALUE)!;
    const n = ly.flags.filter((x) => x & CubeFlag.topCoded).length;
    const nv = ly.value.filter((v) => v !== NO_VALUE).length;
    topcoded = { at: at * scale, share: Math.round((n / Math.max(1, nv)) * 1000) / 1000, years: tc.map((y) => y.year) };
  }
  const lv = vals(latestY).filter((x): x is number => x != null);
  const cap = topcoded || sum ? undefined : detectCap(lv);
  const total = lv.reduce((s, x) => s + x, 0);
  const everNonzero = new Set<number>();
  for (const y of cube.years) y.value.forEach((v, i) => { if (v !== NO_VALUE && v > 0) everNonzero.add(i); });
  const city = sum ? full.map((y) => ({ year: y.year, v: vals(y).reduce<number>((s, x) => s + (x ?? 0), 0) })) : [];
  return {
    flags, changed, held, unreliable, unreliableShare: withValue ? unreliable / withValue : 0, topcoded, cap,
    coarse: sum && isCoarse(everNonzero.size, cube.nAreas, total + city.reduce((s, x) => s + x.v, 0)), city, years, latest: latestY.year,
  };
}

/**
 * A count or sum cube whose latest year doesn't add up to the source's: cells wrapped below zero (a
 * net loss read as 65,534) or were cut at the cell's limit. Places below zero have no value in the
 * cube, so the source's total leaves them out too. Dollar cubes (medians) don't add up and are skipped.
 */
export function cubeMismatch(entry: Pick<CubeEntry, "unit" | "scale"> & { measure?: string }, cube: Cube, source: { pos: number } | undefined, year = cube.years.at(-1)?.year) {
  if (!source || entry.unit === "usd" || /\b(median|mean|average|avg|rate|share|pct|eui)/i.test(entry.measure ?? "")) return null;
  const y = cube.years.find((x) => x.year === year);
  if (!y) return null;
  const scale = entry.scale ?? 1;
  let sum = 0, cells = 0;
  for (const v of y.value) if (v !== NO_VALUE) { sum += v * scale; if (v) cells++; }
  const tol = 1 + (scale > 1 ? (scale / 2) * cells : 0) + source.pos * 0.001;
  return Math.abs(sum - source.pos) > tol ? { cube: sum, source: source.pos } : null;
}

/** Re-encode every file a cube entry names with the new flags; returns the entry's new paths. */
async function rewriteEntry(store: Store, entry: CubeEntry, flags: Map<number, Uint8Array>): Promise<CubeEntry> {
  const redo = async (path: string) => {
    const c = decodeCube(await store.get(PUB + path) as Uint8Array);
    for (const y of c.years) { const f = flags.get(y.year); if (f) y.flags = f; }
    const m = /^(.*)\/([^/]+)\.[0-9a-f]{8}\.bin$/.exec(path);
    if (!m) throw new Error(`unexpected cube path ${path}`);
    return putHashed(store, m[1]!, m[2]!, "bin", encodeCube(c));
  };
  const series: Record<string, string> = {};
  for (const [b, p] of Object.entries(entry.series)) series[b] = await redo(p);
  const slices: Record<string, Record<string, string>> = {};
  for (const [y, byBasis] of Object.entries(entry.slices)) {
    slices[y] = {};
    for (const [b, p] of Object.entries(byBasis)) slices[y]![b] = await redo(p);
  }
  return { ...entry, series, slices };
}

const plural = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;
const ID_LEVEL: Record<Level, string> = { tract: "tract", nta: "neighborhood", zip: "ZIP" };

/** Check one dataset. Returns the quality and the cube entries to publish (unchanged ones as they were). */
export async function checkDataset(store: Store, m: DatasetManifest, ids: Record<Level, string[]>, facts: WarehouseFacts, nowYear: number, details: Record<string, DatasetInfo> = {}) {
  const measures: Record<string, MeasureQuality> = {};
  const issues: QualityIssue[] = [];
  const cubes: Record<string, CubeEntry> = {};
  let cubesChanged = false;
  const coarseAt = new Map<string, Set<Level>>();
  const cityByMeasure = new Map<string, { year: number; v: number }[]>();
  let latest = 0;
  const yearsSeen = new Set<number>();
  const mq = (k: string) => (measures[k] ??= {});

  for (const [name, entry] of Object.entries(m.cubes)) {
    cubes[name] = entry;
    const level = entry.level as Level;
    if (!LEVELS.includes(level)) continue;
    const cube = decodeCube(await store.get(PUB + firstPath(entry.series)) as Uint8Array);
    const v = judgeCube(entry, cube);
    latest = Math.max(latest, ...v.years);
    for (const y of v.years) yearsSeen.add(y);
    const meas = entry.measure;
    const head = !meas.includes(".");
    if (v.changed) { cubes[name] = await rewriteEntry(store, entry, v.flags); cubesChanged = true; }
    const heldLatest = v.held.filter((h) => h.year === v.latest);
    const nHeld = heldLatest.length + (v.unreliable || 0);
    if (nHeld) (mq(meas).held ??= {})[level] = nHeld;
    if (v.topcoded) {
      mq(meas).topcoded ??= { at: v.topcoded.at, share: v.topcoded.share, years: v.topcoded.years };
      if (head) issues.push({ check: "cap", severity: "warn", measure: meas, level, year: v.latest,
        summary: `${Math.round(v.topcoded.share * 1000) / 10}% of ${ID_LEVEL[level]}s sit at the source's cap of ${v.topcoded.at.toLocaleString("en-US")}+; they tie at the top of any rank.` });
    } else if (v.cap) {
      mq(meas).topcoded ??= { at: v.cap.at, share: v.cap.share, years: [v.latest] };
      issues.push({ check: "cap", severity: "warn", measure: meas, level, year: v.latest,
        summary: `${Math.round(v.cap.share * 1000) / 10}% of ${ID_LEVEL[level]}s share the exact maximum, ${v.cap.at.toLocaleString("en-US")}: the source looks capped.` });
    }
    if (v.unreliable) {
      mq(meas).reliability = { cv_max: QUALITY_CV_MAX, share_unreliable: Math.round(v.unreliableShare * 1000) / 1000 };
      issues.push({ check: "unreliable", severity: "hold", measure: meas, level, year: v.latest,
        summary: `${plural(v.unreliable, ID_LEVEL[level])} have a margin of error over 30% of the estimate and are left out of ranks.` });
    }
    for (const why of ["pileup", "spike", "extreme"] as const) {
      const hs = v.held.filter((h) => h.why === why);
      if (!hs.length || (!head && why !== "extreme")) continue;
      const areas = [...new Set(hs.map((h) => ids[level][h.i]!))];
      const ys = [...new Set(hs.map((h) => h.year))].sort((a, b) => a - b);
      const what = why === "pileup" ? "holds an implausible share of the city's records" : why === "spike" ? "has a one-year burst far above its other years" : "is over 50 times the typical area";
      issues.push({ check: why === "extreme" ? "scale" : why, severity: "hold", measure: meas, level, year: ys.at(-1),
        areas: areas.slice(0, MAX_AREAS),
        summary: `${areas.length === 1 ? `One ${ID_LEVEL[level]} ${what}` : `${plural(areas.length, ID_LEVEL[level])}: each ${what}`} (${ys.length === 1 ? ys[0] : `${ys[0]}–${ys.at(-1)}`}); kept on the map, left out of ranks.` });
    }
    const off = cubeMismatch(entry, cube, facts.totals.get(`${m.dataset}|${meas}|${level}|${v.latest}`), v.latest);
    if (off) issues.push({ check: "scale", severity: "warn", measure: meas, level, year: v.latest,
      summary: `The published ${ID_LEVEL[level]} cells add up to ${Math.round(off.cube).toLocaleString("en-US")}, but the source's ${ID_LEVEL[level]} values add up to ${Math.round(off.source).toLocaleString("en-US")}: the cube misreports this measure (cells wrapped or cut), so don't use it until it is rebuilt.` });
    if (v.coarse) (coarseAt.get(meas) ?? coarseAt.set(meas, new Set()).get(meas)!).add(level);
    if (head && v.city.length && (level === "zip" || !cityByMeasure.has(meas))) cityByMeasure.set(meas, v.city);
  }

  // Coarse geography: rank only at the levels that aren't.
  for (const [meas, lv] of coarseAt) {
    const fine = LEVELS.filter((l) => !lv.has(l));
    mq(meas).rank_levels = [...fine, "borough", "city"] as QualityLevel[];
    if (!meas.includes(".")) issues.push({ check: "coarse_geo", severity: "hold", measure: meas,
      summary: `Records sit on ten places or fewer at the ${[...lv].map((l) => ID_LEVEL[l]).join(", ")} level (county or office addresses), so it is not ranked there.` });
  }
  // Reporting breaks in the citywide series.
  for (const [meas, city] of cityByMeasure) {
    const br = reportingBreaks(city);
    if (!br.length) continue;
    mq(meas).breaks = br;
    issues.push({ check: "break", severity: "warn", measure: meas, year: br.at(-1)!.year,
      summary: `The citywide count jumps or collapses in ${br.map((b) => `${b.year} (${b.ratio >= 1 ? `${b.ratio}×` : `${Math.round(b.ratio * 100)}%`})`).join(", ")}: a reporting change, so a trend across ${br.length === 1 ? "it" : "them"} compares different things.` });
  }
  // Rates of counts need a base (ADR 0015); record it so every reader uses the same one.
  const per = ["housing", "buildings"].includes(domainOfId(m.dataset)) ? "homes" : "residents";
  for (const e of Object.values(m.cubes)) if (e.unit === "count") mq(e.measure).min_denominator = { per, n: MIN_DENOMINATOR[per] };
  // Where the same measure lives uncapped is set by the dataset's builder; keep it.
  for (const [meas, x] of Object.entries(measures)) {
    const uncapped = m.quality?.measures[meas]?.topcoded?.uncapped;
    if (x.topcoded && uncapped) x.topcoded = { ...x.topcoded, uncapped };
  }
  const ys = [...yearsSeen].sort((a, b) => a - b);
  const gap = gaps(ys);
  if (gap.length && gap.length <= 10) issues.push({ check: "gap", severity: "info",
    summary: `No data for ${gap.join(", ")} inside ${ys[0]}–${ys.at(-1)}.` });
  const cadence = details[m.dataset]?.cadence;
  const stale = latest > 0 && isStale(latest, cadence, nowYear);
  if (stale) issues.push({ check: "stale", severity: "warn", summary: `The newest data is from ${latest}, though the source says it updates ${cadence!.toLowerCase()}: it may have stopped.` });

  const ds = m.dataset;
  const dup = facts.dupes.get(ds);
  if (dup) issues.push({ check: "duplicate", severity: "warn", summary: `${plural(dup, "observation")} repeat a key (source, measure, place, period).` });
  for (const s of facts.shared.get(ds) ?? []) issues.push({ check: "duplicate", severity: "info", summary: `Drawn from the same source table (${s.source}) as ${s.with.join(", ")}: don't add them together.` });
  const off = facts.offVintage.get(ds);
  if (off) issues.push({ check: "vintage", severity: off.n >= 50 ? "warn" : "info", areas: off.ids, summary: `${plural(off.n, "value")} name places the 2020 boundaries don't have (older tract or ZIP codes); they are not on the map.` });
  for (const s of facts.sentinels.get(ds) ?? []) {
    mq(s.measure).sentinels = [...(mq(s.measure).sentinels ?? []), ...s.values];
    issues.push({ check: "sentinel", severity: "warn", measure: s.measure, summary: `${plural(s.n, "value")} equal ${s.values.join(", ")}, which sources use for "missing".` });
  }
  const by = facts.badYears.get(ds);
  if (by) issues.push({ check: "sentinel", severity: "warn", summary: `${plural(by.n, "value")} are dated ${by.years.join(", ")}: placeholder or mistyped dates.` });
  for (const meas of facts.negatives.get(ds) ?? [])
    issues.push({ check: "scale", severity: "hold", measure: meas, summary: `The source has negative values (losses), which a cube cell can't hold: those places have no value and are held out of ranks. Where the dataset publishes gains and losses as their own measures, use those.` });

  const dd = facts.days?.get(ds);
  const dates = dd?.length ? datasetHeaping(dd) : undefined;
  if (dates) issues.push({ check: "heaping", severity: "warn", year: dates.year,
    summary: `Records pile on day${dates.heaped_days.length > 1 ? "s" : ""} ${dates.heaped_days.join(", ")} of the month (${Math.round(dates.excess_share * 1000) / 10}% of ${dates.year}'s records beyond the calendar's share): the source stamps those days on records with no real date, or on a whole period. Monthly and yearly counts are fine; don't read anything by day there.` });
  const pp = facts.placement?.get(ds);
  const placement = pp?.length ? datasetPlacement(pp, nowYear) : undefined;
  for (const sh of placement?.shifts ?? [])
    issues.push({ check: "placement", severity: "warn", year: sh.year,
      summary: `${pct(sh.to)} of ${sh.year}'s records have no location, against ${pct(sh.from)} in ${sh.year - 1}: counts by place ${sh.to < sh.from ? "rise" : "fall"} that year with the source's geocoding, not the events. Compare citywide totals across ${sh.year - 1} and ${sh.year}, or say so.` });
  const quality: DatasetQuality = { version: QUALITY_VERSION, checked_at: new Date().toISOString(), ...(latest ? { latest: String(latest) } : {}), ...(stale ? { stale } : {}), measures, issues, ...(dates ? { dates } : {}), ...(placement?.shifts.length ? { placement } : {}) };
  return { quality, cubes, cubesChanged };
}

/** Each dated points dataset's day-of-month counts from its pulls' meta, one entry a part. */
async function dayFacts() {
  const out = new Map<string, { column: string; year: number; counts: number[] }[]>();
  for (const s of POINT_SOURCES) for (const p of s.parts) {
    const f = Bun.file(`${rawDir(p)}/meta.json`);
    if (!(await f.exists())) continue;
    const days = ((await f.json()) as PartMeta).days;
    if (days) (out.get(s.dataset) ?? out.set(s.dataset, []).get(s.dataset)!).push(days);
  }
  return out;
}

/** Each dated points dataset's records-without-a-location counts from its pulls' meta, one entry a part. */
async function placementFacts() {
  const out = new Map<string, NonNullable<PartMeta["placement"]>[]>();
  for (const s of POINT_SOURCES) for (const p of s.parts) {
    const f = Bun.file(`${rawDir(p)}/meta.json`);
    if (!(await f.exists())) continue;
    const placement = ((await f.json()) as PartMeta).placement;
    if (placement) (out.get(s.dataset) ?? out.set(s.dataset, []).get(s.dataset)!).push(placement);
  }
  return out;
}

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

/** JSON with sorted keys: a decoded manifest comes back in schema order, not insertion order. */
const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`
  : JSON.stringify(v);
export const sameQuality = (a: DatasetQuality | undefined, b: DatasetQuality) => !!a && canon({ ...a, checked_at: "" }) === canon({ ...b, checked_at: "" });

/** Datasets checked at once; each check reads its cubes from the bucket. */
const QUALITY_CONCURRENCY = 8;

export async function runQuality(args: string[] = []) {
  const only = args.filter((a) => !a.startsWith("--"));
  const dry = args.includes("--dry");
  const store = openStore();
  const nowYear = new Date().getUTCFullYear();
  const root = J<{ datasets: Record<string, { manifest: string; paused?: boolean }> }>(await store.get(PUB + "manifest.json"));
  const geo = J<DatasetManifest>(await store.get(PUB + root.datasets.geo!.manifest));
  const ids = {} as Record<Level, string[]>;
  for (const l of LEVELS) ids[l] = J<string[]>(await store.get(PUB + geo.ids![`${l}-2020`]!));
  const details = await loadDatasetDetails();
  const d = await Duck.open();
  const facts = await warehouseFacts(d, ids, nowYear);
  d.close();
  facts.days = await dayFacts();
  facts.placement = await placementFacts();

  const report: QualityReport = { version: QUALITY_VERSION, generated_at: new Date().toISOString(), datasets: {}, totals: {} };
  let published = 0;
  // Checked eight at a time: one by one, reading every cube from the bucket took over 22 minutes for
  // 466 datasets and ran the refresh's points job out of time (Nov 30). Results are then reported
  // and republished one at a time, in the root's order, as before.
  const todo = Object.entries(root.datasets).filter(([ds, e]) => !(ds === "geo" || e.paused || (only.length && !only.includes(ds))));
  const checked = new Map<string, { m: DatasetManifest } & Awaited<ReturnType<typeof checkDataset>>>();
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(QUALITY_CONCURRENCY, todo.length) }, async () => {
    while (next < todo.length) {
      const [ds, e] = todo[next++]!;
      const m = J<DatasetManifest>(await store.get(PUB + e.manifest));
      if (Object.keys(m.cubes).length) checked.set(ds, { m, ...(await checkDataset(store, m, ids, facts, nowYear, details)) });
      if (++done % 50 === 0) log(`quality: ${done} of ${todo.length} datasets checked`);
    }
  }));
  for (const [ds] of todo) {
    const c = checked.get(ds);
    if (!c) continue;
    const { m, quality, cubes, cubesChanged } = c;
    const held = Object.values(quality.measures).reduce((s, x) => s + Object.values(x.held ?? {}).reduce((a, b) => a + (b ?? 0), 0), 0);
    report.datasets[ds] = { issues: quality.issues, held, ...(quality.stale ? { stale: true } : {}) };
    for (const i of quality.issues) report.totals[i.check] = (report.totals[i.check] ?? 0) + 1;
    if (dry || (!cubesChanged && sameQuality(m.quality, quality))) continue;
    const { schema_version: _s, version: _v, ...rest } = m;
    const counts = Object.entries(quality.issues.reduce<Record<string, number>>((a, i) => ((a[i.check] = (a[i.check] ?? 0) + 1), a), {}));
    await publishDataset(store, { ...rest, cubes, quality, changes: { kind: "correction", summary: `Quality: ${counts.map(([k, n]) => `${n} ${k}`).join(", ") || "no issues"}` } }, { rebuild: false });
    published++;
  }
  if (!dry) {
    await store.put(PUB + "quality.json", JSON.stringify(report, null, 1), "application/json");
    if (published) await rebuildRoot(store);
  }
  const top = Object.entries(report.totals).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ");
  log(`quality: ${Object.keys(report.datasets).length} datasets checked, ${published} republished; ${top}`);
  return report;
}
