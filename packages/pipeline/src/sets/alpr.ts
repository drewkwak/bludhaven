// License-plate readers (ALPR, including Flock Safety's) in New York City, as OpenStreetMap
// contributors have mapped them (surveillance:type=ALPR, much of it by the DeFlock project). The
// city publishes no list of where its readers are, so this is the only map there is, and it is
// community-mapped: incomplete, uneven by neighbourhood, and only as current as its last survey.
// The set says so, and every camera keeps its OpenStreetMap id so a reader can check or fix it.
//
// Licence: OpenStreetMap data is ODbL 1.0. The published file is a derived database, so it is
// open under the same licence and credited "© OpenStreetMap contributors" wherever it is shown.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB, readControl } from "../publish/publish";
import { isDue } from "../publish/recent";
import { within } from "../publish/store";

/** The five boroughs' bounding box (south, west, north, east); points outside the city are dropped after. */
export const NYC_BBOX = [40.49, -74.26, 40.92, -73.7] as const;

/** Who runs a reader, from the operator tag's many spellings. */
export const OPERATORS = [
  "NYC DOT",
  "NYPD",
  "MTA",
  "MTA Bridges and Tunnels",
  "Port Authority",
  "Other public",
  "Private",
  "Not recorded",
] as const;
export type Operator = (typeof OPERATORS)[number];

export function operatorOf(tags: Record<string, string>): Operator {
  const o = (tags.operator ?? "").toLowerCase();
  if (/bridges\s*(and|&)\s*tunnels|\btbta\b/.test(o)) return "MTA Bridges and Tunnels";
  if (/department of transportation|\bnyc ?dot\b|^dot$/.test(o)) return "NYC DOT";
  if (/police department|\bnypd\b/.test(o) && !/county|port authority/.test(o)) return "NYPD";
  if (/metropolitan trans|\bm\.?t\.?a\b/.test(o)) return "MTA";
  if (/port authority|panynj/.test(o)) return "Port Authority";
  if (!o) return tags["operator:type"] === "private" ? "Private" : "Not recorded";
  if (
    tags["operator:type"] === "public" ||
    tags["operator:type"] === "government" ||
    /police|county|city of|state/.test(o)
  )
    return "Other public";
  return "Private";
}

/** The maker, with Ekin's spellings merged. */
export function makerOf(tags: Record<string, string>) {
  const m = (tags.manufacturer ?? tags.brand ?? "").trim();
  if (!m) return "Not recorded";
  if (/^ekin/i.test(m)) return "Ekin";
  if (/^flock/i.test(m)) return "Flock Safety";
  if (/^mav/i.test(m)) return "MAV";
  return m;
}

/** A direction tag as degrees, or null: "120", "NE", "90;270" (first one). */
export function directionOf(tags: Record<string, string>) {
  const raw = (tags["camera:direction"] ?? tags.direction ?? "").split(/[;,]/)[0]!.trim().toUpperCase();
  if (!raw) return null;
  const compass = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const i = compass.indexOf(raw);
  if (i >= 0) return i * 22.5;
  const n = Number(raw);
  return Number.isFinite(n) ? ((Math.round(n) % 360) + 360) % 360 : null;
}

interface OsmNode {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  timestamp?: string;
  tags?: Record<string, string>;
}

/** One camera row: [lon, lat, direction or null, operator index, maker index, OSM id, last edit day]. */
export function cameraRow(n: OsmNode, makers: string[]) {
  const lat = n.lat ?? n.center?.lat;
  const lon = n.lon ?? n.center?.lon;
  if (lat == null || lon == null || !n.tags) return null;
  const maker = makerOf(n.tags);
  if (!makers.includes(maker)) makers.push(maker);
  return [
    Math.round(lon * 1e6) / 1e6,
    Math.round(lat * 1e6) / 1e6,
    directionOf(n.tags),
    OPERATORS.indexOf(operatorOf(n.tags)),
    makers.indexOf(maker),
    `${n.type[0]}${n.id}`,
    n.timestamp?.slice(0, 10) ?? null,
  ] as const;
}

/** How old the published set may be before a pull that can't get through fails the run. */
const KEEP_DAYS = 30;
const TRIES = 4;

/** Overpass's answer, or in words why it gave none: busy (429, a 5xx) or unreachable. A refused query throws. */
export async function askOverpass(query: string, wait: (ms: number) => Promise<void> = Bun.sleep): Promise<Uint8Array | string> {
  let why = "";
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if (attempt > 0) await wait(10_000 * 2 ** (attempt - 1));
    // Alternate endpoints, so one that is down doesn't use up every try.
    const url = config.osm.overpass[attempt % config.osm.overpass.length] ?? "";
    const res = await within(185_000, async () => {
      const r = await fetch(url, { method: "POST", body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(180_000) });
      return r.ok ? new Uint8Array(await r.arrayBuffer()) : r.status;
    }).catch((err: unknown) => String(err));
    if (typeof res === "object") return res;
    if (typeof res === "string") why = res;
    else if (res === 429 || res >= 500) why = String(res);
    else throw new Error(`overpass: ${res}`);
  }
  return why;
}

export async function buildAlpr() {
  const [s, w, n, e] = NYC_BBOX;
  const query = `[out:json][timeout:120];nwr["surveillance:type"="ALPR"](${s},${w},${n},${e});out body center meta;`;
  const day = new Date().toISOString().slice(0, 10);
  const dir = paths.raw("osm", "alpr");
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${day}.json`;
  if (!(await Bun.file(file).exists())) {
    const got = await askOverpass(query);
    if (typeof got === "string") {
      // A busy server says nothing about the cameras: the published set stands, until it is old
      // enough that someone should look.
      if (await isDue(openStore(), "alpr", KEEP_DAYS)) throw new Error(`overpass: ${got}`);
      log(`alpr: Overpass is busy (${got}); keeping the published set`);
      return;
    }
    const body = got;
    const parsed = JSON.parse(new TextDecoder().decode(body)) as { elements?: unknown[]; remark?: string };
    if (!Array.isArray(parsed.elements) || parsed.remark)
      throw new Error(`overpass: ${parsed.remark ?? "no elements"}`);
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  const raw = (await Bun.file(file).json()) as { osm3s?: { timestamp_osm_base?: string }; elements: OsmNode[] };
  const makers: string[] = [];
  const rows = raw.elements.map((el) => cameraRow(el, makers)).filter((r) => r !== null);

  // Keep the cameras inside the city and count them by place and operator.
  const d = await Duck.open();
  await d.spatial();
  await d.run(`CREATE TEMP TABLE cam (i INT, op INT, pt GEOMETRY)`);
  for (let i = 0; i < rows.length; i += 500)
    await d.run(
      `INSERT INTO cam VALUES ${rows
        .slice(i, i + 500)
        .map((r, j) => `(${i + j}, ${r[3]}, ST_Point(${r[0]}, ${r[1]}))`)
        .join(",")}`,
    );
  const levels = { borough: "borough", tract: "tract-2020", nta: "nta-2020", zip: "zip-2020" } as const;
  const counts: Record<string, Record<string, number[]>> = {};
  let inCity = new Set<number>();
  for (const [lvl, key] of Object.entries(levels)) {
    await d.run(
      `CREATE OR REPLACE TEMP TABLE poly AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", `${key}.geojsons`))})`,
    );
    const hits = await d.all<{ i: number; op: number; id: string }>(
      `SELECT c.i, c.op, p.geo_id id FROM cam c JOIN poly p ON ST_Contains(p.geom, c.pt)`,
    );
    if (lvl === "borough") inCity = new Set(hits.map((h) => h.i));
    const by: Record<string, number[]> = {};
    for (const h of hits) {
      const a = (by[h.id] ??= OPERATORS.map(() => 0));
      a[h.op]!++;
    }
    counts[lvl] = by;
  }
  d.close();
  const cameras = rows.filter((_, i) => inCity.has(i)).sort((a, b) => a[5].localeCompare(b[5]));
  const byOperator = OPERATORS.map((_, i) => cameras.filter((c) => c[3] === i).length);
  const osmAsOf = raw.osm3s?.timestamp_osm_base ?? `${day}T00:00:00Z`;
  const set = {
    v: 1,
    as_of: { openstreetmap: osmAsOf.slice(0, 10) },
    attribution: "© OpenStreetMap contributors",
    licence: "ODbL 1.0",
    note: "Community-mapped from OpenStreetMap, much of it by the DeFlock project. Not complete: a place with none may have readers nobody has mapped. The city publishes no list of its readers.",
    operators: OPERATORS,
    makers,
    /** [lon, lat, direction in degrees or null, operator index, maker index, OpenStreetMap id ("n123"), last edit day]. */
    fields: ["lon", "lat", "direction", "operator", "maker", "osm", "edited"],
    cameras,
    /** Each place: cameras by operator, in the order of operators. */
    ...counts,
    city: { nyc: byOperator },
  };
  const store = openStore();
  const body = JSON.stringify(set);
  const rel = await putHashed(store, "sets", "alpr", "json", body);
  const ctl = await readControl(store, "alpr");
  const last =
    ctl &&
    (JSON.parse(new TextDecoder().decode((await store.get(`${PUB}manifests/alpr/${ctl.current}.json`)))) as {
      files?: { set?: string };
    });
  if (last?.files?.set === rel) return log(`alpr: unchanged (${cameras.length} cameras)`);
  const v = await publishDataset(store, {
    dataset: "alpr",
    refreshed_at: new Date().toISOString(),
    source_updated_at: set.as_of,
    watermark: null,
    inputs: { openstreetmap: file.replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: rel },
    headline: { cameras: cameras.length, ...Object.fromEntries(OPERATORS.map((o, i) => [o, byOperator[i]!])) },
    changes: {
      kind: "publish",
      summary: `${cameras.length.toLocaleString("en-US")} license-plate readers mapped on OpenStreetMap`,
    },
  });
  log(`alpr: ${cameras.length} cameras in the city of ${rows.length} in the box; ${v}`);
}
