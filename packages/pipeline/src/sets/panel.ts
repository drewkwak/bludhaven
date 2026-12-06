// bun pipeline sets:panel: the monthly place panel. Every listed point dataset's monthly counts per
// NTA (or ZIP, for datasets that only know ZIPs), zero-filled, beside the city's count and the
// place's homes (PLUTO), written to warehouse/panel/month.parquet. Ask's analysis tables
// (sets:askfacts) read it for the measures that have no building lane. Nothing here is published.
import { mkdir } from "node:fs/promises";
import { paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { TIER1_SOURCES } from "../sources/points/sources";

/**
 * The datasets in the panel: Tier 1 records of things that happen in places. Snapshots, ridership
 * and administrative tables (correspondence, registrations) are left out.
 */
export const PANEL = [
  "nypd",
  "shootings",
  "arrests",
  "collisions",
  "311x",
  "hpdcomplaints",
  "litigations",
  "dobviol",
  "dobcomplaints",
  "ecb",
  "dobfilings",
  "dobbispermits",
  "dobbisjobs",
  "restaurants",
  "rodents",
  "bedbugs",
  "sales",
  "dcwp",
  "dcwpinsp",
  "liquor",
  "cannabis",
];
const SOURCES = TIER1_SOURCES.filter((s) => PANEL.includes(s.dataset));

export async function buildPanel() {
  const d = await Duck.open();
  try {
    return await panelInto(d);
  } finally {
    d.close();
  }
}

async function panelInto(d: Duck) {
  const files = PANEL.concat("pluto")
    .map((ds) => paths.warehouse("obs", `dataset=${ds}`))
    .flatMap((dir) => {
      try {
        return [...new Bun.Glob("*/data.parquet").scanSync(dir)].map((f) => `${dir}/${f}`);
      } catch {
        return [];
      }
    });
  const pluto = files.find((f) => f.includes("dataset=pluto/"));
  const obs = files.filter((f) => f !== pluto);
  if (!obs.length) {
    log("panel: no monthly observations yet; run points:cubes first");
    return false;
  }
  // Spill to disk rather than fail: the panel is tens of millions of rows.
  await mkdir(paths.work("duck-tmp"), { recursive: true });
  await d.run(`SET temp_directory = ${q(paths.work("duck-tmp"))}; SET preserve_insertion_order = false;`);
  const monthly = new Set(SOURCES.filter((s) => s.date && s.grain !== "year").map((s) => s.dataset));
  // One row per key: a few sources publish a key twice, which would double a month.
  await d.run(`CREATE OR REPLACE TEMP TABLE ob AS SELECT dataset, measure, geo_type, geo_id, (year * 12 + month - 1)::INT ym, sum(value) value
    FROM read_parquet([${obs.map(q).join(",")}], union_by_name = true)
    WHERE month IS NOT NULL AND unit = 'count' AND value IS NOT NULL AND geo_type IN ('nta', 'zip', 'city')
      AND dataset IN (${[...monthly].map(q).join(",") || "''"})
    GROUP BY ALL`);
  await d.run(
    pluto
      ? `CREATE OR REPLACE TEMP TABLE homes AS SELECT geo_type, geo_id, arg_max(value, year) units FROM read_parquet(${q(pluto)})
        WHERE measure = 'units_res' AND geo_type IN ('nta', 'zip') GROUP BY ALL`
      : `CREATE OR REPLACE TEMP TABLE homes (geo_type VARCHAR, geo_id VARCHAR, units DOUBLE)`,
  );
  await mkdir(paths.warehouse("panel"), { recursive: true });
  const out = paths.warehouse("panel", "month.parquet");
  // The grid and the city lane as tables of their own, then one pass of joins written straight to
  // Parquet and read back as a view; joining the grid to ob twice runs out of memory.
  await d.run(
    `CREATE OR REPLACE TEMP TABLE city AS SELECT dataset, measure, ym, value FROM ob WHERE geo_type = 'city'`,
  );
  await d.run(`CREATE OR REPLACE TEMP TABLE grid AS
    WITH span AS (SELECT dataset, min(ym) lo, max(ym) hi FROM ob GROUP BY 1),
      places AS (SELECT DISTINCT dataset, measure, geo_type, geo_id FROM ob WHERE geo_type <> 'city')
    SELECT p.*, unnest(range(s.lo, s.hi + 1)) ym FROM places p JOIN span s USING (dataset)`);
  await d.run(`COPY (
    SELECT g.dataset, g.measure, g.geo_type, g.geo_id, (g.ym // 12)::SMALLINT "year", (g.ym % 12 + 1)::TINYINT "month",
      coalesce(o.value, 0) n, coalesce(c.value, 0) city_n, h.units
    FROM grid g
    LEFT JOIN ob o USING (dataset, measure, geo_type, geo_id, ym)
    LEFT JOIN city c USING (dataset, measure, ym)
    LEFT JOIN homes h USING (geo_type, geo_id)
  ) TO ${q(out)} (FORMAT parquet, COMPRESSION zstd)`);
  await d.run(
    `DROP TABLE ob; DROP TABLE grid; DROP TABLE city; CREATE OR REPLACE TEMP VIEW panel AS SELECT *, ("year" * 12 + "month" - 1)::INT ym FROM read_parquet(${q(out)})`,
  );
  const n = await d.one<{ n: number; s: number }>(`SELECT count(*)::INT n, count(DISTINCT dataset)::INT s FROM panel`);
  log(`panel: ${n?.n.toLocaleString()} place-months across ${n?.s} datasets`);
  return true;
}
