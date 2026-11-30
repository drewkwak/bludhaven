// Flood layers for lotfacts: FEMA's flood zones (the National Flood Hazard Layer, NYC's FIRM) and the
// city's Stormwater Flood Maps (DEP / MOCEJ: rainfall flooding under four scenarios).
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { log } from "../log";

/** NYC's FIRM in the NFHL; the five boroughs share one DFIRM. */
export const NYC_DFIRM = "360497";
/** NYC's bounding box, west south east north. */
const BBOX = [-74.27, 40.49, -73.68, 40.92] as const;
const TILE = 0.06;

/** FEMA zone codes, worst first. "0.2%" is FEMA's shaded X: the 0.2-percent-annual-chance (500-year) floodplain. */
export const FEMA_RANK = ["VE", "V", "AE", "AO", "AH", "A", "0.2%"] as const;
export const femaCode = (zone: string | null, subtype: string | null) => {
  const z = (zone ?? "").trim().toUpperCase();
  if (z && z !== "X" && z !== "D" && !z.startsWith("OPEN")) return z;
  return /0\.2 PCT/i.test(subtype ?? "") ? "0.2%" : null;
};

/** Tiles covering the city, as west,south,east,north strings. */
export function femaTiles(size = TILE) {
  const out: string[] = [];
  for (let x = BBOX[0]; x < BBOX[2]; x += size)
    for (let y = BBOX[1]; y < BBOX[3]; y += size)
      out.push([x, y, Math.min(x + size, BBOX[2]), Math.min(y + size, BBOX[3])].map((v) => v.toFixed(4)).join(","));
  return out;
}

export const femaQuery = (bbox: string, offset: number) => ({
  where: `DFIRM_ID = '${NYC_DFIRM}' AND (SFHA_TF = 'T' OR ZONE_SUBTY LIKE '0.2 PCT%')`,
  geometry: bbox,
  geometryType: "esriGeometryEnvelope",
  inSR: "4326",
  outSR: "4326",
  spatialRel: "esriSpatialRelIntersects",
  outFields: "FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE",
  returnGeometry: "true",
  geometryPrecision: "6",
  resultOffset: String(offset),
  resultRecordCount: "1000",
  f: "geojson",
});

/**
 * A request and its body read, tried again with backoff. The timeout covers the body too, so a
 * server that sends headers and then stalls, or drops the connection, retries instead of ending
 * the run (lotfacts publishes, Nov 30: a FEMA timeout at 5:00 and an ECONNRESET on cmjf-yawu).
 */
export async function patiently<T>(what: string, timeoutMs: number, fn: (signal: AbortSignal) => Promise<T>, { attempts = 5, wait = 3000 } = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(AbortSignal.timeout(timeoutMs));
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      if (attempt >= attempts - 1) throw new Error(`${what}: ${why}`);
      log(`${what}: ${why}; trying again`);
      await Bun.sleep(wait * 2 ** attempt);
    }
  }
}
/** The response, or an error that patiently() retries. */
export const ok = (res: Response) => {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
};

/** A tile cut into its four quarters, for a tile FEMA's server won't answer whole. */
export function quarters(bbox: string) {
  const [x0, y0, x1, y1] = bbox.split(",").map(Number) as [number, number, number, number];
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return [[x0, y0, mx, my], [mx, y0, x1, my], [x0, my, mx, y1], [mx, my, x1, y1]].map((b) => b.map((v) => v.toFixed(4)).join(","));
}

/** One tile's zones, page by page. FEMA's server closed the connection on the same Staten Island
 * tile five times running (Nov 30), so a tile that keeps failing is fetched as its quarters, twice
 * over at most, before the pull gives up. Pages are kept only once the whole tile is in. */
async function femaTile(bbox: string, depth = 0): Promise<unknown[]> {
  const got: unknown[] = [];
  try {
    for (let offset = 0; ; offset += 1000) {
      const u = new URL(config.fema.nfhlZones + "/query");
      for (const [k, v] of Object.entries(femaQuery(bbox, offset))) u.searchParams.set(k, v);
      type Body = { features?: unknown[]; properties?: { exceededTransferLimit?: boolean }; exceededTransferLimit?: boolean };
      const body = await patiently(`FEMA NFHL tile ${bbox} from ${offset}`, 300_000, async (signal) => (await ok(await fetch(u, { signal })).json()) as Body, { attempts: depth < 2 ? 3 : 5 });
      got.push(...(body.features ?? []));
      if (!(body.exceededTransferLimit || body.properties?.exceededTransferLimit) && (body.features?.length ?? 0) < 1000) return got;
    }
  } catch (e) {
    if (depth >= 2) throw e;
    log(`FEMA NFHL tile ${bbox}: fetching its quarters instead`);
    const out: unknown[] = [];
    for (const q of quarters(bbox)) out.push(...(await femaTile(q, depth + 1)));
    return out;
  }
}

/** FEMA's flood hazard zones over the city, as one GeoJSON file; pulled once a month. */
export async function pullFema() {
  const stamp = new Date().toISOString().slice(0, 7);
  const dir = paths.raw("fema", "nfhl");
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}.geojson`;
  if (await Bun.file(file).exists()) return { file, stamp };
  const features: unknown[] = [];
  for (const bbox of femaTiles()) features.push(...(await femaTile(bbox)));
  const text = JSON.stringify({ type: "FeatureCollection", features });
  await Bun.write(file, text);
  await Bun.write(`${file}.sha256`, createHash("sha256").update(text).digest("hex") + "\n");
  log(`fema: ${features.length} flood zone pieces`);
  return { file, stamp };
}

export const STORMWATER_ID = "9i7c-xyvv";
/** The four scenarios, in the order of the lot row's storm array. */
export const STORM_SCENARIOS = [
  { key: "limited_now", match: /Limited[ _]Flood.*Current/i, label: "Limited flood (1.77 in/hr), current sea levels" },
  { key: "moderate_now", match: /Moderate[ _]Flood.*Current/i, label: "Moderate flood (2.13 in/hr), current sea levels" },
  { key: "moderate_2050", match: /Moderate[ _]Flood.*2050/i, label: "Moderate flood (2.13 in/hr), 2050 sea level rise" },
  { key: "extreme_2080", match: /Extreme[ _]Flood.*2080/i, label: "Extreme flood (3.66 in/hr), 2080 sea level rise" },
] as const;

/** Which scenario a file geodatabase path inside the zip belongs to. */
export const scenarioOf = (path: string) => STORM_SCENARIOS.findIndex((s) => s.match.test(path));

/** The Stormwater Flood Maps zip (a portal file, not a table) and the geodatabases inside it, by scenario. */
export async function pullStormwater() {
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  type Meta = { viewLastModified?: number; rowsUpdatedAt?: number; createdAt: number };
  const meta = await patiently(`${STORMWATER_ID} metadata`, 60_000, async (signal) => (await ok(await fetch(`${config.socrata.domain}/api/views/${STORMWATER_ID}.json`, { headers, signal })).json()) as Meta);
  const stamp = new Date((meta.rowsUpdatedAt ?? meta.viewLastModified ?? meta.createdAt) * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("socrata", STORMWATER_ID);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${stamp}.zip`;
  if (!(await Bun.file(file).exists())) {
    const body = await patiently(`${STORMWATER_ID} download`, 900_000, async (signal) => new Uint8Array(await ok(await fetch(`${config.socrata.domain}/download/${STORMWATER_ID}/application%2Fzip`, { headers, signal, timeout: false })).arrayBuffer()), { attempts: 3 });
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  const p = Bun.spawn(["unzip", "-Z1", file], { stdout: "pipe" });
  const names = (await new Response(p.stdout).text()).split("\n");
  const gdbs = [...new Set(names.map((n) => n.match(/^(.*?\.gdb)\//)?.[1]).filter((n): n is string => Boolean(n)))];
  const byScenario = STORM_SCENARIOS.map((_, i) => gdbs.find((g) => scenarioOf(g) === i) ?? null);
  // GDAL can't open a .gdb inside a zip under folders with spaces and parentheses, so unpack it once.
  const out = `${dir}/${stamp}`;
  if (!(await Bun.file(`${out}/.done`).exists())) {
    const u = Bun.spawn(["unzip", "-o", "-q", file, "-d", out], { stdout: "ignore", stderr: "pipe" });
    if ((await u.exited) !== 0) throw new Error(`${STORMWATER_ID}: unzip failed: ${await new Response(u.stderr).text()}`);
    await Bun.write(`${out}/.done`, "");
  }
  return { file, stamp, gdbs: byScenario.map((g) => (g ? `${out}/${g}` : null)) };
}
