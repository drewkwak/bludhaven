// Denominators: people and homes per place, from the Census Bureau's American Community Survey
// 5-year estimates, so a count (complaints, fires, permits) can become a rate per 1,000 residents
// or per 1,000 homes. Read from the keyless table-based summary files, one pipe-delimited file per
// table, each row a geography with an estimate (E) and a 90% margin of error (M) per line of the table.
//   B01003 total population · B25002 occupancy (housing units, occupied, vacant) · B25003 tenure (owner, renter)
// Tracts and ZCTAs come straight from the files; NTAs are sums of their tracts (2020 tracts nest in
// 2020 NTAs), boroughs are the five counties, and the city is their sum. A sum's margin of error is the
// root of the summed squares, the Census Bureau's approximation for aggregated estimates.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";

export const ACS_YEAR = 2024;
const BASE = `${config.census.summaryFiles}/${ACS_YEAR}/table-based-SF/data/5YRData`;

/** Each published field: [table, line]. Order is the order of the arrays in the set file. */
export const ACS_FIELDS = [
  ["population", "B01003", 1],
  ["housing_units", "B25002", 1],
  ["occupied", "B25002", 2],
  ["vacant", "B25002", 3],
  ["owner_occupied", "B25003", 2],
  ["renter_occupied", "B25003", 3],
] as const;
export type AcsField = (typeof ACS_FIELDS)[number][0];
const TABLES = [...new Set(ACS_FIELDS.map((f) => f[1]))];

/** The five boroughs' counties: Bronx, Kings, New York, Queens, Richmond. */
export const NYC_COUNTIES = ["36005", "36047", "36061", "36081", "36085"];

/** Estimate and margin, or null where the Bureau publishes an annotation (negative sentinel) instead. */
export type Est = [number | null, number | null];

const num = (s: string | undefined) => {
  if (s === undefined || s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/**
 * Parse one table file, keeping the NYC tracts, ZCTAs and counties, as geo key -> [E, M] per line.
 * Keys: "tract:<11-digit GEOID>", "zip:<5-digit ZCTA>", "county:<5-digit FIPS>".
 * keepZip decides which ZCTAs to keep (the city's ZIP layer).
 */
export function parseAcsTable(
  text: string,
  table: string,
  lines: number[],
  keepZip: (z: string) => boolean,
) {
  const out = new Map<string, Est[]>();
  const rows = text.split("\n");
  const head = rows[0]!.trim().split("|");
  const cols = lines.map((l) => {
    const n = String(l).padStart(3, "0");
    const e = head.indexOf(`${table}_E${n}`),
      m = head.indexOf(`${table}_M${n}`);
    if (e < 0 || m < 0) throw new Error(`${table}: no column for line ${l}`);
    return [e, m] as const;
  });
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]!;
    let key: string | null = null;
    if (r.startsWith("1400000US36")) {
      const id = r.slice(9, 20);
      if (NYC_COUNTIES.includes(id.slice(0, 5))) key = `tract:${id}`;
    } else if (r.startsWith("860Z200US")) {
      const z = r.slice(9, 14);
      if (keepZip(z)) key = `zip:${z}`;
    } else if (r.startsWith("0500000US36")) {
      const c = r.slice(9, 14);
      if (NYC_COUNTIES.includes(c)) key = `county:${c}`;
    }
    if (!key) continue;
    const f = r.trim().split("|");
    out.set(
      key,
      cols.map(([e, m]) => [num(f[e]), num(f[m])]),
    );
  }
  return out;
}

/** Sum estimates; the margin is the root of the summed squared margins. A missing estimate makes the sum null. */
export function sumEst(parts: Est[]): Est {
  if (!parts.length || parts.some((p) => p[0] === null)) return [null, null];
  const e = parts.reduce((a, p) => a + p[0]!, 0);
  const m = parts.some((p) => p[1] === null)
    ? null
    : Math.round(Math.sqrt(parts.reduce((a, p) => a + p[1]! ** 2, 0)));
  return [e, m];
}

/** Group rows (key -> one Est per field) into parents, summing each field. */
export function rollUp(
  rows: Map<string, Est[]>,
  parentOf: (key: string) => string | null | undefined,
) {
  const groups = new Map<string, Est[][]>();
  for (const [k, v] of rows) {
    const p = parentOf(k);
    if (!p) continue;
    const g = groups.get(p) ?? [];
    g.push(v);
    groups.set(p, g);
  }
  const out = new Map<string, Est[]>();
  for (const [p, g] of groups)
    out.set(
      p,
      g[0]!.map((_, i) => sumEst(g.map((v) => v[i]!))),
    );
  return out;
}

/** The set file's rows: [E, M, E, M, ...] in ACS_FIELDS order. */
const flat = (v: Est[]) => v.flat();

async function download(table: string) {
  const dir = paths.raw("acs", String(ACS_YEAR));
  await mkdir(dir, { recursive: true });
  const file = `${dir}/acsdt5y${ACS_YEAR}-${table.toLowerCase()}.dat`;
  if (!(await Bun.file(file).exists())) {
    const res = await fetch(
      `${BASE}/acsdt5y${ACS_YEAR}-${table.toLowerCase()}.dat`,
    );
    if (!res.ok) throw new Error(`${table}: HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(
      `${file}.sha256`,
      createHash("sha256").update(body).digest("hex") + "\n",
    );
  }
  return file;
}

export async function buildAcs() {
  const store = openStore();
  const J = (b: Uint8Array | undefined) =>
    JSON.parse(new TextDecoder().decode(b!));
  const root = J(await store.get(PUB + "manifest.json"));
  const geo = J(await store.get(PUB + root.datasets.geo.manifest));
  const zipIds = new Set(
    J(await store.get(PUB + geo.ids["zip-2020"])) as string[],
  );
  const tractIds = new Set(
    J(await store.get(PUB + geo.ids["tract-2020"])) as string[],
  );

  // Merge the tables into key -> one Est per field.
  const rows = new Map<string, Est[]>();
  const inputs: Record<string, string> = {};
  for (const t of TABLES) {
    const file = await download(t);
    inputs[t] = file.replace(paths.raw(), "raw");
    const fields = ACS_FIELDS.filter((f) => f[1] === t);
    const got = parseAcsTable(
      await Bun.file(file).text(),
      t,
      fields.map((f) => f[2]),
      (z) => zipIds.has(z),
    );
    for (const [k, v] of got) {
      const row = rows.get(k) ?? ACS_FIELDS.map((): Est => [null, null]);
      fields.forEach((f, i) => (row[ACS_FIELDS.indexOf(f)] = v[i]!));
      rows.set(k, row);
    }
  }
  const pick = (prefix: string) =>
    new Map(
      [...rows]
        .filter(([k]) => k.startsWith(prefix))
        .map(([k, v]) => [k.slice(prefix.length), v]),
    );
  const tracts = pick("tract:"),
    zips = pick("zip:"),
    counties = pick("county:");

  // Each tract's NTA: the NTA polygon holding a point on the tract's surface.
  const d = await Duck.open();
  await d.spatial();
  const nta = await d.all<{ tract: string; nta: string }>(`
    WITH t AS (SELECT geo_id, ST_PointOnSurface(geom) p FROM ST_Read(${q(paths.work("tiles", "tract-2020.geojsons"))})),
         n AS (SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))}))
    SELECT t.geo_id tract, any_value(n.geo_id) nta FROM t JOIN n ON ST_Contains(n.geom, t.p) GROUP BY 1`);
  d.close();
  const ntaOf = new Map(nta.map((r) => [r.tract, r.nta]));
  const ntas = rollUp(tracts, (k) => ntaOf.get(k));
  const city = rollUp(counties, () => "nyc");

  const missing = [...tractIds].filter((t) => !tracts.has(t));
  if (missing.length > 20)
    throw new Error(
      `ACS: ${missing.length} of ${tractIds.size} tracts missing; wrong file?`,
    );
  const obj = (m: Map<string, Est[]>) =>
    Object.fromEntries(
      [...m]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, flat(v)]),
    );
  const set = {
    name: `American Community Survey ${ACS_YEAR - 4}–${ACS_YEAR} 5-year estimates`,
    vintage: `${ACS_YEAR} 5-year`,
    /** Each row is [estimate, margin of error] for each field in turn; a margin is the 90% interval half-width. */
    fields: ACS_FIELDS.map((f) => f[0]),
    sources: Object.fromEntries(
      ACS_FIELDS.map((f) => [f[0], `${f[1]}_${String(f[2]).padStart(3, "0")}`]),
    ),
    tract: obj(new Map([...tracts].filter(([k]) => tractIds.has(k)))),
    nta: obj(ntas),
    zip: obj(zips),
    borough: obj(counties),
    city: obj(city),
  };
  const setRel = await putHashed(
    store,
    "sets",
    "acs",
    "json",
    JSON.stringify(set),
  );
  const c = city.get("nyc")!;
  const v = await publishDataset(store, {
    dataset: "acs",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { acs: `${ACS_YEAR} 5-year` },
    watermark: null,
    inputs,
    years: {},
    breaks: {},
    cubes: {},
    files: { set: setRel },
    headline: {
      vintage: set.vintage,
      population: c[0]![0],
      housing_units: c[1]![0],
      renter_occupied: c[5]![0],
      tracts: Object.keys(set.tract).length,
      ntas: ntas.size,
      zips: zips.size,
    },
    changes: {
      kind: "publish",
      summary: root.datasets.acs
        ? `ACS ${set.vintage} refreshed`
        : `Population and housing units (ACS ${set.vintage}) for every tract, NTA and ZIP`,
    },
  });
  log(
    `acs: ${set.vintage}, ${Object.keys(set.tract).length} tracts (${missing.length} without a row), ${ntas.size} NTAs, ${zips.size} ZIPs; population ${c[0]![0]?.toLocaleString()}; ${v}`,
  );
}
