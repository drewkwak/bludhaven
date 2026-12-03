// Lookups that place lot- and building-keyed rows on the map: PLUTO lot centroids (BBL -> point)
// and building footprints (BIN -> BBL). Pulled as CSV, kept as they arrived, then written to the
// warehouse as small Parquet tables.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../../config";
import { Duck, q } from "../../duck";
import { log } from "../../log";

const REFS = {
  pluto_bbl: { id: "64uk-42ks", select: "bbl, latitude, longitude", where: "latitude IS NOT NULL" },
  bin_bbl: { id: "5zhs-2jue", select: "bin, base_bbl, mappluto_bbl", where: "bin IS NOT NULL" },
} as const;

export const refPath = (k: keyof typeof REFS) => paths.warehouse("ref", `${k}.parquet`);

export async function pullRefs() {
  await mkdir(paths.warehouse("ref"), { recursive: true });
  const d = await Duck.open();
  for (const [k, r] of Object.entries(REFS) as [keyof typeof REFS, (typeof REFS)[keyof typeof REFS]][]) {
    const view = (await (await fetch(`${config.socrata.domain}/api/views/${r.id}.json`)).json()) as { rowsUpdatedAt: number };
    const stamp = new Date(view.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
    const dir = paths.raw("points", "refs", k);
    await mkdir(dir, { recursive: true });
    const file = `${dir}/${stamp}.csv`;
    if (!(await Bun.file(file).exists())) {
      const u = new URL(`${config.socrata.domain}/resource/${r.id}.csv`);
      u.search = new URLSearchParams({ $select: r.select, $where: r.where, $limit: "5000000" }).toString();
      const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
      const res = await fetch(u, { headers, signal: AbortSignal.timeout(900_000) });
      if (!res.ok) throw new Error(`${r.id}: HTTP ${res.status}`);
      const body = new Uint8Array(await res.arrayBuffer());
      await Bun.write(file, body);
      await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
    }
    const sql = k === "pluto_bbl"
      ? `SELECT DISTINCT ON (bbl) CAST(TRY_CAST(bbl AS DOUBLE) AS BIGINT)::VARCHAR bbl, TRY_CAST(latitude AS DOUBLE) lat, TRY_CAST(longitude AS DOUBLE) lon
           FROM read_csv(${q(file)}, all_varchar=true) WHERE TRY_CAST(latitude AS DOUBLE) IS NOT NULL`
      : `SELECT DISTINCT ON (bin) bin, CAST(TRY_CAST(coalesce(mappluto_bbl, base_bbl) AS DOUBLE) AS BIGINT)::VARCHAR bbl
           FROM read_csv(${q(file)}, all_varchar=true)
           -- Borough placeholder BINs (1000000, 2000000, ...) stand for "no BIN assigned" and are
           -- shared by thousands of unrelated buildings, so they must not place rows on any lot.
           WHERE bin IS NOT NULL AND TRY_CAST(bin AS BIGINT) % 1000000 <> 0`;
    await d.run(`COPY (${sql}) TO ${q(refPath(k))} (FORMAT parquet)`);
    const n = await d.one<{ n: number }>(`SELECT count(*)::INT n FROM read_parquet(${q(refPath(k))})`);
    log(`ref ${k}: ${n?.n} rows (source updated ${stamp})`);
  }
  d.close();
}
