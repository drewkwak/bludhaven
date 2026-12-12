// Lookups that place lot- and building-keyed rows on the map: PLUTO lot centroids (BBL -> point)
// and building footprints (BIN -> BBL). Pulled as CSV, kept as they arrived, then written to the
// warehouse as small Parquet tables.
import { mkdir } from "node:fs/promises";
import { paths } from "../../config";
import { q, withDuck } from "../../duck";
import { pullSocrataFile } from "../../io/fetch";
import { log } from "../../log";

const REFS = {
  pluto_bbl: { id: "64uk-42ks", select: "bbl, latitude, longitude", where: "latitude IS NOT NULL" },
  bin_bbl: { id: "5zhs-2jue", select: "bin, base_bbl, mappluto_bbl", where: "bin IS NOT NULL" },
} as const;

export const refPath = (k: keyof typeof REFS) => paths.warehouse("ref", `${k}.parquet`);

export async function pullRefs() {
  await mkdir(paths.warehouse("ref"), { recursive: true });
  await withDuck(async (d) => {
    for (const [k, r] of Object.entries(REFS) as [keyof typeof REFS, (typeof REFS)[keyof typeof REFS]][]) {
      const { file, stamp } = await pullSocrataFile(
        r.id,
        "csv",
        { $select: r.select, $where: r.where, $limit: "5000000" },
        { dir: paths.raw("points", "refs", k), timeoutMs: 900_000 },
      );
      const sql =
        k === "pluto_bbl"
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
  });
}

/**
 * Condo unit lot -> its building's billing lot. PLUTO lists billing lots (75xx) but not units; a
 * unit on a block with exactly one billing lot belongs to it. On blocks with several, the unit
 * can't be placed without DOF's condo table, so its facts stay on the unit's own lot.
 */
export function condoFolder(plutoLots: Iterable<string>) {
  const known = new Set(plutoLots);
  const billing = new Map<string, string[]>();
  for (const b of known) {
    const lot = Number(b.slice(6));
    if (lot >= 7501 && lot <= 7599) billing.set(b.slice(0, 6), [...(billing.get(b.slice(0, 6)) ?? []), b]);
  }
  return (u: string) => {
    if (known.has(u)) return undefined;
    const bs = billing.get(u.slice(0, 6));
    return bs?.length === 1 ? bs[0] : undefined;
  };
}

export async function condoMap() {
  const rows = await withDuck((d) => d.all<{ bbl: string }>(`SELECT bbl FROM read_parquet(${q(refPath("pluto_bbl"))})`));
  return condoFolder(rows.map((r) => r.bbl));
}

export async function binMap() {
  if (!(await Bun.file(refPath("bin_bbl")).exists())) {
    log("refs: no BIN lookup (bun pipeline points:refs); BIN-only rows are skipped");
    return new Map<string, string>();
  }
  const rows = await withDuck((d) =>
    d.all<{ bin: string; bbl: string }>(
      `SELECT bin::VARCHAR bin, bbl FROM read_parquet(${q(refPath("bin_bbl"))}) WHERE bbl IS NOT NULL`,
    ),
  );
  const m = new Map<string, string>();
  for (const r of rows) if (/^[1-5]\d{9}$/.test(r.bbl)) m.set(r.bin.replace(/\.0+$/, ""), r.bbl);
  return m;
}
