// NYPD by precinct: complaints, arrests and shootings counted by the precinct NYPD records (not by
// where a point falls), by year and law category, plus each 2020 tract's precinct so tract
// denominators (ACS population) can be summed to a precinct. One small JSON file.
import { mkdir } from "node:fs/promises";
import { config, paths } from "../config";
import { q, withSpatial } from "../duck";
import { getJson, pullSocrataFile } from "../io/fetch";
import { log } from "../log";
import { openStore, publishSet, putHashed, readPubJson } from "../publish/publish";

export const PRECINCTS_ID = "y76i-bdw7";
export const HATE_ID = "bqiq-cu78";

interface Part {
  id: string; pct: string; date: string; cat: string | null; from: number; to?: number; rolling?: boolean;
  /** The category's short key from its raw text; law categories (LAW_CAT) without it. */
  key?: (raw: string) => string;
}
/**
 * A hate crime's bias motive to a short key: "ANTI-ASIAN" -> "asian", "ANTI-MALE HOMOSEXUAL (GAY)"
 * -> "male-homosexual-gay". Counts only, by precinct and year: NYPD's file names no victim or suspect.
 */
export const biasKey = (raw: string) =>
  raw.trim().toLowerCase().replace(/^anti[\s-]+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "other";
/** Each key's words as NYPD writes them, for the panels ("Anti-Asian"). */
export const CAT_LABELS: Record<string, Record<string, string>> = {};
/**
 * Each measure's sources. A year both parts hold (NYPD's yearly file catches up months after the
 * year-to-date one moves on, Part.rolling) is counted from the part with more records for it.
 */
export const PRECINCT_MEASURES: Record<string, Part[]> = {
  complaints: [{ id: "qgea-i56i", pct: "addr_pct_cd", date: "cmplnt_fr_dt", cat: "law_cat_cd", from: 2006 }, { id: "5uac-w243", pct: "addr_pct_cd", date: "cmplnt_fr_dt", cat: "law_cat_cd", from: 2026, rolling: true }],
  arrests: [{ id: "8h9b-rp9u", pct: "arrest_precinct", date: "arrest_date", cat: "law_cat_cd", from: 2006 }, { id: "uip8-fykc", pct: "arrest_precinct", date: "arrest_date", cat: "law_cat_cd", from: 2026, rolling: true }],
  shootings: [{ id: "5ucz-vwe8", pct: "precinct", date: "occur_date", cat: null, from: 2006 }],
  // NYPD Hate Crimes: confirmed hate crime complaints by bias motive, since 2019.
  hate: [{ id: HATE_ID, pct: "complaint_precinct_code", date: "record_create_date", cat: "bias_motive_description", from: 2019, key: biasKey }],
};
/** Law categories as both datasets spell them, to one short key. */
export const LAW_CAT: Record<string, string> = { FELONY: "F", F: "F", MISDEMEANOR: "M", M: "M", VIOLATION: "V", V: "V", I: "I" };

export const precinctQuery = (p: Part, year: number) => ({
  $select: [`${p.pct} as p`, ...(p.cat ? [`${p.cat} as c`] : []), "count(*) as n"].join(", "),
  $where: `${p.date} >= '${year}-01-01T00:00:00' and ${p.date} < '${year + 1}-01-01T00:00:00'`,
  $group: p.cat ? "p, c" : "p",
  $limit: "50000",
});

/** "ANTI-ASIAN" -> "Anti-Asian". */
const titleOf = (raw: string) => raw.trim().toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

type Rows = { p?: string; c?: string; n: string }[];
const total = (rows: Rows) => rows.reduce((a, r) => a + Number(r.n), 0);

/** Yearly counts by precinct, cached per source and year; past years are pulled once. */
async function pullCounts(key: string, parts: Part[]) {
  const thisYear = new Date().getFullYear();
  const out: Record<string, Record<string, Record<string, number> | number>> = {};
  for (let y = Math.min(...parts.map((p) => p.from)); y <= thisYear; y++) {
    const holding = parts.filter((x) => y >= x.from && y <= (x.to ?? thisYear));
    if (!holding.length) continue;
    const dir = paths.raw("precincts", key);
    await mkdir(dir, { recursive: true });
    const pulled: { p: Part; rows: Rows }[] = [];
    for (const p of holding) {
      const file = `${dir}/${p.id}-${y}.json`;
      const cached: Rows | undefined = (await Bun.file(file).exists()) ? await Bun.file(file).json() : undefined;
      if (cached && y < thisYear - 1) { pulled.push({ p, rows: cached }); continue; }
      const u = new URL(`${config.socrata.domain}/resource/${p.id}.json`);
      for (const [k, v] of Object.entries(precinctQuery(p, y))) u.searchParams.set(k, v);
      let rows: Rows = await getJson(u);
      // A year-to-date file empties last year when the new one starts: keep what was pulled before.
      if (p.rolling && cached && y < thisYear && total(rows) < total(cached) / 2) rows = cached;
      else await Bun.write(file, JSON.stringify(rows));
      pulled.push({ p, rows });
    }
    const { p, rows } = pulled.reduce((a, b) => (total(b.rows) > total(a.rows) ? b : a));
    for (const r of rows) {
      const pct = String(Number(r.p));
      if (!r.p || pct === "NaN") continue;
      const byYear = (out[pct] ??= {});
      if (p.cat) {
        const c = p.key ? p.key(r.c ?? "") : LAW_CAT[(r.c ?? "").trim().toUpperCase()] ?? "other";
        if (p.key && r.c) (CAT_LABELS[key] ??= {})[c] ??= titleOf(r.c);
        const cell = ((byYear[y] as Record<string, number>) ??= {});
        cell[c] = (cell[c] ?? 0) + Number(r.n);
      } else byYear[y] = ((byYear[y] as number) ?? 0) + Number(r.n);
    }
  }
  return out;
}

export async function buildPrecincts() {
  const { file: shapes, stamp } = await pullSocrataFile(PRECINCTS_ID, "geojson", { $limit: "1000" });
  const counts = Object.fromEntries(await Promise.all(Object.entries(PRECINCT_MEASURES).map(async ([k, parts]) => [k, await pullCounts(k, parts)] as const)));

  const { places, tracts } = await withSpatial(async (d) => {
    await d.run(`CREATE TEMP TABLE pct AS SELECT CAST(TRY_CAST(precinct AS DOUBLE) AS INT)::VARCHAR id, ST_MakeValid(geom) geom FROM ST_Read(${q(shapes)}) WHERE geom IS NOT NULL`);
    const places = await d.all<{ id: string; lon: number; lat: number; a: number; b: number; c: number; e: number }>(`
      SELECT id, round(ST_X(ST_PointOnSurface(geom)), 5) lon, round(ST_Y(ST_PointOnSurface(geom)), 5) lat,
        round(ST_XMin(geom), 5) a, round(ST_YMin(geom), 5) b, round(ST_XMax(geom), 5) c, round(ST_YMax(geom), 5) e FROM pct ORDER BY TRY_CAST(id AS INT)`);
    const tracts = await d.all<{ t: string; p: string }>(`
      WITH t AS (SELECT geo_id, ST_PointOnSurface(geom) pt FROM ST_Read(${q(paths.work("tiles", "tract-2020.geojsons"))}))
      SELECT t.geo_id t, any_value(p.id) p FROM t JOIN pct p ON ST_Contains(p.geom, t.pt) GROUP BY 1`);
    return { places, tracts };
  });

  const set = {
    v: 1,
    as_of: { [PRECINCTS_ID]: stamp },
    /** Precinct number -> [lon, lat, [west, south, east, north]]. */
    precincts: Object.fromEntries(places.map((p) => [p.id, [p.lon, p.lat, [p.a, p.b, p.c, p.e]]])),
    /** complaints and arrests: precinct -> year -> { F, M, V, I, other }; shootings: precinct -> year -> count; hate: precinct -> year -> { bias key: count }. */
    counts,
    /** hate: bias key -> NYPD's words ("asian" -> "Anti-Asian"). */
    cat_labels: CAT_LABELS,
    sources: Object.fromEntries(Object.entries(PRECINCT_MEASURES).map(([k, ps]) => [k, ps.map((p) => p.id)])),
    /** 2020 tract GEOID -> precinct, by a point inside the tract. */
    tract_pct: Object.fromEntries(tracts.map((t) => [t.t, t.p])),
  };
  const store = openStore();
  const rel = await putHashed(store, "sets", "precincts", "json", JSON.stringify(set));
  const root = await readPubJson<{ datasets: Record<string, unknown> }>(store, "manifest.json");
  const v = await publishSet(store, {
    dataset: "precincts",
    source_updated_at: set.as_of,
    inputs: { [PRECINCTS_ID]: shapes.replace(paths.raw(), "raw"), counts: paths.raw("precincts").replace(paths.raw(), "raw") },
    files: { set: rel },
    headline: { precincts: places.length, tracts: tracts.length },
    changes: { kind: "publish", summary: root?.datasets.precincts ? "Precinct counts refreshed; hate crimes by bias motive added" : "NYPD complaints, arrests, shootings and hate crimes by precinct" },
  });
  log(`precincts: ${places.length} precincts, ${tracts.length} tracts mapped; ${v}`);
}
