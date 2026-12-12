// Rent without the cap: median gross rent computed from ACS 1-year PUMS by PUMA, borough, and city
// since 2012 (excluding 2020), with 90% margins from 80 replicate weights.
import { config, paths } from "../config";
import { q, withDuck, withSpatial } from "../duck";
import { cachedFetch, sh } from "../io/fetch";
import { COUNTY_NAME, NYC_COUNTIES } from "../io/fields";
import { log } from "../log";
import { openStore, publishSet, putHashed, readPubJson } from "../publish/publish";

export const FIRST_YEAR = 2012;
export const pumsYears = (last: number) => Array.from({ length: last - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i).filter((y) => y !== 2020);
export const pumaVintage = (year: number) => (year >= 2022 ? 2020 : 2010);
export const BOROUGHS = COUNTY_NAME;
export const PUMS_MEASURES = ["all", "recent", "br0", "br1", "br2", "br3"] as const;
export type PumsMeasure = (typeof PUMS_MEASURES)[number];
export const MIN_SAMPLE = 30;
const REPS = 80;

export interface Household { puma: string; mv: number | null; br: number | null; rent: number; w: number; reps: number[] }

export function measuresOf(h: Pick<Household, "mv" | "br">): PumsMeasure[] {
  const out: PumsMeasure[] = ["all"];
  if (h.mv === 1 || h.mv === 2) out.push("recent");
  if (h.br != null) out.push(h.br >= 3 ? "br3" : (`br${h.br}` as PumsMeasure));
  return out;
}

export function weightedMedian(values: number[], weights: number[], order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!)) {
  let total = 0;
  for (const i of order) if (weights[i]! > 0) total += weights[i]!;
  if (!total) return null;
  let run = 0, lastV: number | null = null;
  for (const i of order) {
    if (!(weights[i]! > 0)) continue;
    run += weights[i]!;
    lastV = values[i]!;
    if (run >= total / 2) return lastV;
  }
  return lastV;
}

export function medianWithMoe(hs: Household[]): [number | null, number | null, number] {
  if (hs.length < MIN_SAMPLE) return [null, null, hs.length];
  const v = hs.map((h) => h.rent);
  const order = v.map((_, i) => i).sort((a, b) => v[a]! - v[b]!);
  const m = weightedMedian(v, hs.map((h) => h.w), order);
  if (m == null) return [null, null, hs.length];
  let ss = 0;
  for (let r = 0; r < REPS; r++) ss += ((weightedMedian(v, hs.map((h) => h.reps[r] ?? 0), order) ?? m) - m) ** 2;
  return [Math.round(m), Math.round(1.645 * Math.sqrt((4 / REPS) * ss)), hs.length];
}

export function summarize(hs: Household[], placeOf: (h: Household) => string | null) {
  const groups = new Map<string, Map<PumsMeasure, Household[]>>();
  for (const h of hs) {
    const p = placeOf(h);
    if (!p) continue;
    const g = groups.get(p) ?? groups.set(p, new Map()).get(p)!;
    for (const k of measuresOf(h)) (g.get(k) ?? g.set(k, []).get(k)!).push(h);
  }
  return new Map([...groups].map(([p, g]) => [p, PUMS_MEASURES.map((k) => medianWithMoe(g.get(k) ?? []))]));
}

async function tractPumas(vintage: 2010 | 2020) {
  const name = vintage === 2020 ? "rel2020/2020_Census_Tract_to_2020_PUMA.txt" : "rel/2010_Census_Tract_to_2010_PUMA.txt";
  const file = await cachedFetch(paths.raw("census", "rel"), name.split("/")[1]!, `${config.census.relationships}/${name}`, { timeoutMs: 900_000 });
  const tract: Record<string, string> = {}, county: Record<string, string> = {};
  for (const line of (await Bun.file(file).text()).split(/\r?\n/).slice(1)) {
    const [st, co, tr, pu] = line.split(",").map((s) => s.trim());
    if (!st || !co || !tr || !pu) continue;
    const c = st + co;
    if (!(NYC_COUNTIES as readonly string[]).includes(c)) continue;
    tract[c + tr] = pu;
    county[pu] = c;
  }
  return { tract, county };
}

async function households(year: number, pumas: Set<string>): Promise<Household[]> {
  const dir = paths.raw("census", "pums", String(year));
  const zip = await cachedFetch(dir, "csv_hny.zip", `${config.census.pums}/${year}/1-Year/csv_hny.zip`, { timeoutMs: 900_000 });
  const findCsv = () => [...new Bun.Glob("*.csv").scanSync(dir)][0];
  let name = findCsv();
  if (!name) {
    await sh(["unzip", "-o", "-j", zip, "*.csv", "-d", dir], { quiet: true });
    name = findCsv();
  }
  if (!name) throw new Error(`pums ${year}: no CSV in the zip`);
  const csv = `${dir}/${name}`;
  return withDuck(async (d) => {
    const cols = (await d.all<{ column_name: string }>(`DESCRIBE SELECT * FROM read_csv(${q(csv)}, header = true, all_varchar = true, sample_size = 1000)`)).map((c) => c.column_name);
    const puma = ["PUMA20", "PUMA10", "PUMA"].find((c) => cols.includes(c));
    if (!puma) throw new Error(`pums ${year}: no PUMA column`);
    const reps = Array.from({ length: REPS }, (_, i) => `TRY_CAST(WGTP${i + 1} AS INT)`).join(", ");
    const rows = await d.all<Household>(`
      SELECT lpad(${puma}, 5, '0') puma, TRY_CAST(MV AS INT) mv, TRY_CAST(${cols.includes("BDSP") ? "BDSP" : "BDS"} AS INT) br,
        TRY_CAST(GRNTP AS DOUBLE) * TRY_CAST(ADJHSG AS DOUBLE) / 1e6 rent, TRY_CAST(WGTP AS INT) w, [${reps}] reps
      FROM read_csv(${q(csv)}, header = true, all_varchar = true)
      WHERE TEN = '3' AND TRY_CAST(GRNTP AS DOUBLE) > 0 AND TRY_CAST(WGTP AS INT) > 0`);
    return rows.filter((r) => pumas.has(r.puma)).map((r) => ({ ...r, reps: r.reps.map((x) => x ?? 0) }));
  });
}

export async function buildPumsRent() {
  const last = new Date().getFullYear() - 1;
  const rel = { 2010: await tractPumas(2010), 2020: await tractPumas(2020) };
  type Series = Record<string, Record<string, (number | null)[][]>>;
  const out: { puma: Series; borough: Series; city: Series } = { puma: {}, borough: {}, city: {} };
  const years: number[] = [];
  for (const y of pumsYears(last)) {
    const v = pumaVintage(y), county = rel[v].county;
    let hs: Household[];
    try { hs = await households(y, new Set(Object.keys(county))); }
    catch (e) { if (y >= last - 1) { log(`pumsrent: ${y} skipped (${(e as Error).message})`); continue; } throw e; }
    years.push(y);
    const put = (lvl: keyof typeof out, m: Map<string, [number | null, number | null, number][]>, key = (p: string) => p) => {
      for (const [p, vals] of m) (out[lvl][key(p)] ??= {})[y] = vals;
    };
    put("puma", summarize(hs, (h) => h.puma), (p) => `${v}:${p}`);
    put("borough", summarize(hs, (h) => county[h.puma] ?? null));
    put("city", summarize(hs, () => "nyc"));
    log(`pumsrent: ${y}, ${hs.length.toLocaleString("en-US")} renting households`);
  }
  if (!years.length) throw new Error("pumsrent: no PUMS year could be read");

  const ntaPuma = await withSpatial((d) =>
    d.all<{ nta: string; puma: string }>(`
      WITH t AS (SELECT geo_id, ST_PointOnSurface(geom) pt FROM ST_Read(${q(paths.work("tiles", "tract-2020.geojsons"))})),
      n AS (SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))})),
      tp AS (SELECT * FROM (VALUES ${Object.entries(rel[2020].tract).map(([t, p]) => `('${t}', '${p}')`).join(",")}) x(t, p))
      SELECT n.geo_id nta, mode(tp.p) puma FROM t JOIN n ON ST_Contains(n.geom, t.pt) JOIN tp ON tp.t = t.geo_id GROUP BY 1`),
  );

  const set = {
    v: 1, as_of: { pums: Math.max(...years) }, measures: PUMS_MEASURES,
    labels: { all: "All renters", recent: "Moved in within 2 years", br0: "Studios", br1: "1 bedroom", br2: "2 bedrooms", br3: "3 or more bedrooms" } satisfies Record<PumsMeasure, string>,
    years, min_sample: MIN_SAMPLE, puma: out.puma, borough: out.borough, city: out.city, borough_names: BOROUGHS,
    puma_county: { 2010: rel[2010].county, 2020: rel[2020].county },
    tract_puma: rel[2020].tract, nta_puma: Object.fromEntries(ntaPuma.map((r) => [r.nta, r.puma])),
  };
  const store = openStore();
  const relPath = await putHashed(store, "sets", "pumsrent", "json", JSON.stringify(set));
  const lastYear = Math.max(...years);
  const city = out.city.nyc?.[lastYear]?.[0]?.[0] ?? null;
  const root = await readPubJson<{ datasets: Record<string, unknown> }>(store, "manifest.json");
  const v = await publishSet(store, {
    dataset: "pumsrent",
    source_updated_at: { pums: String(lastYear) },
    inputs: { pums: paths.raw("census", "pums").replace(paths.raw(), "raw"), relationships: paths.raw("census", "rel").replace(paths.raw(), "raw") },
    files: { set: relPath },
    headline: { years: years.length, last_year: lastYear, pumas: Object.keys(out.puma).filter((k) => k.startsWith(`${pumaVintage(lastYear)}:`)).length, city_median: city },
    changes: { kind: "publish", summary: root?.datasets.pumsrent ? `Uncapped rent refreshed through ${lastYear}` : `Median rent without the $3,500 cap, by community district, ${years[0]}–${lastYear}` },
  });
  log(`pumsrent: ${years.length} years through ${lastYear}; city median ${city}; ${v}`);
}
