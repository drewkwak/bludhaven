// Neighborhood environment: the NYC Community Air Survey's pollutant levels by community district
// (DOHMH's Air Quality dataset) and DOHMH's Heat Vulnerability Index by ZIP. One small JSON file.
//
// Air is published by community district (CD), not by tract or NTA. 2020 NTAs nest in community
// district tabulation areas, so each NTA (and each tract, through its NTA) takes its CD's value:
// NTA "BK0101" is in Brooklyn CD 1 (CD id 301). NTAs in joint interest areas (parks, airports,
// numbered 2 above the borough's districts) have no CD and no value.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";

export const AIR_ID = "c3uy-2p5r";
export const HVI_ID = "4mhf-duep";

/** Published key -> [DOHMH indicator name, measure, unit]. */
export const AIR_MEASURES = {
  pm25: ["Fine particles (PM 2.5)", "Annual mean", "µg/m³"],
  no2: ["Nitrogen dioxide (NO2)", "Annual mean", "ppb"],
  o3: ["Ozone (O3)", "Summer mean", "ppb"],
} as const;

const BORO: Record<string, number> = { MN: 1, BX: 2, BK: 3, QN: 4, SI: 5 };
/** Community districts per borough (higher numbers are joint interest areas). */
const CDS: Record<number, number> = { 1: 12, 2: 12, 3: 18, 4: 14, 5: 3 };

/** The community district id (e.g. 301) an NTA code ("BK0101") falls in, or null. */
export function cdOfNta(nta: string) {
  const m = nta.match(/^(MN|BX|BK|QN|SI)(\d\d)\d\d$/);
  if (!m) return null;
  const b = BORO[m[1]!]!,
    n = Number(m[2]);
  return n >= 1 && n <= CDS[b]! ? String(b * 100 + n) : null;
}

/** "2022" -> 2022; a multi-year period ("2015-2017") is left out of the yearly series. */
export const yearOf = (period: string) =>
  /^\d{4}$/.test(period.trim()) ? Number(period) : null;

async function pull(id: string, params: Record<string, string>) {
  const headers: Record<string, string> = config.socrata.appToken
    ? { "X-App-Token": config.socrata.appToken }
    : {};
  const meta = (await (
    await fetch(`${config.socrata.domain}/api/views/${id}.json`, { headers })
  ).json()) as { rowsUpdatedAt: number };
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("socrata", id);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}.csv`;
  if (!(await Bun.file(file).exists())) {
    const u = new URL(`${config.socrata.domain}/resource/${id}.csv`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const res = await fetch(u, {
      headers,
      signal: AbortSignal.timeout(300_000),
    });
    if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(
      `${file}.sha256`,
      createHash("sha256").update(body).digest("hex") + "\n",
    );
  }
  return { file, stamp };
}

export async function buildEnvironment() {
  const air = await pull(AIR_ID, { $limit: "200000" });
  const hvi = await pull(HVI_ID, { $limit: "10000" });
  const store = openStore();
  const J = (b: Uint8Array | undefined) =>
    JSON.parse(new TextDecoder().decode(b!));
  const root = J(await store.get(PUB + "manifest.json"));
  const geo = J(await store.get(PUB + root.datasets.geo.manifest));
  const ntaIds = J(await store.get(PUB + geo.ids["nta-2020"])) as string[];
  const zipIds = new Set(
    J(await store.get(PUB + geo.ids["zip-2020"])) as string[],
  );

  const d = await Duck.open();
  await d.run(`CREATE TEMP TABLE a AS SELECT name, measure, geo_type_name gt, geo_join_id gid, geo_place_name place, time_period p, TRY_CAST(data_value AS DOUBLE) v
    FROM read_csv(${q(air.file)}, header = true, all_varchar = true)`);
  const series: Record<
    string,
    Record<string, Record<string, [number, number][]>>
  > = {};
  const places: Record<string, string> = {};
  for (const [key, [name, measure]] of Object.entries(AIR_MEASURES)) {
    const rows = await d.all<{
      gt: string;
      gid: string;
      place: string;
      p: string;
      v: number | null;
    }>(`SELECT gt, gid, place, p, v FROM a
      WHERE name = ${q(name)} AND measure = ${q(measure)} AND gt IN ('CD', 'Borough', 'Citywide') AND v IS NOT NULL ORDER BY gt, gid, p`);
    const out: Record<string, Record<string, [number, number][]>> = {
      cd: {},
      borough: {},
      city: {},
    };
    for (const r of rows) {
      const y = yearOf(r.p);
      if (y === null) continue;
      const level =
        r.gt === "CD" ? "cd" : r.gt === "Borough" ? "borough" : "city";
      const id = level === "city" ? "nyc" : r.gid;
      if (level === "cd") places[id] = r.place;
      (out[level]![id] ??= []).push([y, Math.round(r.v! * 100) / 100]);
    }
    series[key] = out;
  }
  const hviRows = await d.all<{ z: string; h: number }>(
    `SELECT trim(zcta20) z, TRY_CAST(hvi AS INT) h FROM read_csv(${q(hvi.file)}, header = true, all_varchar = true)`,
  );
  d.close();

  const ntaCd = Object.fromEntries(
    ntaIds.map((n) => [n, cdOfNta(n)]).filter(([, c]) => c && places[c]),
  );
  const set = {
    v: 1,
    as_of: { [AIR_ID]: air.stamp, [HVI_ID]: hvi.stamp },
    /** Measure key -> [indicator, measure, unit]. */
    measures: AIR_MEASURES,
    /** Measure key -> { cd | borough | city: { id: [[year, value], ...] } }. Borough ids are 1–5. */
    air: series,
    /** Community district id -> DOHMH's name for it. */
    cd_names: places,
    /** NTA id -> community district id; tracts take their NTA's. */
    nta_cd: ntaCd,
    /** ZIP -> Heat Vulnerability Index, 1 (least vulnerable) to 5 (most). */
    hvi: Object.fromEntries(
      hviRows.filter((r) => zipIds.has(r.z) && r.h).map((r) => [r.z, r.h]),
    ),
  };
  const rel = await putHashed(
    store,
    "sets",
    "environment",
    "json",
    JSON.stringify(set),
  );
  const latest = (k: string) =>
    Math.max(
      ...Object.values(series[k]?.city ?? {})
        .flat()
        .map((x) => x[0]),
    );
  const v = await publishDataset(store, {
    dataset: "environment",
    refreshed_at: new Date().toISOString(),
    source_updated_at: set.as_of,
    watermark: null,
    inputs: {
      [AIR_ID]: air.file.replace(paths.raw(), "raw"),
      [HVI_ID]: hvi.file.replace(paths.raw(), "raw"),
    },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: rel },
    headline: {
      districts: Object.keys(places).length,
      ntas: Object.keys(ntaCd).length,
      zips: Object.keys(set.hvi).length,
      pm25_latest: latest("pm25"),
    },
    changes: {
      kind: "publish",
      summary: root.datasets.environment
        ? "Air quality and heat vulnerability refreshed"
        : "Air quality by community district and heat vulnerability by ZIP",
    },
  });
  log(
    `environment: ${Object.keys(places).length} districts, ${Object.keys(ntaCd).length} NTAs mapped, ${Object.keys(set.hvi).length} ZIPs with an HVI; ${v}`,
  );
}
