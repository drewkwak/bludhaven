// bun pipeline buildings:build. Every lot's facts and monthly event lanes, written as one JSON file
// per tax block (pub/buildings/<set>/lots/<boro><block>.json), plus owner portfolios and the lots
// with the most activity per tract and ZIP. <set> is a hash of every input, so the folder is
// immutable and a rebuild from the same inputs writes nothing.
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { mkdir, readdir, rm } from "node:fs/promises";
import { BUILDINGS_FORMAT, BUILDING_LANES, LANE_MEASURES, monthIndex, monthOf, ownerKey, ownerShard, type OwnerFile } from "@bludhaven/schema/building";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { sqlNoOwner } from "../owners/placeholder";
import { pool } from "../publish/pool";
import { openStore, publishDataset, PUB } from "../publish/publish";
import { refPath } from "../sources/points/refs";
import { BANDS, LOT_SCAN_LANES } from "../lots/peers";
import { lotRaw } from "./pull";
import { nearbyCells, NEARBY_MIN_HOMES, type NearbyLot } from "./nearby";
import { writeTractStreets } from "./streets";
import { publishRentstab, stabLost, undouble, type StabLot } from "./rentstab";
import { ADDRESS_POINTS, DOB_CONSTRUCTION, LOT_PULLS, LOT_REUSE, PLUTO_FACTS, RENTSTAB } from "./sources";

const COUNTY: Record<string, string> = { "1": "36061", "2": "36005", "3": "36047", "4": "36081", "5": "36085" };
/** Lots shown per owner, and per tract or ZIP. */
const OWNER_CAP = 300;
const PLACE_TOP = 25;
/** The citywide open-violations lists: how many lots each, and the fewest homes a lot needs for the per-home list. */
const CITY_TOP = 100;
const CITY_MIN_UNITS = 6;
const SITEMAP_SHARD = 45_000;

export interface SitemapRow { bbl: string; last: number | null }
/**
 * One lot a line: "bbl" or "bbl<TAB>YYYY-MM-01", the first day of its newest record's month, never
 * later than this month (a date in the future reads as wrong to a crawler).
 */
export const sitemapLines = (rows: SitemapRow[], now = new Date()) => {
  const cap = monthIndex(now.getUTCFullYear(), now.getUTCMonth() + 1);
  return rows.map((r) => (r.last == null ? r.bbl : `${r.bbl}\t${monthDay(Math.min(r.last, cap))}`)).join("\n") + "\n";
};
const monthDay = (m: number) => { const x = monthOf(m); return `${x.year}-${String(x.month).padStart(2, "0")}-01`; };

/** Owners that read as an organization. Words like TRUST and ESTATE are left out: on a small home they are usually a person. */
export const ORG_RE = String.raw`\b(LLC|L L C|INC|CORP|CORPORATION|COMPANY|CO|LP|L P|LLP|LTD|ASSOC|ASSOCIATES|ASSOCIATION|AUTHORITY|CITY OF|NYC|DEPT|DEPARTMENT|HOUSING|REALTY|PROPERTIES|PROPERTY|HOLDINGS|PARTNERS|PARTNERSHIP|FUND|BANK|CHURCH|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|COOP|CO-OP|CONDO|CONDOMINIUM|OWNERS|MANAGEMENT|MGMT|DEVELOPMENT|STATE OF|UNITED STATES|AMERICA|FEDERAL|COUNTY|CONGREGATION|TEMPLE|SOCIETY|FOUNDATION|INSTITUTE|CENTER|COUNCIL|DISTRICT|TRANSIT|RAILROAD|UTILITY|EDISON|VENTURES|GROUP|ENTERPRISES|INVESTORS|EQUITIES|CAPITAL)\b`;

/** PLUTO's bct2020 ("3026400": borough code then the 6-digit tract) as a 2020 tract GEOID. */
const sqlTract = `CASE WHEN length(trim(bct2020)) = 7 THEN CASE substr(trim(bct2020), 1, 1) ${Object.entries(COUNTY).map(([b, c]) => `WHEN '${b}' THEN '${c}'`).join(" ")} END || substr(trim(bct2020), 2) END t,`;
const sqlBoro = (c: string) => `CASE upper(trim(${c})) WHEN '1' THEN '1' WHEN 'MANHATTAN' THEN '1' WHEN 'MN' THEN '1'
  WHEN '2' THEN '2' WHEN 'BRONX' THEN '2' WHEN 'BX' THEN '2' WHEN '3' THEN '3' WHEN 'BROOKLYN' THEN '3' WHEN 'BK' THEN '3'
  WHEN '4' THEN '4' WHEN 'QUEENS' THEN '4' WHEN 'QN' THEN '4' WHEN '5' THEN '5' WHEN 'STATEN ISLAND' THEN '5' WHEN 'SI' THEN '5' END`;
const sqlBbl10 = (c: string) => `CAST(TRY_CAST(TRY_CAST(${c} AS DOUBLE) AS BIGINT) AS VARCHAR)`;
/** The billing lot when it names a lot on the row's own block, else the row's lot. */
export const billingLot = (bill: string, unit: string) =>
  `CASE WHEN regexp_matches(coalesce(${bill}, ''), '^[1-5]\\d{9}$') AND substr(${bill}, 1, 6) = substr(${unit}, 1, 6) THEN ${bill} ELSE ${unit} END`;
/** Months since 2000-01 from any of the date shapes the sources use. */
export const sqlMonth = (c: string) => `CASE
  WHEN regexp_matches(${c}, '^\\d{4}-\\d{2}') THEN (TRY_CAST(substr(${c}, 1, 4) AS INT) - 2000) * 12 + TRY_CAST(substr(${c}, 6, 2) AS INT) - 1
  WHEN regexp_matches(${c}, '^\\d{8}') THEN (TRY_CAST(substr(${c}, 1, 4) AS INT) - 2000) * 12 + TRY_CAST(substr(${c}, 5, 2) AS INT) - 1
  WHEN regexp_matches(${c}, '^\\d{1,2}/\\d{1,2}/\\d{4}') THEN (TRY_CAST(split_part(${c}, '/', 3)[1:4] AS INT) - 2000) * 12 + TRY_CAST(split_part(${c}, '/', 1) AS INT) - 1
  END`;

interface BuildingsHeadline {
  lanes?: { key: string; sources?: string[] }[];
  measures?: { key: string }[];
  rentstab?: unknown;
}
/** What a published build has that the next one lacks: a lane, one of its tables, a measure, the stabilized units. */
export function missingFrom(live: BuildingsHeadline | undefined, next: BuildingsHeadline): string[] {
  const has = new Set([...(next.lanes ?? []).flatMap((l) => [l.key, ...(l.sources ?? []).map((s) => `${l.key} (${s})`)]), ...(next.measures ?? []).map((x) => x.key), ...(next.rentstab ? ["rentstab"] : [])]);
  const had = [...(live?.lanes ?? []).flatMap((l) => [l.key, ...(l.sources ?? []).map((s) => `${l.key} (${s})`)]), ...(live?.measures ?? []).map((x) => x.key), ...(live?.rentstab ? ["rentstab"] : [])];
  return had.filter((k) => !has.has(k));
}

export interface CityLot { bbl: string; a: string | null; u: number | null; open: number; c: number; hpd: number }

/**
 * The citywide file (files.top): the lots with the most open HPD violations, and the most per home
 * among lots with at least CITY_MIN_UNITS homes. Rows are [bbl, address, homes, open, open class C,
 * HPD violations issued in the last 36 months]; ties go to more class C, then BBL.
 */
export function cityTop(lots: CityLot[], k = CITY_TOP) {
  const row = (r: CityLot) => [r.bbl, r.a, r.u, r.open, r.c, r.hpd] as const;
  const most = lots.toSorted((x, y) => y.open - x.open || y.c - x.c || x.bbl.localeCompare(y.bbl)).slice(0, k).map(row);
  const perHome = lots.filter((r) => (r.u ?? 0) >= CITY_MIN_UNITS)
    .toSorted((x, y) => y.open / y.u! - x.open / x.u! || y.open - x.open || x.bbl.localeCompare(y.bbl)).slice(0, k).map(row);
  return { v: 1, cols: ["bbl", "address", "units", "open", "openC", "hpd36"], minUnits: CITY_MIN_UNITS, most, perHome };
}

/** The tenant-facing lanes the building verdict reads (apps/web lib/buildingVerdict VERDICT_LANES). */
export const PEER_LANES = ["hpdviol", "hpdcomp", "litig", "bedbug.units", "evict"] as const;
export interface PeerGroupRow { boro: string; band: number; lots: number; homes: number }
export interface PeerCountRow { boro: string; band: number; lane: string; y: number; n: number }
/**
 * The peers file (files.peers): for each borough and size band (lots/peers BANDS, by homes), how many
 * lots and homes it has and each verdict lane's count by year. A building whose block has too few
 * homes to compare with (one big complex on its own block) is read against buildings its size in its
 * borough instead (QA-126). Keys are "<boro digit>:<band floor>".
 */
export function peerFile(groups: PeerGroupRow[], counts: PeerCountRow[], years: number[]) {
  const rows: Record<string, { lots: number; homes: number; n: Record<string, number[]> }> = {};
  for (const g of groups) rows[`${g.boro}:${g.band}`] = { lots: g.lots, homes: g.homes, n: {} };
  for (const c of counts) {
    const r = rows[`${c.boro}:${c.band}`];
    const i = years.indexOf(c.y);
    if (!r || i < 0) continue;
    (r.n[c.lane] ??= years.map(() => 0))[i]! += c.n;
  }
  return { v: 1, years, bands: [...BANDS], rows };
}

/** json_object writes every key, null or not; dropping the nulls keeps block files about a third smaller. Keys are short lower-case names. */
export const dropNulls = (json: string) => json.replace(/"[a-z]+":null,/g, "").replace(/,"[a-z]+":null\}/g, "}").replace(/\{"[a-z]+":null\}/g, "{}");

async function csvs(dir: string) {
  try {
    return (await readdir(dir)).filter((f) => /^\d{4}\.csv$/.test(f)).sort().map((f) => `${dir}/${f}`);
  } catch {
    return [];
  }
}

async function digest(files: string[]) {
  // The kept DOB categories change the output without changing any input file.
  const h = createHash("sha256").update(`format ${BUILDINGS_FORMAT}\n`).update(`dobcomp ${DOB_CONSTRUCTION.join(",")}\n`);
  for (const f of files) {
    const side = Bun.file(`${f}.sha256`);
    h.update(f.replace(config.dataDir, "")).update((await side.exists()) ? await side.text() : String(Bun.file(f).size));
  }
  return h.digest("hex").slice(0, 10);
}

/** One raw folder's rows as (lane, bbl, m, c, n); each of `sums` (measure -> column) as (lane.measure, ...). */
async function loadLane(d: Duck, lane: string, files: string[], keepCat: boolean | readonly string[], sums: Record<string, string> = {}) {
  if (!files.length) return 0;
  const src = `read_csv([${files.map(q).join(",")}], header=true, all_varchar=true, union_by_name=true)`;
  const cols = (await d.all<{ column_name: string }>(`DESCRIBE SELECT * FROM ${src}`)).map((r) => r.column_name);
  const sumCols = new Set(Object.values(sums));
  const nCol = cols.includes("n_events") ? "n_events" : cols.find((c) => c.startsWith("n_") && !sumCols.has(c));
  const n = nCol ? `TRY_CAST(${nCol} AS BIGINT)` : "1";
  // A list keeps only those categories; the rest still count toward the lane.
  const c = !keepCat || !cols.includes("c") ? "NULL"
    : keepCat === true ? "upper(trim(c))"
    : `CASE WHEN upper(trim(c)) IN (${keepCat.map(q).join(",")}) THEN upper(trim(c)) END`;
  let bbl: string;
  let from = src;
  const unit = `${sqlBoro("boro")} || lpad(CAST(TRY_CAST(block AS INT) AS VARCHAR), 5, '0') || lpad(CAST(TRY_CAST(lot AS INT) AS VARCHAR), 4, '0')`;
  // A billing lot beside the unit lot (a condo apartment's sale): the building's own lot, when it is
  // on the same block. A blank, or a billing lot on another block (a tagging slip), keeps the unit lot.
  if (cols.includes("bbl") && cols.includes("boro")) bbl = billingLot(sqlBbl10("bbl"), unit);
  else if (cols.includes("bbl")) bbl = sqlBbl10("bbl");
  else if (cols.includes("boro")) bbl = unit;
  else if (cols.includes("bin")) {
    from = `${src} r JOIN read_parquet(${q(refPath("bin_bbl"))}) x ON x.bin = trim(r.bin)`;
    bbl = "x.bbl";
  } else throw new Error(`${lane}: no lot column in ${cols.join(",")}`);
  const before = (await d.one<{ n: number }>(`SELECT count(*)::INT n FROM ev`))?.n ?? 0;
  const ok = `regexp_matches(b, '^[1-5]\\d{9}$') AND m BETWEEN 0 AND ${monthIndex(new Date().getFullYear(), new Date().getMonth() + 1)}`;
  await d.run(`INSERT INTO ev SELECT ${q(lane)}, b, m, c, n FROM (
      SELECT ${bbl} b, ${sqlMonth("m")} m, ${c} c, ${n} n FROM ${from}
    ) WHERE ${ok} AND n > 0`);
  const loaded = ((await d.one<{ n: number }>(`SELECT count(*)::INT n FROM ev`))?.n ?? 0) - before;
  // Sums carry no category: the measure is one number a month (hpdviol.open has its own pull for classes).
  for (const [k, col] of Object.entries(sums)) {
    if (!cols.includes(col)) continue;
    await d.run(`INSERT INTO ev SELECT ${q(`${lane}.${k}`)}, b, m, NULL, n FROM (
        SELECT ${bbl} b, ${sqlMonth("m")} m, CAST(round(TRY_CAST(${col} AS DOUBLE)) AS BIGINT) n FROM ${from}
      ) WHERE ${ok} AND n > 0`);
  }
  return loaded;
}

/** Rent-stabilized units per lot and tax bill year, from whichever RENTSTAB files are pulled. */
async function loadRentstab(d: Duck) {
  await d.run(`CREATE TABLE rs (bbl VARCHAR, y INT, u INT)`);
  const files: string[] = [];
  for (const r of RENTSTAB) {
    const file = lotRaw("rentstab", `${r.name}.csv`);
    if (!(await Bun.file(file).exists())) continue;
    const src = `read_csv(${q(file)}, header=true, all_varchar=true)`;
    const cols = new Set((await d.all<{ column_name: string }>(`DESCRIBE SELECT * FROM ${src}`)).map((x) => x.column_name));
    const years: number[] = [];
    for (let y = r.years[0]; y <= r.years[1]; y++) if (cols.has(r.col(y))) years.push(y);
    if (!cols.has("ucbbl") || !years.length) throw new Error(`rentstab ${r.name}: unexpected columns`);
    await d.run(`INSERT INTO rs SELECT b, y, max(u) FROM (
        ${years.map((y) => `SELECT ${sqlBbl10("ucbbl")} b, ${y} y, TRY_CAST("${r.col(y)}" AS INT) u FROM ${src}`).join(" UNION ALL ")}
      ) WHERE regexp_matches(b, '^[1-5]\\d{9}$') AND u IS NOT NULL AND u >= 0 GROUP BY b, y`);
    files.push(file);
  }
  return files;
}

/** PLUTO facts: the buildings pull when there is one, else the rent-map lab's residential extract (no owners or addresses). */
async function loadFacts(d: Duck) {
  const dir = lotRaw("pluto");
  const pulled = (await readdir(dir).catch(() => [] as string[])).filter((f) => /^\d{4}-\d{2}-\d{2}\.csv$/.test(f)).sort().pop();
  if (pulled) {
    await d.run(`CREATE TABLE facts AS SELECT ${sqlBbl10("bbl")} bbl, nullif(upper(trim(address)), '') a, nullif(trim(zipcode), '') z,
        CASE WHEN NOT ${sqlNoOwner("ownername")} THEN upper(trim(ownername)) END o, TRY_CAST(unitsres AS INT) u, TRY_CAST(unitstotal AS INT) ut, nullif(TRY_CAST(yearbuilt AS INT), 0) y,
        TRY_CAST(numfloors AS DOUBLE) f, nullif(trim(bldgclass), '') c, CAST(TRY_CAST(landuse AS INT) AS VARCHAR) lu,
        ${sqlTract}
        TRY_CAST(longitude AS DOUBLE) lon, TRY_CAST(latitude AS DOUBLE) lat
      FROM read_csv(${q(`${dir}/${pulled}`)}, header=true, all_varchar=true) QUALIFY row_number() OVER (PARTITION BY bbl ORDER BY a NULLS LAST) = 1`);
    return { file: `${dir}/${pulled}`, asOf: pulled.slice(0, 10), owners: true };
  }
  const lab = `${config.rentMapDir}/raw/pluto/pluto_res.csv`;
  if (!(await Bun.file(lab).exists())) throw new Error(`no PLUTO facts: run bun pipeline buildings:pull pluto (columns: ${PLUTO_FACTS.select})`);
  await d.run(`CREATE TABLE facts AS SELECT ${sqlBbl10("bbl")} bbl, NULL::VARCHAR a, NULL::VARCHAR z, NULL::VARCHAR o, TRY_CAST(unitsres AS INT) u, NULL::INT ut,
      nullif(TRY_CAST(yearbuilt AS INT), 0) y, NULL::DOUBLE f, NULL::VARCHAR c, NULL::VARCHAR lu,
      ${sqlTract}
      TRY_CAST(longitude AS DOUBLE) lon, TRY_CAST(latitude AS DOUBLE) lat
    FROM read_csv(${q(lab)}, header=true, all_varchar=true) QUALIFY row_number() OVER (PARTITION BY bbl) = 1`);
  return { file: lab, asOf: null, owners: false };
}

/**
 * The lots the standouts and network scans compare (ADR 0020), for the local warehouse: facts for
 * every lot with three homes or more, and its problem lanes' monthly counts for the last four years.
 * Lot-level, so it never leaves the pipeline; the published files are the block files and standouts.
 */
async function writeLotWarehouse(d: Duck) {
  await mkdir(paths.warehouse("lots"), { recursive: true });
  const last = (await d.one<{ m: number | null }>(`SELECT max(m) m FROM ev`))?.m ?? 0;
  await d.run(`COPY (SELECT bbl, substr(bbl, 1, 1) boro, u, y, t FROM lots WHERE coalesce(u, 0) >= 3) TO ${q(paths.warehouse("lots", "facts.parquet"))} (FORMAT parquet)`);
  await d.run(`COPY (SELECT e.lane, e.bbl, e.m, e.c, sum(e.n)::BIGINT n FROM ev e JOIN lots l USING (bbl)
      WHERE coalesce(l.u, 0) >= 3 AND e.m >= ${last - 47} AND e.lane IN (${LOT_SCAN_LANES.map(q).join(",")}) GROUP BY ALL)
    TO ${q(paths.warehouse("lots", "events.parquet"))} (FORMAT parquet)`);
  log(`buildings: lot warehouse written for the standouts and network scans`);
}

/** Address points on each lot (from the address index, through BIN -> BBL), for addresses PLUTO lacks and "also known as". */
async function loadAddresses(d: Duck) {
  const db = paths.work("addresses.sqlite");
  await d.run(`CREATE TABLE addr (bbl VARCHAR, a VARCHAR, z VARCHAR)`);
  // The address points as pulled (buildings:pull addresses) serve as well as the index built from them.
  const csv = lotRaw(`${ADDRESS_POINTS.dir}/points.csv`);
  if (await Bun.file(csv).exists()) {
    await d.run(`INSERT INTO addr SELECT x.bbl, trim(house_number) || coalesce(trim(house_number_suffix), '') || ' ' || regexp_replace(upper(trim(full_street_name)), '\\s+', ' ', 'g'), nullif(trim(zipcode), '')
      FROM read_csv(${q(csv)}, header=true, all_varchar=true) r JOIN read_parquet(${q(refPath("bin_bbl"))}) x ON x.bin = trim(r.bin)
      WHERE house_number IS NOT NULL AND full_street_name IS NOT NULL GROUP BY ALL`);
    return Number((await d.one<{ n: number }>(`SELECT count(*)::INT n FROM addr`))?.n ?? 0);
  }
  if (!(await Bun.file(db).exists())) return 0;
  const tmp = paths.work("buildings-addr.csv");
  const s = new Database(db, { readonly: true });
  const rows = s.query<{ bin: string; house: string; street: string; zip: string | null }, []>(`SELECT bin, house, street, zip FROM addr WHERE bin IS NOT NULL`).all();
  s.close();
  await Bun.write(tmp, "bin,a,z\n" + rows.map((r) => `${r.bin},"${`${r.house} ${r.street}`.replaceAll('"', "")}",${r.zip ?? ""}`).join("\n"));
  await d.run(`INSERT INTO addr SELECT x.bbl, r.a, nullif(r.z, '') FROM read_csv(${q(tmp)}, header=true, all_varchar=true) r
    JOIN read_parquet(${q(refPath("bin_bbl"))}) x ON x.bin = r.bin GROUP BY ALL`);
  await rm(tmp, { force: true });
  return rows.length;
}

export async function buildBuildings() {
  const store = openStore();
  const d = await Duck.open();
  await d.run(`CREATE TABLE ev (lane VARCHAR, bbl VARCHAR, m INT, c VARCHAR, n BIGINT)`);
  const inputs: Record<string, string> = {};
  // Each input's date on the portal (its pull's meta.json), so the manifest says how old the city's
  // data is, not only when we rebuilt (the freshness check of Nov 30 found 15 inputs with no date).
  const sourceDates: Record<string, string> = {};
  const used: string[] = [];
  const coverage: Record<string, { rows: number; ids: string[] }> = {};
  const add = async (lane: string, id: string, dir: string, keepCat: boolean | readonly string[], sums?: Record<string, string>) => {
    // meta.json is written once every year is in, so a pull that failed halfway counts as no pull.
    const files = (await Bun.file(`${dir}/meta.json`).exists()) ? await csvs(dir) : [];
    const rows = await loadLane(d, lane, files, keepCat, sums);
    if (files.length) {
      inputs[id] = dir.replace(paths.raw(), "raw");
      const meta = Bun.file(`${dir}/meta.json`);
      const at = (await meta.exists()) ? ((await meta.json().catch(() => ({}))) as { rowsUpdatedAt?: number }).rowsUpdatedAt : undefined;
      if (at) sourceDates[id.replace(/-open$/, "")] = new Date(at * 1000).toISOString();
      used.push(...files);
      (coverage[lane] ??= { rows: 0, ids: [] }).ids.push(id);
      coverage[lane].rows += rows;
    }
    log(`buildings: ${lane} from ${id}: ${files.length ? `${rows.toLocaleString()} lot-months` : "not pulled, skipped"}`);
  };
  for (const s of LOT_PULLS) await add(s.key ?? s.lane, s.dir ?? s.id, lotRaw(s.dir ?? s.id), !!s.cat, Object.fromEntries(Object.keys(s.sums ?? {}).map((k) => [k, `n_${k}`])));
  for (const s of LOT_REUSE) await add(s.lane, s.id, paths.raw("points", s.id), s.cats ?? false, s.sums);
  const rsFiles = await loadRentstab(d);
  used.push(...rsFiles);
  const undoubled = await undouble(d);
  if (undoubled) log(`buildings: ${undoubled.toLocaleString()} bill years read twice, put back to the count around them`);
  const rsSpan = await d.one<{ first: number | null; last: number | null; lots: number }>(`SELECT min(y) first, max(y) last, count(DISTINCT bbl)::INT lots FROM rs WHERE u > 0`);
  log(`buildings: rent-stabilized units on ${(rsSpan?.lots ?? 0).toLocaleString()} lots, ${rsSpan?.first ?? "-"} to ${rsSpan?.last ?? "-"}`);

  const facts = await loadFacts(d);
  used.push(facts.file);
  const nAddr = await loadAddresses(d);
  log(`buildings: facts ${facts.asOf ?? "from the rent-map lab (no owners)"}; ${nAddr.toLocaleString()} address points`);
  const set = await digest(used);
  const base = `buildings/${set}/`;

  // Lots: every PLUTO lot, and every BBL with an event (condo units, retired lots) even without facts.
  await d.run(`CREATE TABLE lots AS
    WITH ids AS (SELECT bbl FROM facts UNION SELECT DISTINCT bbl FROM ev UNION SELECT DISTINCT bbl FROM rs),
    aka AS (SELECT bbl, list(a ORDER BY a)[1:6] aka, first(z) z FROM addr GROUP BY bbl)
    SELECT ids.bbl, coalesce(f.a, aka.aka[1]) a, aka.aka, coalesce(f.z, aka.z) z, f.t, f.o, f.u, f.ut, f.y, f.f, f.c, f.lu, f.lon, f.lat,
      f.o IS NOT NULL AND NOT ${sqlNoOwner("f.o")} AND (coalesce(f.u, 0) >= 3 OR (coalesce(f.u, 0) = 0 AND coalesce(f.lu, '') NOT IN ('1', ''))
        OR regexp_matches(f.o, '${ORG_RE}')) show_owner
    FROM ids LEFT JOIN facts f USING (bbl) LEFT JOIN aka USING (bbl)`);
  // A lot with no tract (condo units, new lots) takes its block's most common tract.
  await d.run(`UPDATE lots SET t = b.t FROM (SELECT substr(bbl, 1, 6) blk, mode(t) t FROM lots WHERE t IS NOT NULL GROUP BY 1) b
    WHERE lots.t IS NULL AND substr(lots.bbl, 1, 6) = b.blk`);
  await d.run(`CREATE TABLE lanes AS
    WITH g AS (
      SELECT bbl, lane k, m, sum(n)::BIGINT n FROM ev GROUP BY ALL
      UNION ALL SELECT bbl, lane || ':' || c, m, sum(n)::BIGINT FROM ev WHERE c IS NOT NULL AND c <> '' GROUP BY ALL
    )
    SELECT bbl, k, flatten(list([m, n] ORDER BY m)) packed FROM g GROUP BY bbl, k`);
  await d.run(`CREATE TABLE lotjson AS
    WITH e AS (SELECT bbl, json_group_object(k, packed) e FROM lanes GROUP BY bbl),
    r AS (SELECT bbl, flatten(list([y, u] ORDER BY y)) rs FROM rs GROUP BY bbl HAVING max(u) > 0)
    SELECT l.bbl, substr(l.bbl, 1, 6) blk, l.o, l.show_owner, json_object(
      'a', l.a, 'aka', CASE WHEN len(l.aka) > 1 THEN l.aka END, 'z', l.z, 't', l.t,
      'o', CASE WHEN l.show_owner THEN l.o END, 'oh', CASE WHEN NOT l.show_owner AND l.o IS NOT NULL AND NOT ${sqlNoOwner("l.o")} THEN 'small' END,
      'u', l.u, 'ut', l.ut, 'y', l.y, 'f', l.f, 'c', l.c, 'lu', l.lu, 'lon', round(l.lon, 6), 'lat', round(l.lat, 6),
      'e', coalesce(e.e, '{}'::JSON), 'rs', r.rs) j
    FROM lots l LEFT JOIN e USING (bbl) LEFT JOIN r USING (bbl)`);

  await writeLotWarehouse(d);

  const done = `${base}done.json`;
  if (await store.exists(PUB + done)) log(`buildings: set ${set} already written`);
  else {
    // Block files, a few hundred blocks at a time: with 311 the lot JSON runs to gigabytes, so it
    // never all sits in memory at once. Rows are sorted by BBL so each range scan is cheap.
    await d.run(`CREATE TABLE lotsorted AS SELECT blk, bbl, j::VARCHAR j FROM lotjson ORDER BY bbl`);
    await d.run(`DROP TABLE lotjson`);
    const prefixes = (await d.all<{ p: string }>(`SELECT DISTINCT substr(bbl, 1, 3) p FROM lotsorted ORDER BY p`)).map((r) => r.p);
    let bytes = 0, nBlocks = 0;
    for (const p of prefixes) {
      const blocks = await d.all<{ blk: string; body: string }>(`SELECT blk, '{"v":${BUILDINGS_FORMAT},"lots":{' || string_agg('"' || bbl || '":' || j, ',' ORDER BY bbl) || '}}' body
        FROM lotsorted WHERE bbl >= '${p}0000000' AND bbl <= '${p}9999999' GROUP BY blk`);
      await Promise.all(Array.from({ length: 16 }, async (_, w) => {
        for (let i = w; i < blocks.length; i += 16) {
          const body = dropNulls(blocks[i]!.body);
          bytes += body.length;
          await store.put(`${PUB}${base}lots/${blocks[i]!.blk}.json`, body, "application/json");
        }
      }));
      nBlocks += blocks.length;
      log(`buildings: ${nBlocks.toLocaleString()} blocks written (through ${p})`);
    }
    log(`buildings: ${nBlocks.toLocaleString()} block files, ${(bytes / 1e6).toFixed(0)} MB`);

    // Owner portfolios, sharded by key.
    if (facts.owners) {
      const owners = await d.all<{ o: string; n: number; units: number; lots: string }>(`
        SELECT o, count(*)::INT n, sum(coalesce(u, 0))::INT units,
          to_json(list([bbl, a, u::VARCHAR] ORDER BY coalesce(u, 0) DESC, bbl)[1:${OWNER_CAP}])::VARCHAR lots
        FROM lots WHERE show_owner GROUP BY o`);
      const shards = new Map<string, OwnerFile>();
      for (const r of owners) {
        const k = ownerKey(r.o);
        const sh = ownerShard(k);
        const file = shards.get(sh) ?? {};
        const lots = (JSON.parse(r.lots) as [string, string | null, string | null][]).map(([b, a, u]) => [b, a, u == null ? null : Number(u)] as [string, string | null, number | null]);
        const prev = file[k];
        file[k] = prev ? { name: prev.name, n: prev.n + r.n, units: prev.units + r.units, lots: [...prev.lots, ...lots].slice(0, OWNER_CAP) } : { name: r.o, n: r.n, units: r.units, lots };
        shards.set(sh, file);
      }
      await pool([...shards], ([sh, file]) => store.put(`${PUB}${base}owners/${sh}.json`, JSON.stringify(file), "application/json"));
      log(`buildings: ${owners.length.toLocaleString()} owners in ${shards.size} shards`);
    }

    // The busiest lots per tract and ZIP (housing code activity in the last 36 months).
    const since = monthIndex(new Date().getFullYear(), new Date().getMonth() + 1) - 35;
    for (const [kind, col] of [["tract", "t"], ["zip", "z"]] as const) {
      const rows = await d.all<{ g: string; body: string }>(`
        WITH act AS (SELECT bbl, sum(n) FILTER (WHERE lane = 'hpdviol')::INT hpd, sum(n)::INT allv FROM ev WHERE m >= ${since} AND lane NOT LIKE '%.%' GROUP BY bbl),
        r AS (SELECT l.${col} g, l.bbl, l.a, l.u, coalesce(act.hpd, 0) hpd, coalesce(act.allv, 0) allv,
          row_number() OVER (PARTITION BY l.${col} ORDER BY coalesce(act.hpd, 0) DESC, coalesce(act.allv, 0) DESC, l.bbl) rk FROM lots l LEFT JOIN act USING (bbl) WHERE l.${col} IS NOT NULL)
        SELECT g, json_object('lots', count(*), 'units', sum(coalesce(u, 0)),
          'top', list([bbl, a, u::VARCHAR, hpd::VARCHAR, allv::VARCHAR] ORDER BY rk) FILTER (WHERE rk <= ${PLACE_TOP} AND allv > 0))::VARCHAR body FROM r GROUP BY g`);
      await pool(rows, async (r) => {
        const o = JSON.parse(r.body) as { lots: number; units: number; top: (string | null)[][] | null };
        const top = (o.top ?? []).map(([b, a, u, h, x]) => [b, a, u == null ? null : Number(u), Number(h), Number(x)]);
        await store.put(`${PUB}${base}places/${kind}/${r.g}.json`, JSON.stringify({ lots: o.lots, units: o.units, top }), "application/json");
      });
      log(`buildings: ${rows.length.toLocaleString()} ${kind} files`);
    }
    // The city's lots with the most open HPD violations, and the most per home among lots with at least
    // CITY_MIN_UNITS homes: one small file, so a citywide question reads one file instead of every tract's.
    const city = await d.all<CityLot>(`
      WITH o AS (SELECT bbl, sum(n)::INT open, (sum(n) FILTER (WHERE c = 'C'))::INT c FROM ev WHERE lane = 'hpdviol.open' GROUP BY bbl),
      h AS (SELECT bbl, sum(n)::INT hpd FROM ev WHERE lane = 'hpdviol' AND m >= ${since} GROUP BY bbl)
      SELECT l.bbl, l.a, l.u, o.open, coalesce(o.c, 0) c, coalesce(h.hpd, 0) hpd FROM o JOIN lots l USING (bbl) LEFT JOIN h USING (bbl)`);
    // And the lots that lost the most stabilized units between the first and last bill years.
    const stab = rsSpan?.lots ? await d.all<StabLot>(`SELECT l.bbl, l.a, f.u::INT first, z.u::INT last FROM lots l
      JOIN rs f ON f.bbl = l.bbl AND f.y = ${rsSpan.first} JOIN rs z ON z.bbl = l.bbl AND z.y = ${rsSpan.last} WHERE f.u > z.u`) : [];
    if (city.length || stab.length) {
      await store.put(`${PUB}${base}places/city.json`, JSON.stringify({ ...cityTop(city),
        ...(stab.length ? { stabYears: [rsSpan!.first, rsSpan!.last], stabLost: stabLost(stab.map((r) => ({ ...r, first: Number(r.first), last: Number(r.last) }))) } : {}) }), "application/json");
      log(`buildings: city top lists from ${city.length.toLocaleString()} lots with open violations, ${stab.length.toLocaleString()} that lost stabilized units`);
    }
    await store.put(PUB + done, JSON.stringify({ set, at: new Date().toISOString() }));
  }

  // Buildings like each one, citywide (QA-126): written beside the set whether or not the block files
  // were, since it is small and a new calendar year changes it.
  const thisYear = new Date().getFullYear();
  const peers = `${base}peers/${thisYear}.json`;
  if (!(await store.exists(PUB + peers))) {
    const years = [thisYear - 2, thisYear - 1, thisYear];
    const band = `CASE ${[...BANDS].reverse().map((b) => `WHEN l.u >= ${b} THEN ${b}`).join(" ")} END`;
    const groups = await d.all<PeerGroupRow>(`SELECT substr(l.bbl, 1, 1) boro, ${band}::INT band, count(*)::INT lots, sum(l.u)::INT homes
      FROM lots l WHERE coalesce(l.u, 0) >= ${BANDS[0]} GROUP BY ALL`);
    const counts = await d.all<PeerCountRow>(`SELECT substr(l.bbl, 1, 1) boro, ${band}::INT band, e.lane, (2000 + e.m // 12)::INT y, sum(e.n)::INT n
      FROM ev e JOIN lots l USING (bbl) WHERE coalesce(l.u, 0) >= ${BANDS[0]} AND e.lane IN (${PEER_LANES.map(q).join(",")})
        AND e.m >= ${monthIndex(years[0]!, 1)} GROUP BY ALL`);
    await store.put(PUB + peers, JSON.stringify(peerFile(groups, counts, years)), "application/json");
    log(`buildings: peers file from ${groups.reduce((a, g) => a + g.lots, 0).toLocaleString()} lots in ${groups.length} borough size bands`);
  }

  // The nearby grid (buildings/nearby.ts): rental buildings by cell, for the home report's "Better
  // nearby". Small, and written beside the set like the peers file, so a later build adds it.
  const nearby = `${base}nearby/${thisYear}/`;
  if (!(await store.exists(`${PUB}${nearby}done.json`))) {
    const since36 = monthIndex(new Date().getFullYear(), new Date().getMonth() + 1) - 35;
    const rows = await d.all<NearbyLot>(`
      WITH h AS (SELECT bbl, sum(n)::INT hpd FROM ev WHERE lane = 'hpdviol' AND m >= ${since36} GROUP BY bbl),
      o AS (SELECT bbl, (sum(n) FILTER (WHERE c = 'C'))::INT c FROM ev WHERE lane = 'hpdviol.open' GROUP BY bbl),
      r AS (SELECT bbl, sum(n)::INT rats FROM ev WHERE lane = 'rodent' AND c LIKE 'FAILED FOR RAT ACTIVITY%' AND m >= ${since36} GROUP BY bbl),
      s AS (SELECT bbl, arg_max(u, y)::INT rs FROM rs GROUP BY bbl)
      SELECT l.bbl, l.a, l.lon, l.lat, l.u::INT u, s.rs, h.hpd, o.c, r.rats, l.y::INT y FROM lots l
        LEFT JOIN h USING (bbl) LEFT JOIN o USING (bbl) LEFT JOIN r USING (bbl) LEFT JOIN s USING (bbl)
      WHERE coalesce(l.u, 0) >= ${NEARBY_MIN_HOMES} AND l.lon IS NOT NULL AND l.lat IS NOT NULL`);
    const cells = nearbyCells(rows.map((r) => ({ ...r, lon: Number(r.lon), lat: Number(r.lat) })));
    await pool([...cells], ([k, list]) => store.put(`${PUB}${nearby}${k}.json`, JSON.stringify({ v: 1, b: list }), "application/json"));
    await store.put(`${PUB}${nearby}done.json`, JSON.stringify({ at: new Date().toISOString(), cells: cells.size }));
    log(`buildings: nearby grid, ${rows.length.toLocaleString()} rental buildings in ${cells.size.toLocaleString()} cells`);
  }

  // Sitemap shards for the building pages: every lot with an address, 45,000 to a file (a sitemap
  // holds at most 50,000 URLs). The web Worker turns each list into /sitemaps/buildings-N.xml.
  // Homes first, then by how much the city has recorded there, so the first shards are the pages people
  // look up (and Search Console's per-sitemap counts read as a priority list); each line carries the
  // month of the lot's newest record as its last-changed date.
  // The folder names its line format, so a rebuild of the same inputs (the same set) still writes
  // shards in a new format instead of keeping the old ones: v2 is "bbl<TAB>YYYY-MM-01", homes first.
  const sitemap = `${base}sitemap-v2/`;
  if (!(await store.exists(`${PUB}${sitemap}index.json`))) {
    const rows = await d.all<SitemapRow>(`WITH e AS (SELECT bbl, max(m)::INT last, sum(n)::BIGINT n FROM ev GROUP BY bbl)
      SELECT l.bbl, e.last FROM lots l LEFT JOIN e USING (bbl) WHERE l.a IS NOT NULL
      ORDER BY coalesce(l.u, 0) >= 3 DESC, coalesce(l.u, 0) > 0 DESC, coalesce(e.n, 0) DESC, l.bbl`);
    const shards: string[] = [];
    for (let i = 0; i < rows.length; i += SITEMAP_SHARD) {
      const name = `${shards.length + 1}.txt`;
      await store.put(`${PUB}${sitemap}${name}`, sitemapLines(rows.slice(i, i + SITEMAP_SHARD)), "text/plain");
      shards.push(name);
    }
    await store.put(`${PUB}${sitemap}index.json`, JSON.stringify({ v: 1, shards, lots: rows.length }), "application/json");
    log(`buildings: ${rows.length.toLocaleString()} lots in ${shards.length} sitemap shards`);
  }

  const streets = await writeTractStreets(d, store, base);

  // What each lane covers, for captions: first and last month with any count.
  const span = await d.all<{ lane: string; first: number; last: number; lots: number }>(`SELECT lane, min(m) first, max(m) last, count(DISTINCT bbl)::INT lots FROM ev GROUP BY lane`);
  const counts = await d.one<{ lots: number; withEvents: number; owners: number }>(`SELECT count(*)::INT lots,
    (SELECT count(DISTINCT bbl)::INT FROM ev) withEvents, count(DISTINCT o) FILTER (WHERE show_owner)::INT owners FROM lots`);
  const lanes = BUILDING_LANES.filter((l) => coverage[l.key]).map((l) => {
    const s = span.find((x) => x.lane === l.key);
    return { key: l.key, sources: coverage[l.key]!.ids, first: s?.first ?? null, last: s?.last ?? null, lots: s?.lots ?? 0 };
  });
  const openMeta = Bun.file(lotRaw("wvxf-dwi5-open", "meta.json"));
  const openAsOf = (await openMeta.exists()) ? ((await openMeta.json()) as { pulledAt: string }).pulledAt : null;
  // Which measures this build has, and the stabilized-unit years, so pages can say what is missing.
  const measures = LANE_MEASURES.filter((x) => span.some((s) => s.lane === x.key)).map((x) => {
    const s = span.find((y) => y.lane === x.key)!;
    return { key: x.key, first: s.first, last: s.last, lots: s.lots, ...(x.key === "hpdviol.open" ? { asOf: openAsOf } : {}) };
  });
  const rentstab = rsSpan?.lots ? { first: rsSpan.first, last: rsSpan.last, lots: rsSpan.lots, sources: RENTSTAB.filter((r) => rsFiles.some((f) => f.endsWith(`/${r.name}.csv`))).map((r) => r.credit) } : null;
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json")) ?? new TextEncoder().encode("{}"))) as { datasets?: Record<string, { manifest: string }> };
  const prev = root.datasets?.buildings;
  // A source that failed to pull is skipped with a line in the log. Published, that would take its
  // records off every building, so a build missing something the live version has stops here.
  const live = prev ? await store.get(PUB + prev.manifest) : undefined;
  const gone = live ? missingFrom((JSON.parse(new TextDecoder().decode(live)) as { headline?: BuildingsHeadline }).headline, { lanes, measures, rentstab }) : [];
  if (gone.length) throw new Error(`buildings: this build has no ${gone.join(", ")}, which the live version has; nothing published`);
  const v = await publishDataset(store, {
    dataset: "buildings",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { ...sourceDates, ...(facts.asOf ? { [PLUTO_FACTS.id]: facts.asOf } : {}) },
    watermark: null,
    inputs,
    years: {},
    breaks: {},
    cubes: {},
    headline: { set, plutoAsOf: facts.asOf, owners: facts.owners, addressPoints: nAddr, ...counts, lanes, measures, rentstab },
    files: { lots: `${base}lots/`, owners: `${base}owners/`, places: `${base}places/`, sitemap, peers, nearby, streets, ...(measures.some((x) => x.key === "hpdviol.open") || rentstab ? { top: `${base}places/city.json` } : {}) },
    changes: {
      kind: "publish",
      summary: prev ? `Building files rebuilt (${(counts?.lots ?? 0).toLocaleString("en-US")} lots)` : `Building pages: ${(counts?.lots ?? 0).toLocaleString("en-US")} tax lots with monthly records`,
      rows: { added: counts?.lots ?? 0, changed: 0, deleted: 0 },
    },
  });
  log(`buildings: set ${set}, ${counts?.lots.toLocaleString()} lots (${counts?.withEvents.toLocaleString()} with records), ${counts?.owners.toLocaleString()} owners shown; ${v}`);
  if (rentstab) await publishRentstab(d, store, rentstab.sources);
  d.close();
}
