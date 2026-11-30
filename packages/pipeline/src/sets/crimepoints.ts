// bun pipeline sets:crimepoints. Where the most serious crimes happened, as dots ("where did the
// murders happen in Bed-Stuy"): every murder NYPD recorded since 2020, at the location NYPD
// publishes for it, which NYPD itself moves to the middle of the block or the nearest intersection.
// Each row keeps the day it began and the kind of place (street, apartment, park). No victim,
// suspect or complaint number is kept, and nothing finer than NYPD's own published point.
// One small citywide file per kind, each row placed in its tract and NTA.
import { paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { pull, str, type Want } from "./projects";

export const COMPLAINTS = { historic: "qgea-i56i", ytd: "5uac-w243" } as const;
/** The kinds drawn as dots, by NYPD's offense name. Few enough rows to draw every one. */
export const KINDS = { murder: "MURDER & NON-NEGL. MANSLAUGHTER" } as const;
export const SINCE = 2020;
export const FIELDS = ["lon", "lat", "day", "tract", "nta", "premise"] as const;
export type CrimePoint = [
  lon: number,
  lat: number,
  day: string,
  tract: string | null,
  nta: string | null,
  premise: string | null,
];

const WANT: Want = {
  day: ["cmplnt_fr_dt"],
  lat: ["latitude"],
  lon: ["longitude"],
  ofns: ["ofns_desc"],
  premise: ["prem_typ_desc"],
};

/** NYPD's premise names in capitals ("RESIDENCE - APT. HOUSE"), as words ("Residence, apartment house"). */
export function premiseOf(v: unknown): string | null {
  const s = str(v).trim();
  if (!s || /^\(null\)$/i.test(s)) return null;
  const w = s
    .toLowerCase()
    .replace(/\s*-\s*/g, ", ")
    .replace(/\bapt\.?/g, "apartment")
    .replace(/\s+/g, " ");
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** A row NYPD placed in the city, on a real day since SINCE; anything else is dropped. */
export function pointOf(
  r: Record<string, unknown>,
): { lon: number; lat: number; day: string; premise: string | null } | null {
  const lon = Number(r.lon);
  const lat = Number(r.lat);
  const day = str(r.day).slice(0, 10);
  if (!(lat >= 40.4 && lat <= 41 && lon >= -74.3 && lon <= -73.6)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number(day.slice(0, 4)) < SINCE) return null;
  return { lon: Math.round(lon * 1e5) / 1e5, lat: Math.round(lat * 1e5) / 1e5, day, premise: premiseOf(r.premise) };
}

export async function buildCrimePoints() {
  const store = openStore();
  const year = new Date().getUTCFullYear();
  const files: Record<string, string> = {};
  const headline: Record<string, number> = {};
  const stamps: Record<string, string> = {};
  const d = await Duck.open();
  await d.spatial();
  for (const [lvl, key] of [
    ["tract", "tract-2020"],
    ["nta", "nta-2020"],
  ] as const)
    await d.run(
      `CREATE TEMP TABLE poly_${lvl} AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", `${key}.geojsons`))})`,
    );
  for (const [kind, ofns] of Object.entries(KINDS)) {
    // The historic file holds the years before this one; the year-to-date file holds this year.
    const parts = await Promise.all([
      pull(
        COMPLAINTS.historic,
        WANT,
        (c) =>
          `${c.ofns} = '${ofns}' AND ${c.day} >= '${SINCE}-01-01T00:00:00' AND ${c.day} < '${year}-01-01T00:00:00'`,
      ),
      pull(COMPLAINTS.ytd, WANT, (c) => `${c.ofns} = '${ofns}' AND ${c.day} >= '${year}-01-01T00:00:00'`),
    ]);
    stamps[COMPLAINTS.historic] = parts[0].stamp;
    stamps[COMPLAINTS.ytd] = parts[1].stamp;
    const points = parts
      .flatMap((p) => p.rows)
      .map(pointOf)
      .filter((p): p is NonNullable<typeof p> => !!p);
    if (!points.length) throw new Error(`crimepoints: no ${kind} rows came back; refusing to publish an empty file`);
    await d.run(
      `CREATE OR REPLACE TEMP TABLE pts AS SELECT * FROM (VALUES ${points.map((p, i) => `(${i}, ${p.lon}, ${p.lat})`).join(",")}) v(i, lon, lat)`,
    );
    const placed = await d.all<{ i: number; tract: string | null; nta: string | null }>(`
      WITH p AS (SELECT i, ST_Point(lon, lat) g FROM pts)
      SELECT p.i, (SELECT any_value(geo_id) FROM poly_tract t WHERE ST_Contains(t.geom, p.g)) tract,
        (SELECT any_value(geo_id) FROM poly_nta t WHERE ST_Contains(t.geom, p.g)) nta FROM p`);
    const at = new Map(placed.map((p) => [Number(p.i), p]));
    const rows: CrimePoint[] = points
      .map((p, i): CrimePoint => [p.lon, p.lat, p.day, at.get(i)?.tract ?? null, at.get(i)?.nta ?? null, p.premise])
      .sort((a, b) => b[2].localeCompare(a[2]));
    const body = JSON.stringify({ v: 1, kind, since: SINCE, fields: FIELDS, rows });
    const rel = `crimepoints/${hash8(new TextEncoder().encode(body))}/${kind}.json`;
    await store.put(`${PUB}${rel}`, body, "application/json");
    files[kind] = rel;
    headline[kind] = rows.length;
    log(
      `crimepoints: ${kind} ${rows.length.toLocaleString()} rows since ${SINCE}, ${rows.filter((r) => !r[4]).length} outside every NTA`,
    );
  }
  d.close();
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as {
    datasets: Record<string, unknown>;
  };
  const v = await publishDataset(store, {
    dataset: "crimepoints",
    refreshed_at: new Date().toISOString(),
    source_updated_at: stamps,
    watermark: null,
    inputs: Object.fromEntries(Object.values(COMPLAINTS).map((id) => [id, `raw/projects/${id}`])),
    years: {},
    breaks: {},
    cubes: {},
    files,
    headline,
    changes: {
      kind: "publish",
      summary: root.datasets.crimepoints
        ? "Murder locations refreshed"
        : `${(headline.murder ?? 0).toLocaleString("en-US")} murders since ${SINCE}, as dots`,
    },
  });
  log(`crimepoints: ${v}`);
}
