// W2.A: the rent history from ~/code/rent-map, in the warehouse layout (C2).
// Input is rent-map's Parquet export (A6); nothing is re-downloaded.
import { mkdir, rm } from "node:fs/promises";
import { config, paths } from "../../config";
import { Duck, q } from "../../duck";
import { log } from "../../log";

const ex = (f: string) => q(`${config.rentMapDir}/export/${f}`);

/** What each rent-map source means in C2 terms. */
const SOURCES: Record<
  string,
  { measure: string; flags: string[]; dollarYear?: number }
> = {
  acs5: { measure: "median_gross_rent", flags: ["multi_year"] },
  acs1: { measure: "median_gross_rent", flags: [] },
  sf3_2000: { measure: "median_gross_rent", flags: [] },
  hvs: { measure: "median_gross_rent", flags: [] },
  furman: { measure: "median_gross_rent", flags: [], dollarYear: 2025 },
  acs5_uncapped: {
    measure: "median_gross_rent",
    flags: ["multi_year", "derived"],
  },
  sf3_uncapped: { measure: "median_gross_rent", flags: ["derived"] },
  acs5_bg_shrunk: {
    measure: "median_gross_rent",
    flags: ["multi_year", "derived"],
  },
  acs5_nta: { measure: "median_gross_rent", flags: ["multi_year", "derived"] },
  acs5_zcta: { measure: "median_gross_rent", flags: ["multi_year"] },
  est_tract: { measure: "median_gross_rent", flags: ["derived"] },
  est_sba: { measure: "median_gross_rent", flags: ["derived"] },
  streeteasy: { measure: "median_asking_rent", flags: ["asking"] },
  zori: { measure: "asking_rent_index", flags: ["asking"] },
  rgb_ie: { measure: "avg_collected_rent_stabilized", flags: [] },
};

const C2_GEO =
  "('block_group','tract','puma','sub_borough','zip','nta','neighborhood','borough','city')";

/** rent-map geo types -> C2 geo_type. */
const GEO = `CASE r.geo_type
  WHEN 'nta2010' THEN 'nta' WHEN 'nta2020' THEN 'nta' WHEN 'zcta' THEN 'zip'
  WHEN 'borough_furman' THEN 'borough' ELSE r.geo_type END`;

export async function importRent() {
  const d = await Duck.open();
  await rm(paths.warehouse("obs", "dataset=rent"), {
    recursive: true,
    force: true,
  });
  await mkdir(paths.warehouse("ref"), { recursive: true });
  await mkdir(paths.warehouse("xw"), { recursive: true });

  const map = Object.entries(SOURCES)
    .map(
      ([k, v]) =>
        `(${q(k)}, ${q(v.measure)}, [${v.flags.map(q).join(",")}]::VARCHAR[], ${v.dollarYear ?? "NULL"})`,
    )
    .join(",");
  await d.run(
    `CREATE TEMP TABLE srcmap(source VARCHAR, measure VARCHAR, flags VARCHAR[], dollar_year INT); INSERT INTO srcmap VALUES ${map};`,
  );
  await d.run(
    `CREATE TEMP TABLE src AS SELECT id, strftime(CAST(loaded_at AS TIMESTAMP), '%Y-%m-%d') AS loaded FROM read_parquet(${ex("source.parquet")});`,
  );

  await d.run(`CREATE TEMP TABLE obs AS
    SELECT 'rent' AS dataset, r.source_id AS source, m.measure,
      ${GEO} AS geo_type,
      CAST(CASE WHEN r.geo_type = 'zcta' THEN 2020 ELSE r.geo_vintage END AS INT) AS geo_vintage,
      r.geo_id, r.period_label AS period, CAST(r.year AS SMALLINT) AS year, CAST(r.month AS TINYINT) AS month,
      r.value, r.moe,
      CASE WHEN m.measure = 'asking_rent_index' THEN 'usd_month_index' ELSE 'usd_month' END AS unit,
      CAST(COALESCE(m.dollar_year, r.year) AS SMALLINT) AS dollar_year,
      list_distinct(m.flags
        || CASE WHEN r.value IS NULL THEN ['no_estimate'] ELSE [] END
        || CASE WHEN r.source_id IN ('acs5','acs5_zcta','sf3_2000') AND r.value IN (2001, 3501, 4001) THEN ['top_coded'] ELSE [] END
      ) AS flags,
      COALESCE(s.loaded, 'unknown') AS source_version,
      r.geo_name
    FROM read_parquet(${ex("rent_obs.parquet")}) r
    JOIN srcmap m ON m.source = r.source_id
    LEFT JOIN src s ON s.id = r.source_id
    WHERE ${GEO} IN ${C2_GEO}`);

  const dropped = await d.one<{ n: number }>(
    `SELECT count(*)::INT n FROM read_parquet(${ex("rent_obs.parquet")}) r
     WHERE r.source_id NOT IN (SELECT source FROM srcmap) OR ${GEO} NOT IN ${C2_GEO}`,
  );
  await d.run(`COPY (SELECT * FROM obs ORDER BY source, year, geo_id)
    TO ${q(paths.warehouse("obs"))} (FORMAT parquet, PARTITION_BY (dataset, source, year), COMPRESSION zstd,
      OVERWRITE_OR_IGNORE, FILENAME_PATTERN 'part-{i}', KV_METADATA {obs_schema_version: '1'})`);

  // CPI-U, New York area: all items (SA0) and rent of primary residence (SEHA).
  await d.run(`COPY (SELECT CASE series_id WHEN 'CUURS12ASA0' THEN 'all' ELSE 'rent' END AS series,
        year::SMALLINT AS year, value, months
      FROM read_parquet(${ex("cpi_annual.parquet")}) WHERE series_id IN ('CUURS12ASA0','CUURS12ASEHA'))
    TO ${q(paths.warehouse("ref", "cpi.parquet"))} (FORMAT parquet)`);
  for (const f of [
    "xw_tract_2000_2010",
    "xw_tract_2010_2020",
    "xw_tract_2010_2020_hu",
    "xw_bg_2010_2020",
    "xw_bg_2010_2020_hu",
    "xw_sba_puma2000",
    "lk_tract2010",
    "lk_tract2020",
  ])
    await d.run(
      `COPY (SELECT * FROM read_parquet(${ex(f + ".parquet")})) TO ${q(paths.warehouse("xw", f + ".parquet"))} (FORMAT parquet)`,
    );

  const s = await d.all<{ source: string; n: number }>(
    `SELECT source, count(*)::INT n FROM obs GROUP BY 1 ORDER BY 2 DESC`,
  );
  const total = s.reduce((a, b) => a + b.n, 0);
  const city = await d.one<{ v: number }>(
    `SELECT value v FROM obs WHERE source='acs1' AND geo_type='city' AND year=2024`,
  );
  log(
    `rent import: ${total.toLocaleString()} observations from ${s.length} sources (${dropped?.n ?? 0} rows outside C2 geographies left out); ACS 1-year city 2024 = $${city?.v}`,
  );
  d.close();
  return { total, sources: s };
}
