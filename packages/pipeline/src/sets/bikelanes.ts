// Bike lanes by place and install year, from DOT's New York City Bike Routes (mzxg-pwib): kilometres
// of current bike route by facility class, by the year each segment was installed, for every tract,
// NTA and ZIP. A segment is placed by its midpoint. One JSON file.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";

export const BIKE_ID = "mzxg-pwib";
/** DOT facility classes, in the order of each row's values. */
export const BIKE_CLASSES = {
  I: "Protected lane or off-street path",
  II: "Painted lane",
  III: "Shared lane or signed route",
  L: "Link",
} as const;
const CLASS_KEYS = Object.keys(BIKE_CLASSES) as (keyof typeof BIKE_CLASSES)[];

/** Rows of [year, km of class I, II, III, L], sorted by year, from (year, class, km) triples. */
export function byYear(rows: { y: number | null; c: string; km: number }[]) {
  const m = new Map<number, number[]>();
  for (const r of rows) {
    const i = CLASS_KEYS.indexOf(r.c as keyof typeof BIKE_CLASSES);
    if (i < 0) continue;
    const y = r.y ?? 0;
    const a = m.get(y) ?? CLASS_KEYS.map(() => 0);
    a[i]! += r.km;
    m.set(y, a);
  }
  return [...m]
    .sort(([a], [b]) => a - b)
    .map(([y, a]) => [y, ...a.map((v) => Math.round(v * 100) / 100)]);
}

export async function buildBikeLanes() {
  const headers: Record<string, string> = config.socrata.appToken
    ? { "X-App-Token": config.socrata.appToken }
    : {};
  const meta = (await (
    await fetch(`${config.socrata.domain}/api/views/${BIKE_ID}.json`, {
      headers,
    })
  ).json()) as { rowsUpdatedAt: number };
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("socrata", BIKE_ID);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}.geojson`;
  if (!(await Bun.file(file).exists())) {
    const res = await fetch(
      `${config.socrata.domain}/resource/${BIKE_ID}.geojson?$limit=200000`,
      { headers, signal: AbortSignal.timeout(600_000) },
    );
    if (!res.ok) throw new Error(`${BIKE_ID}: HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(
      `${file}.sha256`,
      createHash("sha256").update(body).digest("hex") + "\n",
    );
  }
  const d = await Duck.open();
  await d.spatial();
  // Current segments only; a segment's class is its facility class, length in metres from State Plane feet.
  await d.run(`CREATE TEMP TABLE seg AS SELECT facilitycl c, year(TRY_CAST(instdate AS TIMESTAMP)) y,
      ST_Length(ST_Transform(geom, 'EPSG:4326', 'EPSG:2263', always_xy := true)) * 0.3048 / 1000 km,
      ST_PointOnSurface(geom) mid
    FROM ST_Read(${q(file)}) WHERE geom IS NOT NULL AND coalesce(status, 'Current') = 'Current' AND ret_date IS NULL`);
  const levels = {
    tract: "tract-2020",
    nta: "nta-2020",
    zip: "zip-2020",
  } as const;
  const out: Record<string, Record<string, number[][]>> = {};
  for (const [lvl, key] of Object.entries(levels)) {
    await d.run(
      `CREATE OR REPLACE TEMP TABLE poly AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", `${key}.geojsons`))})`,
    );
    const rows = await d.all<{
      id: string;
      y: number | null;
      c: string;
      km: number;
    }>(
      `SELECT p.geo_id id, s.y, s.c, sum(s.km) km FROM seg s JOIN poly p ON ST_Contains(p.geom, s.mid) GROUP BY ALL`,
    );
    const by = new Map<string, typeof rows>();
    for (const r of rows) by.set(r.id, [...(by.get(r.id) ?? []), r]);
    out[lvl] = Object.fromEntries([...by].map(([id, rs]) => [id, byYear(rs)]));
  }
  const city = byYear(
    await d.all<{ y: number | null; c: string; km: number }>(
      `SELECT y, c, sum(km) km FROM seg GROUP BY ALL`,
    ),
  );
  d.close();
  const set = {
    v: 1,
    as_of: { [BIKE_ID]: stamp },
    classes: BIKE_CLASSES,
    /** Each place: [[install year (0 = unknown), km of I, II, III, L], ...]; current routes only. */
    ...out,
    city: { nyc: city },
  };
  const store = openStore();
  const rel = await putHashed(
    store,
    "sets",
    "bikelanes",
    "json",
    JSON.stringify(set),
  );
  const total = city.reduce(
    (a, r) => a + r.slice(1).reduce((x, v) => x + v, 0),
    0,
  );
  const root = JSON.parse(
    new TextDecoder().decode((await store.get(PUB + "manifest.json"))!),
  ) as { datasets: Record<string, unknown> };
  const v = await publishDataset(store, {
    dataset: "bikelanes",
    refreshed_at: new Date().toISOString(),
    source_updated_at: set.as_of,
    watermark: null,
    inputs: { [BIKE_ID]: file.replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: rel },
    headline: {
      km: Math.round(total),
      protected_km: Math.round(city.reduce((a, r) => a + r[1]!, 0)),
    },
    changes: {
      kind: "publish",
      summary: root.datasets.bikelanes
        ? "Bike lanes refreshed"
        : `${Math.round(total).toLocaleString("en-US")} km of bike routes by install year`,
    },
  });
  log(`bikelanes: ${Math.round(total)} km current; ${v}`);
}
