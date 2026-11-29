// Every building's outline and roof height, cut into 250 m cells for the building page's 3D view
// (ADR 0022, cell format in @bludhaven/schema/footprints).
//
// Source: NYC Building Footprints (5zhs-2jue), pulled page by page as GeoJSON-bearing JSON and kept
// as it arrived under raw/footprints/<stamp>/. Columns are picked by name from the table's own list
// (the City renamed several in 2024); the table has no person-name columns.
import { mkdir } from "node:fs/promises";
import { config, paths } from "../config";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { encodeRing, footCellKey, footCellOf, footXY, type FootCell, type FootRow } from "@bludhaven/schema/footprints";
import { pick, str, type Want } from "./projects";

export const FOOTPRINTS = "5zhs-2jue";
const PAGE = 50_000;
const FT = 0.3048;

const WANT: Want = {
  geom: ["the_geom", "geom", "geometry"],
  bbl: ["mappluto_bbl", "mpluto_bbl"],
  base: ["base_bbl"],
  height: ["height_roof", "heightroof"],
  ground: ["ground_elevation", "groundelev"],
  code: ["feature_code", "feat_code"],
};

/** Parts that do not stand on the ground: a skybridge (2110) and a cantilevered part (1006). */
const NOT_ON_GROUND = new Set(["2110", "1006"]);

type Ring = [number, number][];
/** Twice the signed area: positive when the ring runs counter-clockwise. */
export const area2 = (r: Ring) =>
  r.reduce((a, p, i) => {
    const q = r[(i + 1) % r.length]!;
    return a + p[0] * q[1] - q[0] * p[1];
  }, 0);

const bblOf = (v: unknown) => {
  const s = str(v).replace(/\.0+$/, "").trim();
  return /^[1-5]\d{9}$/.test(s) && !/^\d0{9}$/.test(s) ? s : null;
};

/**
 * One source row as cell rows, one per polygon of its outline: local metres, the outside
 * counter-clockwise and courtyards clockwise, placed in the cell of the outside's first vertex.
 * Null for a part that is not on the ground, has no height, or has no usable outline.
 */
export function footRows(r: Record<string, unknown>): { cell: [number, number]; row: FootRow }[] | null {
  if (NOT_ON_GROUND.has(str(r.code).trim())) return null;
  const h = Number(str(r.height));
  if (!Number.isFinite(h) || h <= 0) return null;
  const g = Number(str(r.ground));
  const geom = r.geom as { type?: string; coordinates?: unknown } | undefined;
  const polys =
    geom?.type === "MultiPolygon"
      ? (geom.coordinates as number[][][][])
      : geom?.type === "Polygon"
        ? [geom.coordinates as number[][][]]
        : null;
  if (!polys) return null;
  const bbl = bblOf(r.bbl) ?? bblOf(r.base);
  const out: { cell: [number, number]; row: FootRow }[] = [];
  for (const poly of polys) {
    const rings = poly.map((ring) => ring.map(([lon, lat]) => footXY(lon!, lat!)));
    const outer = rings[0];
    if (!outer || outer.length < 4) continue;
    const cell = footCellOf(outer[0]![0], outer[0]![1]);
    const enc = rings
      .map((ring, i) => {
        const ccw = area2(ring) > 0;
        return encodeRing(ccw === (i === 0) ? ring : [...ring].reverse(), cell);
      })
      .filter((e, i) => i === 0 || e.length >= 6);
    if (enc[0]!.length < 6) continue;
    out.push({ cell, row: [bbl, Math.round(h * FT * 10), Number.isFinite(g) ? Math.round(g * FT * 10) : 0, enc] });
  }
  return out.length ? out : null;
}

const headers = (): Record<string, string> =>
  config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
async function getJson<T>(u: URL | string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(u, { headers: headers(), signal: AbortSignal.timeout(600_000) }).catch((e) => e as Error);
    if (!(res instanceof Error) && res.ok) return (await res.json()) as T;
    if (attempt >= 4) throw new Error(`${String(u).slice(0, 200)}: ${res instanceof Error ? res.message : res.status}`);
    await Bun.sleep(3000 * 2 ** attempt);
  }
}

export async function buildFootprints() {
  const meta = await getJson<{ rowsUpdatedAt: number; columns: { fieldName: string }[] }>(
    `${config.socrata.domain}/api/views/${FOOTPRINTS}.json`,
  );
  const cols = pick(
    WANT,
    meta.columns.map((c) => c.fieldName),
  );
  if (!cols.geom || !cols.height) throw new Error(`${FOOTPRINTS}: no geometry or roof height column`);
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("footprints", `${stamp}-${hash8(JSON.stringify(cols))}`);
  await mkdir(dir, { recursive: true });

  const cells = new Map<string, FootCell>();
  let rows = 0,
    kept = 0;
  for (let page = 0; ; page++) {
    const file = `${dir}/${String(page).padStart(3, "0")}.json`;
    let data: Record<string, unknown>[];
    if (await Bun.file(file).exists()) data = (await Bun.file(file).json()) as Record<string, unknown>[];
    else {
      const u = new URL(`${config.socrata.domain}/resource/${FOOTPRINTS}.json`);
      u.searchParams.set(
        "$select",
        Object.entries(cols)
          .map(([k, c]) => `${c} AS f_${k}`)
          .join(", "),
      );
      u.searchParams.set("$order", ":id");
      u.searchParams.set("$limit", String(PAGE));
      u.searchParams.set("$offset", String(page * PAGE));
      data = (await getJson<Record<string, unknown>[]>(u)).map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/^f_/, ""), v])),
      );
      await Bun.write(file, JSON.stringify(data));
    }
    rows += data.length;
    for (const r of data) {
      for (const { cell, row } of footRows(r) ?? []) {
        const k = footCellKey(...cell);
        (cells.get(k) ?? cells.set(k, { v: 1, c: cell, b: [] }).get(k)!).b.push(row);
        kept++;
      }
    }
    log(`footprints: ${rows.toLocaleString("en-US")} rows`);
    if (data.length < PAGE) break;
  }

  const store = openStore();
  const base = `footprints/${hash8(JSON.stringify([stamp, rows, kept, cols]))}/`;
  let bytes = 0;
  for (const [k, c] of cells) {
    const body = JSON.stringify(c);
    bytes += body.length;
    await store.put(`${PUB}${base}cells/${k}.json`, body, "application/json");
  }
  const v = await publishDataset(store, {
    dataset: "footprints",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { [FOOTPRINTS]: stamp },
    watermark: null,
    inputs: { [FOOTPRINTS]: `raw/footprints/${stamp}` },
    years: {},
    breaks: {},
    cubes: {},
    files: { cells: `${base}cells/` },
    headline: { buildings: kept, cells: cells.size },
    changes: {
      kind: "publish",
      summary: `${kept.toLocaleString("en-US")} building outlines with roof heights, in ${cells.size.toLocaleString("en-US")} cells`,
    },
  });
  log(`footprints: ${kept} outlines from ${rows} rows in ${cells.size} cells, ${(bytes / 1e6).toFixed(1)} MB; ${v}`);
}
