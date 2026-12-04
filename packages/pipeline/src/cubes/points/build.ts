// Point datasets onto 2020 tracts, NTAs and ZIPs.
//
// Each pulled row is a location (or a lot, a building or a ZIP) with a category, a month and its
// counts. Locations are placed by point-in-polygon against the same shapes the tiles are cut from
// (work/tiles/*.geojsons), lots through PLUTO's lot centroids, buildings through footprints.
//
// Out:
//   - C2 observations, monthly and yearly, per level and category, in warehouse/obs/dataset=<d>/.
//     Categories are part of the measure name: "complaints" is every complaint, "complaints.felony"
//     is one category (C2 has no category column; see DATA-NOTES.md).
//   - C3 cubes by year: for every level, measure and category a series cube; the headline measure's
//     all-category cube also gets per-year slices, like the event datasets.
//   - A C4 manifest with breaks, city lanes by category, a monthly city lane and the categories.
import { mkdir, readdir } from "node:fs/promises";
import { binHex, CubeFlag, encodeCube, packDots } from "@bludhaven/schema";
import { cellUnder, scaleFor } from "../cell";
import { paths } from "../../config";
import { Duck, q } from "../../duck";
import { log } from "../../log";
import { hash8, openStore, publishDataset, putHashed, PUB } from "../../publish/publish";
import { rawDir, type PartMeta } from "../../sources/points/pull";
import { refPath } from "../../sources/points/refs";
import { judgeCategories, sentenceCase } from "../../sources/points/quality";
import TIER2 from "../../sources/points/tier2.points.gen.json";
import { POINT_SOURCES, type Loc, type PointSource } from "../../sources/points/sources";

/** ISO dates and watermarks sort as text; the last one is the latest. */
const latest = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Hex cell width in ground metres (ADR 0019). */
const HEX_WIDTH = 250;

const LEVELS = [
  { level: "tract", tiles: "tract-2020", col: "tract" },
  { level: "nta", tiles: "nta-2020", col: "nta" },
  { level: "zip", tiles: "zip-2020", col: "zip" },
] as const;

const BORO = (e: string) => `CASE upper(trim(${e})) WHEN '1' THEN '1' WHEN 'MANHATTAN' THEN '1' WHEN 'MN' THEN '1' WHEN '2' THEN '2' WHEN 'BRONX' THEN '2' WHEN 'BX' THEN '2'
  WHEN '3' THEN '3' WHEN 'BROOKLYN' THEN '3' WHEN 'BK' THEN '3' WHEN '4' THEN '4' WHEN 'QUEENS' THEN '4' WHEN 'QN' THEN '4'
  WHEN '5' THEN '5' WHEN 'STATEN ISLAND' THEN '5' WHEN 'SI' THEN '5' END`;
const INT = (e: string) => `TRY_CAST(TRY_CAST(${e} AS DOUBLE) AS BIGINT)`;

const quantile = (s: number[], p: number) => s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]!;
const nice = (v: number) => {
  if (v < 10) return Math.round(v);
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.round(v / (p / 2)) * (p / 2);
};
export const slug = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "unknown";
const title = sentenceCase;
const GENERATED = new Set((TIER2 as { dataset: string }[]).map((t) => t.dataset));
/** Raw category value → its cube key and label: the largest topK, kept ones and groups get their own; the rest "Other". */
export function catMapping(s: Pick<PointSource, "cat" | "topK" | "keep" | "catGroups" | "labelStyle" | "catLabels">, ranked: string[]) {
  const topK = s.topK ?? 8;
  const keepRx = (s.keep ?? []).map((k) => k.toLowerCase());
  const mapping = new Map<string, { key: string; label: string }>();
  ranked.forEach((c, i) => {
    const group = s.catGroups?.find((g) => c.toLowerCase().startsWith(g.match.toLowerCase()))?.label;
    const own = !s.cat ? false : !!group || i < topK || keepRx.some((k) => c.toLowerCase().includes(k));
    const label = group ?? (own ? cleanLabel(c, s.labelStyle, s.catLabels) : "Other");
    mapping.set(c, { key: own ? slug(label) : "other", label });
  });
  return mapping;
}

export function cleanLabel(raw: string, style?: PointSource["labelStyle"], labels?: Record<string, string>) {
  // DOB pads its type code and appends a second field after a run of spaces.
  let v = (style === "afterDash" ? raw.trim().split(/\s{2,}/)[0]! : raw).replace(/\s+/g, " ").trim();
  const known = labels?.[v] ?? labels?.[v.toUpperCase()] ?? labels?.[v.padStart(2, "0")];
  if (known) return known;
  else if (style === "codePrefix") v = v.replace(/^[0-9]+[A-Z]?\s+/, "");
  else if (style === "afterDash" && v.includes("-")) v = v.slice(v.indexOf("-") + 1);
  return title(v.replace(/[\s–\-/:,]+$/, "").trim()) || "Unknown";
}
const J = (b: Uint8Array | undefined) => JSON.parse(new TextDecoder().decode(b!));

/**
 * A part's raw CSVs, every column as text. "NULL" reads as null: DuckDB's type_pushdown turns a
 * TRY_CAST over this scan into a strict cast inside CREATE TABLE AS, so a literal "NULL" latitude
 * failed the whole build (2019-20 school locations, Dec 4).
 */
export const rawCsv = (files: string[]) =>
  `read_csv([${files.map(q).join(",")}], all_varchar=true, nullstr=['', 'NULL'], union_by_name=true, header=true, strict_mode=false, max_line_size=10000000)`;

/** SQL that turns one part's raw CSVs into ev rows: lat, lon, zip, c, y, mo, n_*, v_*. */
function partSql(s: PointSource, files: string[], loc: Loc, meta: PartMeta, bounds: { from: number; to: number }) {
  const raw = Object.values(s.measures).some((a) => a.startsWith("median:"));
  const src = rawCsv(files);
  const date = s.date;
  const [y, mo] = !date ? [`${s.snapshotYear ?? meta.snapshotYear}`, "NULL"]
    : date.kind === "date" ? ["TRY_CAST(substr(m, 1, 4) AS INT)", s.grain === "year" ? "NULL" : "TRY_CAST(substr(m, 6, 2) AS INT)"]
    : date.kind === "ymd" ? ["TRY_CAST(substr(trim(m), 1, 4) AS INT)", "TRY_CAST(substr(trim(m), 5, 2) AS INT)"]
    : ["TRY_CAST(substr(trim(m), 7, 4) AS INT)", "TRY_CAST(substr(trim(m), 1, 2) AS INT)"];
  const ms = Object.entries(s.measures).map(([k, a]) => {
    if (a === "count") return raw ? `1.0 AS n_${k}` : `TRY_CAST(n_${k} AS DOUBLE) AS n_${k}`;
    if (a.startsWith("median:")) return `TRY_CAST(v_${k} AS DOUBLE) AS v_${k}`;
    return `coalesce(TRY_CAST(n_${k} AS DOUBLE), 0) AS n_${k}`;
  });
  const cat = s.cat ? "coalesce(nullif(trim(r.c), ''), 'Unknown')" : "'all'";
  let from = `${src} r`;
  let lat = "TRY_CAST(r.lat AS DOUBLE)", lon = "TRY_CAST(r.lon AS DOUBLE)", zip = "NULL";
  if (loc.kind === "bbl" || loc.kind === "bin" || loc.kind === "bblcol") {
    const bbl = loc.kind === "bblcol" ? `${INT("r.bbl")}::VARCHAR` : loc.kind === "bbl"
      ? `${BORO("r.boro")} || lpad(${INT("r.block")}::VARCHAR, 5, '0') || lpad(${INT("r.lot")}::VARCHAR, 4, '0')`
      : "b.bbl";
    if (loc.kind === "bin") from += ` LEFT JOIN read_parquet(${q(refPath("bin_bbl"))}) b ON b.bin = trim(r.bin)`;
    from += ` LEFT JOIN read_parquet(${q(refPath("pluto_bbl"))}) p ON p.bbl = ${bbl}`;
    lat = "p.lat";
    lon = "p.lon";
  } else if (loc.kind === "point") {
    // "POINT (-73.98 40.75)", or a location: "5800 TILDEN AVENUE\n BROOKLYN, NY 11203\n (40.65, -73.92)".
    lat = `coalesce(TRY_CAST(regexp_extract(r.pt, 'POINT \\(([-0-9.]+) ([-0-9.]+)\\)', 2) AS DOUBLE), TRY_CAST(regexp_extract(r.pt, '\\(([-0-9.]+), ([-0-9.]+)\\)\\s*$', 1) AS DOUBLE))`;
    lon = `coalesce(TRY_CAST(regexp_extract(r.pt, 'POINT \\(([-0-9.]+) ([-0-9.]+)\\)', 1) AS DOUBLE), TRY_CAST(regexp_extract(r.pt, '\\(([-0-9.]+), ([-0-9.]+)\\)\\s*$', 2) AS DOUBLE))`;
  } else if (loc.kind === "zip") {
    lat = "NULL::DOUBLE";
    lon = "NULL::DOUBLE";
    zip = "substr(trim(r.zip), 1, 5)";
  }
  // Some sources publish latitude and longitude swapped (NYPD shootings): NYC has lat ~40.7, lon ~-74.
  const swapped = `(${lat} < 0 AND ${lon} > 0)`;
  return `SELECT * FROM (SELECT CASE WHEN ${swapped} THEN ${lon} ELSE ${lat} END lat, CASE WHEN ${swapped} THEN ${lat} ELSE ${lon} END lon, ${zip} zip0, ${cat} c, ${y} y, ${mo} mo, ${ms.join(", ")} FROM ${from})
    WHERE y BETWEEN ${bounds.from} AND ${bounds.to}`;
}

/**
 * One spot can flood a place's count: in 2025 a single Bronx address filed 115,691 residential
 * noise calls to 311 (3% of the city's), and its tract out-ranked the next by 5x. A located
 * spot whose yearly count is over FLOOD_TIMES times the dataset's 99.9th-percentile spot (and
 * over FLOOD_MIN) is counted in its places only up to that line; the rest stays in the city
 * total, off the map, and is listed in the manifest so pages can say so.
 */
export const FLOOD_MIN = 1000;
export const FLOOD_TIMES = 5;
export const FLOOD_RULE = `A spot (about 50 m) with more than ${FLOOD_TIMES}x the busiest 0.1% of spots' yearly count, and over ${FLOOD_MIN}, counts in its places only up to that line; the rest stays in the city total.`;

export const floodRuleAt = (line: number) =>
  `A spot (about 50 m) with more than ${line.toLocaleString("en-US")} records in a year (where the source records many at one office, such as a station house) counts in its places only up to that line; the rest stays in the city total.`;

/** The line a spot's yearly count is capped at, from the 99.9th percentile of spot-years. */
export const floodLine = (p999: number) => Math.max(FLOOD_MIN, Math.ceil(FLOOD_TIMES * p999));

export async function capFloods(d: Duck, s: PointSource, measures: string[], primary: string, hasMedians: boolean) {
  // Only caller-located sources: a lot-located count (a big complex's HPD record) is the building's own.
  const kind = s.loc.kind;
  if (hasMedians || !s.date || (kind !== "latlon" && kind !== "point")) return [];
  // Each spot keeps the places it sits in, so a place's page can say which of its counts were capped.
  await d.run(`CREATE OR REPLACE TEMP TABLE spotyr AS SELECT round(lat, 6)::DOUBLE lat, round(lon, 6)::DOUBLE lon, y, sum(n_${primary})::DOUBLE t,
      any_value(tract) tract, any_value(nta) nta, any_value(zip) zip
    FROM ev WHERE lat IS NOT NULL AND lon IS NOT NULL GROUP BY round(lat, 6), round(lon, 6), y HAVING sum(n_${primary}) > 0`);
  const p = await d.one<{ p: number | null }>(`SELECT quantile_cont(t, 0.999)::DOUBLE p FROM spotyr`);
  if (!p?.p) return [];
  const line = s.floodLine ?? floodLine(p.p);
  await d.run(`CREATE OR REPLACE TEMP TABLE flood AS SELECT lat, lon, y, t, tract, nta, zip, ${line}::DOUBLE / t w FROM spotyr WHERE t > ${line}`);
  type Cell = { lat: number; lon: number; y: number; t: number; tract: string | null; nta: string | null; zip: string | null };
  const cells = await d.all<Cell>(`SELECT lat, lon, y, t, tract, nta, zip FROM flood ORDER BY t DESC`);
  if (!cells.length) return [];
  // Qualified, so each reads the record's own column, never an alias of the same name.
  const keep = (w: string) => measures.map((m) => `e.n_${m} * ${w} AS n_${m}`).join(", ");
  await d.run(`CREATE OR REPLACE TEMP TABLE ev AS
    SELECT e.* REPLACE (${keep("coalesce(f.w, 1)")}) FROM ev e LEFT JOIN flood f ON f.lat = round(e.lat, 6) AND f.lon = round(e.lon, 6) AND f.y = e.y
    UNION ALL BY NAME
    SELECT e.* REPLACE (${keep("(1 - f.w)")}, NULL::DOUBLE AS lat, NULL::DOUBLE AS lon, NULL AS tract, NULL AS nta, NULL AS zip) FROM ev e JOIN flood f ON f.lat = round(e.lat, 6) AND f.lon = round(e.lon, 6) AND f.y = e.y`);
  log(`${s.dataset}: ${cells.length} flooded spot-years capped at ${line.toLocaleString()} (99.9th percentile ${Math.round(p.p).toLocaleString()}); largest ${Math.round(cells[0]!.t).toLocaleString()} at ${cells[0]!.lat}, ${cells[0]!.lon} in ${cells[0]!.y}`);
  return cells.map((c) => ({
    lat: c.lat, lon: c.lon, year: c.y, count: Math.round(c.t), counted: line,
    ...(c.tract ? { tract: String(c.tract) } : {}), ...(c.nta ? { nta: String(c.nta) } : {}), ...(c.zip ? { zip: String(c.zip) } : {}),
  }));
}

async function buildOne(d: Duck, s: PointSource, store: ReturnType<typeof openStore>, geo: { ids: Record<string, string> }) {
  const thisYear = new Date().getFullYear();
  const metas: Record<string, PartMeta> = {};
  const selects: string[] = [];
  for (const p of s.parts) {
    const dir = rawDir(p);
    if (!(await Bun.file(`${dir}/meta.json`).exists())) continue;
    const meta = (await Bun.file(`${dir}/meta.json`).json()) as PartMeta;
    const files = (await readdir(dir)).filter((f) => (s.date ? (s.whole ? /^all\.csv$/ : /^\d{4,6}\.csv$/) : /^snapshot\.csv$/).test(f)).map((f) => `${dir}/${f}`).sort();
    if (!files.length) continue;
    metas[p.id] = meta;
    selects.push(`SELECT *, ${selects.length} pi FROM (${partSql(s, files, p.loc ?? s.loc, meta, { from: Math.max(s.from, p.from ?? 0), to: Math.min(thisYear, p.to ?? thisYear) })})`);
  }
  if (!selects.length) return log(`${s.dataset}: not pulled yet, skipped`);
  const measures = Object.keys(s.measures);
  const primary = measures[0]!;
  const sums = measures.filter((m) => !s.measures[m]!.startsWith("median:"));
  const meds = measures.filter((m) => s.measures[m]!.startsWith("median:"));
  // Parts that share a year (a yearly file and a current-period one, Part.rolling) would count it
  // twice: each year comes from the part with the most rows for it.
  await d.run(`CREATE OR REPLACE TEMP TABLE evp AS ${selects.join(" UNION ALL BY NAME ")}`);
  await d.run(`CREATE OR REPLACE TEMP TABLE ev0 AS SELECT e.* EXCLUDE (pi) FROM evp e
    JOIN (SELECT y, arg_max(pi, n) pi FROM (SELECT y, pi, count(*) n FROM evp GROUP BY y, pi) GROUP BY y) k ON k.y IS NOT DISTINCT FROM e.y AND k.pi = e.pi`);
  await d.run(`DROP TABLE evp`);

  // Place every distinct location once.
  await d.run(`CREATE OR REPLACE TEMP TABLE pts AS SELECT DISTINCT round(lat, 6) lat, round(lon, 6) lon FROM ev0
    WHERE lat BETWEEN 40.4 AND 41.0 AND lon BETWEEN -74.3 AND -73.6`);
  await d.run(`CREATE OR REPLACE TEMP TABLE ptg AS SELECT lat, lon, ST_Point(lon, lat) g FROM pts`);
  for (const L of LEVELS)
    await d.run(`CREATE OR REPLACE TEMP TABLE pt_${L.level} AS SELECT p.lat, p.lon, any_value(t.geo_id) geo_id FROM ptg p JOIN poly_${L.level} t ON ST_Contains(t.geom, p.g) GROUP BY ALL`);
  await d.run(`CREATE OR REPLACE TEMP TABLE pg AS SELECT p.lat, p.lon, a.geo_id tract, b.geo_id nta, c.geo_id zip FROM pts p
    LEFT JOIN pt_tract a USING (lat, lon) LEFT JOIN pt_nta b USING (lat, lon) LEFT JOIN pt_zip c USING (lat, lon)`);
  const zipIds = J(await store.get(PUB + geo.ids["zip-2020"]!)) as string[];
  await d.run(`CREATE OR REPLACE TEMP TABLE zipok AS SELECT unnest([${zipIds.map(q).join(",")}]) z`);
  await d.run(`CREATE OR REPLACE TEMP TABLE ev AS SELECT e.*, g.tract, g.nta, coalesce(g.zip, (SELECT z FROM zipok WHERE z = e.zip0)) zip
    FROM ev0 e LEFT JOIN pg g ON g.lat = round(e.lat, 6) AND g.lon = round(e.lon, 6)`);
  const floods = await capFloods(d, s, measures, primary, meds.length > 0);
  // What a record weighs in placement and category ranks: its count, or one row for a set of medians
  // (CDC PLACES has no count column: 'Referenced column "n_obesity" not found', Nov 30).
  const W = meds.includes(primary) ? "1.0" : `n_${primary}`;

  const placed = (await d.one<{ t: number; ok: number }>(`SELECT sum(${W})::DOUBLE t, sum(${W}) FILTER (WHERE ${s.loc.kind === "zip" ? "zip" : "tract"} IS NOT NULL)::DOUBLE ok FROM ev`))!;

  // Categories: the largest topK, plus any the source always keeps; the rest are "Other".
  // Ranked by what lands on the map: licenses held by people (tour guides, tow drivers) have no place.
  const placedCol = s.loc.kind === "zip" ? "zip" : "tract";
  const cats = await d.all<{ c: string; n: number }>(`SELECT c, coalesce(sum(${W}) FILTER (WHERE ${placedCol} IS NOT NULL), 0)::DOUBLE n FROM ev GROUP BY c ORDER BY n DESC, c`);
  if (!cats.length) return log(`${s.dataset}: no rows in range, skipped`);
  const topK = s.topK ?? 8;
  // A generated (tier 2) category column whose values are dates, numbers or one-off identifiers is
  // dropped: the dataset is then mapped as one count rather than as hundreds of meaningless slices.
  // Hand-configured sources chose their column on purpose (DOB's numeric codes have labels).
  const judged = s.cat && GENERATED.has(s.dataset) ? judgeCategories(cats, topK) : { ok: Boolean(s.cat) };
  if (s.cat && !judged.ok) log(`${s.dataset}: category ${s.cat} dropped (${judged.why})`);
  const byCat = Boolean(s.cat) && judged.ok;
  const mapping = catMapping({ ...s, cat: byCat ? s.cat : undefined }, cats.map((r) => r.c));
  await d.run(`CREATE OR REPLACE TEMP TABLE catmap AS SELECT * FROM (VALUES ${[...mapping].map(([c, m]) => `(${q(c)}, ${q(m.key)}, ${q(m.label)})`).join(",")}) v(c, k, label)`);
  const catList = byCat
    ? [...new Map([...mapping.values()].map((m) => [m.key, m.label])).entries()].map(([key, label]) => ({
        key, label, total: cats.filter((r) => mapping.get(r.c)!.key === key).reduce((a, r) => a + r.n, 0),
      })).sort((a, b) => (a.key === "other" ? 1 : b.key === "other" ? -1 : b.total - a.total))
    : [];

  const aggCols = [...sums.map((m) => `sum(n_${m})::DOUBLE ${m}`), ...meds.map((m) => `median(v_${m})::DOUBLE ${m}`)].join(", ");
  const version = new Date(Math.max(...Object.values(metas).map((m) => m.rowsUpdatedAt)) * 1000).toISOString().slice(0, 10);
  const levels = s.loc.kind === "zip" ? LEVELS.filter((l) => l.level === "zip") : LEVELS;
  const obsDir = paths.warehouse("obs", `dataset=${s.dataset}`, `source=${s.parts[0]!.id}`);
  await mkdir(obsDir, { recursive: true });
  const unitOf = (m: string) => s.units?.[m] ?? "count";
  const obsParts: string[] = [];
  const yearly = new Map<string, { geo_id: string; y: number; k: string | null; v: Record<string, number | null> }[]>();

  for (const L of [...levels, { level: "city", tiles: "", col: "'nyc'" } as const]) {
    const geoCol = L.level === "city" ? "'nyc'" : L.col;
    await d.run(`CREATE OR REPLACE TEMP TABLE agg AS
      SELECT ${geoCol} geo_id, y, mo, k, grouping(mo) gm, grouping(k) gk, ${aggCols}
      FROM ev JOIN catmap USING (c) WHERE ${geoCol} IS NOT NULL
      GROUP BY GROUPING SETS ((${geoCol}, y, mo, k), (${geoCol}, y, mo), (${geoCol}, y, k), (${geoCol}, y))`);
    for (const m of measures) {
      obsParts.push(`SELECT ${q(s.dataset)} dataset, ${q(s.parts[0]!.id)} source,
          CASE WHEN gk = 1 THEN ${q(m)} ELSE ${q(m)} || '.' || k END measure, ${q(L.level)} geo_type, ${L.level === "city" ? "NULL" : "2020"}::INT geo_vintage, geo_id,
          CASE WHEN gm = 1 OR mo IS NULL THEN y::VARCHAR ELSE y::VARCHAR || '-' || lpad(mo::VARCHAR, 2, '0') END period, y::BIGINT "year",
          CASE WHEN gm = 1 THEN NULL ELSE mo END::TINYINT "month", ${m} value, NULL::DOUBLE moe, ${q(unitOf(m))} unit,
          ${unitOf(m) === "usd" ? "y" : "NULL"}::SMALLINT dollar_year, []::VARCHAR[] flags, ${q(version)} source_version
        FROM agg_${L.level} WHERE ${m} IS NOT NULL AND NOT (gm = 0 AND mo IS NULL)${byCat ? "" : " AND gk = 1"}`);
    }
    await d.run(`CREATE OR REPLACE TEMP TABLE agg_${L.level} AS SELECT * FROM agg`);
    if (L.level !== "city") {
      const rows = await d.all<Record<string, unknown>>(`SELECT geo_id, y, CASE WHEN gk = 1 THEN NULL ELSE k END k, ${measures.join(", ")} FROM agg WHERE gm = 1${byCat ? "" : " AND gk = 1"}`);
      yearly.set(L.level, rows.map((r) => ({ geo_id: String(r.geo_id), y: Number(r.y), k: (r.k as string | null) ?? null, v: Object.fromEntries(measures.map((m) => [m, r[m] == null ? null : Number(r[m])])) })));
    }
  }
  await d.run(`COPY (${obsParts.join(" UNION ALL ")}) TO ${q(`${obsDir}/data.parquet`)} (FORMAT parquet, COMPRESSION zstd)`);
  const nObs = (await d.one<{ n: number }>(`SELECT count(*)::INT n FROM read_parquet(${q(`${obsDir}/data.parquet`)})`))!.n;

  // City lanes, by year and category, and the headline measure by month.
  const cityY = await d.all<Record<string, unknown>>(`SELECT y, CASE WHEN gk = 1 THEN NULL ELSE k END k, ${measures.join(", ")} FROM agg_city WHERE gm = 1 ORDER BY y`);
  const years = [...new Set(cityY.map((r) => Number(r.y)))].sort((a, b) => a - b);
  const lane = (m: string, k: string | null) => years.map((y) => {
    const r = cityY.find((x) => Number(x.y) === y && (x.k ?? null) === k);
    return r?.[m] == null ? 0 : Math.round(Number(r[m]));
  });
  const monthly = s.date && s.grain !== "year"
    ? await d.all<{ p: string; v: number }>(`SELECT y::VARCHAR || '-' || lpad(mo::VARCHAR, 2, '0') p, ${primary}::DOUBLE v FROM agg_city WHERE gm = 0 AND gk = 1 AND mo IS NOT NULL ORDER BY y, mo`)
    : [];

  // Cubes.
  const cubes: Record<string, Parameters<typeof publishDataset>[1]["cubes"][string]> = {};
  const breaks: Record<string, Record<string, Record<string, number[]>>> = {};
  const cubeBreaks: Record<string, number[]> = {};
  const through = Object.values(metas).map((m) => m.through).filter((x): x is string => !!x).sort(latest).pop() ?? null;
  const snapshot = !s.date;
  const periods = Object.fromEntries(years.map((y) => [y, snapshot ? (s.snapshotLabel ?? `as of ${version}`) : y === thisYear ? `${y} to date` : String(y)]));
  for (const L of levels) {
    const ids = J(await store.get(PUB + geo.ids[L.tiles]!)) as string[];
    const idx = new Map(ids.map((id, i) => [id, i]));
    const rows = yearly.get(L.level) ?? [];
    for (const m of measures) {
      for (const k of [null, ...catList.map((c) => c.key)]) {
        const sel = rows.filter((r) => r.k === k);
        const name = [s.dataset, L.level, "2020", ...(m === primary ? [] : [m]), ...(k ? [k] : [])].join(".");
        let negative = 0;
        const sf = scaleFor(sel.map((r) => r.v[m] ?? 0));
        const scale = sf.scale;
        const isMedian = s.measures[m]!.startsWith("median:");
        const cyear = years.map((year) => {
          // Counts are 0 where nothing happened; a median with no sales has no value.
          const value = new Uint16Array(ids.length).fill(isMedian ? 65535 : 0);
          const moe = new Uint16Array(ids.length).fill(65535);
          const flags = new Uint8Array(ids.length).fill(isMedian ? CubeFlag.noEstimate : 0);
          for (const r of sel) if (r.y === year) {
            const i = idx.get(r.geo_id);
            const v = r.v[m];
            if (i !== undefined && v != null) {
              const c = cellUnder(v, sf);
              value[i] = c.value;
              flags[i] = c.flags;
              if (c.flags & CubeFlag.noEstimate) negative++;
            }
          }
          return { year, value, moe, flags };
        });
        const dir = `cubes/${s.dataset}`;
        const series = { nominal: await putHashed(store, dir, `${name}.series`, "bin", encodeCube({ kind: "series", basis: "nominal", dollarYear: 0, nAreas: ids.length, years: cyear })) };
        const slices: Record<string, Record<string, string>> = {};
        if (m === primary && k === null)
          for (const y of cyear)
            slices[y.year] = { nominal: await putHashed(store, dir, `${name}.y${y.year}`, "bin", encodeCube({ kind: "slice", basis: "nominal", dollarYear: 0, nAreas: ids.length, years: [y] })) };
        const full = years.filter((y) => snapshot || y < thisYear);
        const lastFull = full[full.length - 1] ?? years[years.length - 1]!;
        const pool = sel.filter((r) => r.y === lastFull && (r.v[m] ?? 0) > 0).map((r) => r.v[m]!).sort((a, b) => a - b);
        const br = pool.length ? [1, 2, 3, 4, 5, 6].map((i) => nice(quantile(pool, i / 7))) : [];
        if (negative) log(`${name}: ${negative} cells below zero have no value (cubes are unsigned; see the measure's gains and losses)`);
        cubeBreaks[name] = br;
        if (m === primary && k === null) breaks[L.level] = { amount: { [unitOf(m)]: br } };
        cubes[name] = {
          source: s.parts.map((p) => p.id).join("+"), level: L.level, vintage: 2020, ids: geo.ids[L.tiles]!, tiles: L.tiles,
          measure: k ? `${m}.${k}` : m, unit: unitOf(m), scale, slices, series, periods,
        };
      }
    }
  }

  // Hex bins (ADR 0019): every located event into equal 250 m cells, one count per year, for the
  // headline measure and each kept category. ZIP-only sources have no point to bin.
  const files: Record<string, string> = {};
  if (s.loc.kind !== "zip" && sums.includes(primary)) {
    const pts = await d.all<{ lat: number; lon: number; k: string; y: number; n: number }>(`SELECT round(lat, 5) lat, round(lon, 5) lon, k, y, sum(n_${primary})::DOUBLE n
      FROM ev JOIN catmap USING (c) WHERE lat BETWEEN 40.4 AND 41.0 AND lon BETWEEN -74.3 AND -73.6 AND n_${primary} > 0 GROUP BY ALL`);
    const yi = new Map(years.map((y, i) => [y, i]));
    const periods = years.map(String);
    const rows = (k: string | null) => pts.filter((p) => k === null || p.k === k).map((p) => [p.lon, p.lat, p.n, yi.get(Number(p.y)) ?? -1] as [number, number, number, number]);
    for (const k of [null, ...catList.map((c) => c.key)]) {
      const hex = binHex(rows(k), HEX_WIDTH, periods);
      if (!hex.cells.length) continue;
      const key = k ? `hex.${HEX_WIDTH}.${k}` : `hex.${HEX_WIDTH}`;
      files[key] = await putHashed(store, `cubes/${s.dataset}`, `${s.dataset}.${key}`, "json", JSON.stringify(hex));
      // Few enough places to draw one by one (ADR 0031): the dots too, so the map can show where.
      const dots = packDots(rows(k), periods);
      if (dots) {
        const dk = k ? `dots.${k}` : "dots";
        files[dk] = await putHashed(store, `cubes/${s.dataset}`, `${s.dataset}.${dk}`, "json", JSON.stringify(dots));
      }
    }
  }

  const prev = await (async () => {
    const root = J(await store.get(PUB + "manifest.json"));
    return root.datasets[s.dataset];
  })();
  const ver = await publishDataset(store, {
    dataset: s.dataset,
    refreshed_at: new Date().toISOString(),
    source_updated_at: Object.fromEntries(Object.entries(metas).map(([id, m]) => [id, new Date(m.rowsUpdatedAt * 1000).toISOString()])),
    watermark: Object.values(metas).map((m) => m.watermark).filter((x): x is string => !!x).sort(latest).pop() ?? null,
    inputs: Object.fromEntries(Object.keys(metas).map((id) => [id, rawDir(s.parts.find((p) => p.id === id)!).replace(paths.raw(), "raw")])),
    years: Object.fromEntries(levels.map((L) => [L.level, years])),
    breaks,
    cubes,
    ...(Object.keys(files).length ? { files } : {}),
    headline: {
      city: { years, values: lane(primary, null) },
      measures: Object.fromEntries(measures.map((m) => [m, { unit: unitOf(m), values: lane(m, null) }])),
      categories: catList,
      cityByCategory: Object.fromEntries(catList.map((c) => [c.key, lane(primary, c.key)])),
      ...(monthly.length ? { cityMonthly: { periods: monthly.map((r) => r.p), values: monthly.map((r) => Math.round(r.v)) } } : {}),
      cubeBreaks,
      partialYear: snapshot ? null : thisYear,
      throughDate: through,
      snapshot,
      matchedShare: placed.t ? Math.round((placed.ok / placed.t) * 1000) / 1000 : null,
      ...(floods.length ? { floods: { rule: s.floodLine ? floodRuleAt(s.floodLine) : FLOOD_RULE, cells: floods } } : {}),
    },
    changes: {
      kind: "publish",
      summary: prev ? `Refreshed${through ? ` through ${through}` : ""}` : `${s.name}, ${snapshot ? `as of ${version}` : `${years[0]} to ${through ?? thisYear}`}, published`,
      rows: { added: nObs, changed: 0, deleted: 0 },
    },
  });
  log(`${s.dataset}: ${years[0]}–${years[years.length - 1]}, ${catList.length || 1} categories, ${Object.keys(cubes).length} cubes, ${nObs.toLocaleString()} obs, ${((placed.ok / Math.max(1, placed.t)) * 100).toFixed(1)}% placed; ${ver}`);
}

export async function buildPoints(only: string[] = []) {
  const store = openStore();
  const d = await Duck.open();
  await d.spatial();
  for (const L of LEVELS)
    await d.run(`CREATE TEMP TABLE poly_${L.level} AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", `${L.tiles}.geojsons`))})`);
  const root = J(await store.get(PUB + "manifest.json"));
  const geo = J(await store.get(PUB + root.datasets.geo.manifest));
  // A daily refresh rebuilt all ~400 sources (66 minutes on Nov 30) though most pulled nothing new.
  // Each build leaves a fingerprint of its inputs; an unchanged, already-published source is skipped.
  // Naming sources on the command line always rebuilds them.
  const code = hash8(await Bun.file(import.meta.path).text());
  let skipped = 0;
  for (const s of POINT_SOURCES) {
    if (only.length && !only.includes(s.dataset)) continue;
    const print = await inputPrint(s, code, root.datasets.geo.manifest);
    const done = paths.warehouse("points-built", `${s.dataset}.txt`);
    if (!only.length && root.datasets[s.dataset] && print && (await Bun.file(done).exists()) && (await Bun.file(done).text()) === print) {
      skipped++;
      continue;
    }
    try {
      await buildOne(d, s, store, geo);
      if (print) await Bun.write(done, print);
    } catch (e) {
      log(`${s.dataset}: build failed (${String(e).slice(0, 600)})`);
    }
  }
  if (skipped) log(`points: ${skipped} sources unchanged since their last build, skipped`);
  d.close();
}

/** What a source's cubes are made from: its pulled parts, its configuration, this file and the geography. Null when nothing is pulled. */
export async function inputPrint(s: PointSource, code: string, geoManifest: string): Promise<string | null> {
  const metas: unknown[] = [];
  for (const p of s.parts) {
    const f = Bun.file(`${rawDir(p)}/meta.json`);
    if (await f.exists()) metas.push([p.id, await f.json()]);
  }
  if (!metas.length) return null;
  return hash8(JSON.stringify([metas, s, code, geoManifest, new Date().getFullYear()]));
}
