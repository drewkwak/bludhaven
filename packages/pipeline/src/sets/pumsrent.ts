// Rent without the cap: median gross rent computed from the ACS Public Use Microdata Sample, by PUMA
// (NYC's PUMAs follow its 59 community districts, two of them paired), borough and city, for every
// 1-year release since 2012 (2020 had no standard release).
//
// Why: the published ACS tables (B25064, B25063) stop at "$3,500 or more", so every expensive tract
// ties at the cap. PUMS keeps each household's own rent; New York's top code is far higher ($6,600
// contract rent in 2024, replaced by the state mean above it), and medians never reach it. Measures:
// all renters, recent movers (in the unit under two years, the nearest public measure of what a new
// lease costs) and each bedroom count. Margins are 90%, from the 80 replicate weights.
//
// Dollars are each survey year's own (GRNTP × ADJHSG); the app adjusts for inflation once, as for
// every other rent series (ADR 0008).
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";
import { NYC_COUNTIES } from "./acs";

export const FIRST_YEAR = 2012;
/** 1-year PUMS years: 2020's release was experimental and is left out. */
export const pumsYears = (last: number) => Array.from({ length: last - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i).filter((y) => y !== 2020);
/** Which PUMA boundaries a year's file uses. */
export const pumaVintage = (year: number) => (year >= 2022 ? 2020 : 2010);
export const BOROUGHS: Record<string, string> = { "36005": "Bronx", "36047": "Brooklyn", "36061": "Manhattan", "36081": "Queens", "36085": "Staten Island" };

/** Measures, in the order of each year's values. */
export const PUMS_MEASURES = ["all", "recent", "br0", "br1", "br2", "br3"] as const;
export type PumsMeasure = (typeof PUMS_MEASURES)[number];
/** Fewer sampled households than this and the measure is left empty. */
export const MIN_SAMPLE = 30;
const REPS = 80;

export interface Household { puma: string; mv: number | null; br: number | null; rent: number; w: number; reps: number[] }

/** Which measures a renting household counts toward. */
export function measuresOf(h: Pick<Household, "mv" | "br">): PumsMeasure[] {
  const out: PumsMeasure[] = ["all"];
  if (h.mv === 1 || h.mv === 2) out.push("recent");
  if (h.br != null) out.push(h.br >= 3 ? "br3" : (`br${h.br}` as PumsMeasure));
  return out;
}

/** The weighted median: the lowest value at which the running weight reaches half the total. `order` sorts values ascending. */
export function weightedMedian(values: number[], weights: number[], order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!)) {
  let total = 0;
  for (const i of order) if (weights[i]! > 0) total += weights[i]!;
  if (!total) return null;
  let run = 0;
  let lastV: number | null = null;
  for (const i of order) {
    if (!(weights[i]! > 0)) continue;
    run += weights[i]!;
    lastV = values[i]!;
    if (run >= total / 2) return lastV;
  }
  return lastV;
}

/** [median, 90% margin, sampled households] for a group, by the successive difference replicate method. */
export function medianWithMoe(hs: Household[]): [number | null, number | null, number] {
  if (hs.length < MIN_SAMPLE) return [null, null, hs.length];
  const v = hs.map((h) => h.rent);
  const order = v.map((_, i) => i).sort((a, b) => v[a]! - v[b]!);
  const m = weightedMedian(v, hs.map((h) => h.w), order);
  if (m == null) return [null, null, hs.length];
  let ss = 0;
  for (let r = 0; r < REPS; r++) {
    const mr = weightedMedian(v, hs.map((h) => h.reps[r] ?? 0), order) ?? m;
    ss += (mr - m) ** 2;
  }
  return [Math.round(m), Math.round(1.645 * Math.sqrt((4 / REPS) * ss)), hs.length];
}

/** Per place, the measures in PUMS_MEASURES order. */
export function summarize(hs: Household[], placeOf: (h: Household) => string | null) {
  const groups = new Map<string, Map<PumsMeasure, Household[]>>();
  for (const h of hs) {
    const p = placeOf(h);
    if (!p) continue;
    const g = groups.get(p) ?? new Map<PumsMeasure, Household[]>();
    for (const k of measuresOf(h)) {
      const list = g.get(k);
      if (list) list.push(h);
      else g.set(k, [h]);
    }
    groups.set(p, g);
  }
  return new Map([...groups].map(([p, g]) => [p, PUMS_MEASURES.map((k) => medianWithMoe(g.get(k) ?? []))]));
}

async function download(url: string, file: string) {
  if (await Bun.file(file).exists()) return;
  const res = await fetch(url, { signal: AbortSignal.timeout(900_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const body = new Uint8Array(await res.arrayBuffer());
  await Bun.write(file, body);
  await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
}

/** NYC tract -> PUMA (and PUMA -> county) for one PUMA vintage, from the Census relationship file. */
async function tractPumas(vintage: 2010 | 2020) {
  const dir = paths.raw("census", "rel");
  await mkdir(dir, { recursive: true });
  const name = vintage === 2020 ? "rel2020/2020_Census_Tract_to_2020_PUMA.txt" : "rel/2010_Census_Tract_to_2010_PUMA.txt";
  const file = `${dir}/${name.split("/")[1]}`;
  await download(`${config.census.relationships}/${name}`, file);
  const tract: Record<string, string> = {};
  const county: Record<string, string> = {};
  for (const line of (await Bun.file(file).text()).split(/\r?\n/).slice(1)) {
    const [st, co, tr, pu] = line.split(",").map((s) => s.trim());
    if (!st || !co || !tr || !pu) continue;
    const c = st + co;
    if (!NYC_COUNTIES.includes(c)) continue;
    tract[c + tr] = pu;
    county[pu] = c;
  }
  return { tract, county };
}

/** One year's renting NYC households from the New York housing file. */
async function households(year: number, pumas: Set<string>): Promise<Household[]> {
  const dir = paths.raw("census", "pums", String(year));
  await mkdir(dir, { recursive: true });
  const zip = `${dir}/csv_hny.zip`;
  await download(`${config.census.pums}/${year}/1-Year/csv_hny.zip`, zip);
  // The CSV inside is psam_h36.csv from 2017, ss<yy>hny.csv before.
  const findCsv = async () => [...new Bun.Glob("*.csv").scanSync(dir)][0];
  let name = await findCsv();
  if (!name) {
    const p = Bun.spawn(["unzip", "-o", "-j", zip, "*.csv", "-d", dir], { stdout: "ignore", stderr: "pipe" });
    if ((await p.exited) !== 0) throw new Error(`pums ${year}: unzip failed: ${await new Response(p.stderr).text()}`);
    name = await findCsv();
  }
  if (!name) throw new Error(`pums ${year}: no CSV in the zip`);
  const csv = `${dir}/${name}`;
  const d = await Duck.open();
  const cols = (await d.all<{ column_name: string }>(`DESCRIBE SELECT * FROM read_csv(${q(csv)}, header = true, all_varchar = true, sample_size = 1000)`)).map((c) => c.column_name);
  // Older files name the PUMA column PUMA10 or PUMA; the moved-in and bedroom columns are stable.
  const puma = ["PUMA20", "PUMA10", "PUMA"].find((c) => cols.includes(c));
  if (!puma) throw new Error(`pums ${year}: no PUMA column`);
  const reps = Array.from({ length: REPS }, (_, i) => `TRY_CAST(WGTP${i + 1} AS INT)`).join(", ");
  const rows = await d.all<{ puma: string; mv: number | null; br: number | null; rent: number; w: number; reps: number[] }>(`
    SELECT lpad(${puma}, 5, '0') puma, TRY_CAST(MV AS INT) mv, TRY_CAST(${cols.includes("BDSP") ? "BDSP" : "BDS"} AS INT) br,
      TRY_CAST(GRNTP AS DOUBLE) * TRY_CAST(ADJHSG AS DOUBLE) / 1e6 rent, TRY_CAST(WGTP AS INT) w, [${reps}] reps
    FROM read_csv(${q(csv)}, header = true, all_varchar = true)
    WHERE TEN = '3' AND TRY_CAST(GRNTP AS DOUBLE) > 0 AND TRY_CAST(WGTP AS INT) > 0`);
  d.close();
  return rows.filter((r) => pumas.has(r.puma)).map((r) => ({ ...r, reps: r.reps.map((x) => x ?? 0) }));
}

export async function buildPumsRent() {
  const last = new Date().getFullYear() - 1;
  const rel = { 2010: await tractPumas(2010), 2020: await tractPumas(2020) };
  type Series = Record<string, Record<string, (number | null)[][]>>;
  const out: { puma: Series; borough: Series; city: Series } = { puma: {}, borough: {}, city: {} };
  const years: number[] = [];
  for (const y of pumsYears(last)) {
    const v = pumaVintage(y);
    const county = rel[v].county;
    let hs: Household[];
    try {
      hs = await households(y, new Set(Object.keys(county)));
    } catch (e) {
      // The newest year may not be out yet (1-year PUMS comes each October).
      if (y >= last - 1) { log(`pumsrent: ${y} skipped (${(e as Error).message})`); continue; }
      throw e;
    }
    years.push(y);
    const put = (lvl: keyof typeof out, m: Map<string, [number | null, number | null, number][]>, key = (p: string) => p) => {
      for (const [p, vals] of m) ((out[lvl][key(p)] ??= {})[y] = vals);
    };
    put("puma", summarize(hs, (h) => h.puma), (p) => `${v}:${p}`);
    put("borough", summarize(hs, (h) => county[h.puma] ?? null));
    put("city", summarize(hs, () => "nyc"));
    log(`pumsrent: ${y}, ${hs.length.toLocaleString("en-US")} renting households`);
  }
  if (!years.length) throw new Error("pumsrent: no PUMS year could be read");

  // Each 2020 tract and NTA -> its 2020 PUMA, so any tract or neighborhood can show its district's rent.
  const d = await Duck.open();
  await d.spatial();
  const ntaPuma = await d.all<{ nta: string; puma: string }>(`
    WITH t AS (SELECT geo_id, ST_PointOnSurface(geom) pt FROM ST_Read(${q(paths.work("tiles", "tract-2020.geojsons"))})),
    n AS (SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))})),
    tp AS (SELECT * FROM (VALUES ${Object.entries(rel[2020].tract).map(([t, p]) => `('${t}', '${p}')`).join(",")}) x(t, p))
    SELECT n.geo_id nta, mode(tp.p) puma FROM t JOIN n ON ST_Contains(n.geom, t.pt) JOIN tp ON tp.t = t.geo_id GROUP BY 1`);
  d.close();

  const set = {
    v: 1,
    as_of: { pums: Math.max(...years) },
    measures: PUMS_MEASURES,
    /** What each measure counts. All are median monthly gross rent (rent plus utilities) of renting households, in each year's dollars. */
    labels: { all: "All renters", recent: "Moved in within 2 years", br0: "Studios", br1: "1 bedroom", br2: "2 bedrooms", br3: "3 or more bedrooms" } satisfies Record<PumsMeasure, string>,
    years,
    min_sample: MIN_SAMPLE,
    /** "<PUMA vintage>:<PUMA>" -> year -> [[median, 90% margin, sampled households] per measure]. 2010 PUMAs through 2021, 2020 PUMAs from 2022. */
    puma: out.puma,
    /** County FIPS -> year -> as above. */
    borough: out.borough,
    city: out.city,
    borough_names: BOROUGHS,
    /** PUMA vintage -> PUMA -> county FIPS. */
    puma_county: { 2010: rel[2010].county, 2020: rel[2020].county },
    /** 2020 tract GEOID -> 2020 PUMA (Census relationship file). */
    tract_puma: rel[2020].tract,
    /** 2020 NTA -> the 2020 PUMA most of its tracts fall in. */
    nta_puma: Object.fromEntries(ntaPuma.map((r) => [r.nta, r.puma])),
  };
  const store = openStore();
  const relPath = await putHashed(store, "sets", "pumsrent", "json", JSON.stringify(set));
  const lastYear = Math.max(...years);
  const city = out.city.nyc?.[lastYear]?.[0]?.[0] ?? null;
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as { datasets: Record<string, unknown> };
  const v = await publishDataset(store, {
    dataset: "pumsrent",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { pums: String(lastYear) },
    watermark: null,
    inputs: { pums: paths.raw("census", "pums").replace(paths.raw(), "raw"), relationships: paths.raw("census", "rel").replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: relPath },
    headline: { years: years.length, last_year: lastYear, pumas: Object.keys(out.puma).filter((k) => k.startsWith(`${pumaVintage(lastYear)}:`)).length, city_median: city },
    changes: { kind: "publish", summary: root.datasets.pumsrent ? `Uncapped rent refreshed through ${lastYear}` : `Median rent without the $3,500 cap, by community district, ${years[0]}–${lastYear}` },
  });
  log(`pumsrent: ${years.length} years through ${lastYear}; city median ${city}; ${v}`);
}
