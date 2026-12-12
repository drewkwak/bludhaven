// Shared Census Bureau helpers: Data API fetches, 2010->2020 tract crosswalks, and 2020 tract->NTA lookups.
import { config, paths } from "../config";
import { q, withSpatial } from "../duck";
import { cachedFetch } from "./fetch";
import { NYC_COUNTIES } from "./fields";

export { NYC_COUNTIES };

/** Estimate and 90% margin of error, or null where the Census Bureau publishes a negative annotation. */
export type Est = [number | null, number | null];

/** Parse a non-negative Census numeric cell; negative sentinels become null. */
export const censusNum = (s: string | null | undefined): number | null => {
  if (s === undefined || s === null || s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/** Sum Census estimates; the margin is the root of the summed squared margins. */
export function sumEst(parts: Est[]): Est {
  if (!parts.length || parts.some((p) => p[0] === null)) return [null, null];
  const e = parts.reduce((a, p) => a + (p[0] ?? 0), 0);
  const m = parts.some((p) => p[1] === null) ? null : Math.round(Math.sqrt(parts.reduce((a, p) => a + (p[1] ?? 0) ** 2, 0)));
  return [e, m];
}

/** Require CENSUS_API_KEY (the Census Data API redirects keyless requests to missing_key.html). */
export function censusApiKey(): string {
  const key = config.census.apiKey;
  if (!key) throw new Error("set CENSUS_API_KEY (the Data API refuses keyless calls)");
  return key;
}

/** Fetch and cache a Census Data API JSON response; redirects and non-JSON error pages are rejected. */
export async function censusApiJson<T = unknown>(dir: string, name: string, url: string): Promise<T> {
  const file = await cachedFetch(dir, name, url, { noRedirect: true, validateJson: true, timeoutMs: 300_000 });
  return JSON.parse(await Bun.file(file).text()) as T;
}

/**
 * Parse the 2020-from-2010 tract relationship file (pipe-delimited), NYC rows only:
 * 2020 tract -> [2010 tract, share of the 2010 tract's land inside it].
 */
export function parseTractRelationship(text: string): Map<string, [string, number][]> {
  const rows = text.split("\n");
  const head = (rows[0] ?? "").replace(/^\uFEFF/, "").trim().split("|");
  const col = (n: string) => {
    const i = head.indexOf(n);
    if (i < 0) throw new Error(`relationship file: no ${n}`);
    return i;
  };
  const t20 = col("GEOID_TRACT_20"),
    t10 = col("GEOID_TRACT_10"),
    land10 = col("AREALAND_TRACT_10"),
    part = col("AREALAND_PART");
  const out = new Map<string, [string, number][]>();
  for (let i = 1; i < rows.length; i++) {
    const f = (rows[i] ?? "").trim().split("|");
    const a = f[t20],
      b = f[t10];
    if (!a || !b || !(NYC_COUNTIES as readonly string[]).includes(a.slice(0, 5))) continue;
    const l = Number(f[land10]),
      p = Number(f[part]);
    if (!(l > 0) || !(p > 0)) continue;
    const list = out.get(a) ?? [];
    list.push([b, p / l]);
    out.set(a, list);
  }
  return out;
}

/** Download/cache the national 2010->2020 tract relationship file and parse NYC rows. */
export async function loadTractRelationship() {
  const file = await cachedFetch(
    paths.raw("census", "rel2020"),
    "tab20_tract20_tract10_natl.txt",
    `${config.census.relationships}/rel2020/tract/tab20_tract20_tract10_natl.txt`,
    { noRedirect: true, timeoutMs: 300_000, what: "tract relationship file" },
  );
  return { file, rel: parseTractRelationship(await Bun.file(file).text()) };
}

/** Each 2020 tract's 2020 NTA, by the NTA polygon holding a point on the tract's surface. */
export function ntaOfTracts(): Promise<Map<string, string>> {
  return withSpatial(async (d) => {
    const rows = await d.all<{ tract: string; nta: string }>(`
      WITH t AS (SELECT geo_id, ST_PointOnSurface(geom) p FROM ST_Read(${q(paths.work("tiles", "tract-2020.geojsons"))})),
           n AS (SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))}))
      SELECT t.geo_id tract, any_value(n.geo_id) nta FROM t JOIN n ON ST_Contains(n.geom, t.p) GROUP BY 1`);
    return new Map(rows.map((r) => [r.tract, r.nta]));
  });
}
