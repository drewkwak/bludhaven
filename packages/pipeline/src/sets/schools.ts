// Public schools by DBN: name, place and the headline measures from DOE's School Quality Reports,
// so a zoned school (lotfacts) can be shown with how it is doing. One small JSON file.
//
// Measures are DOE's own, for the latest school year each school has: for elementary and middle
// schools the average student proficiency in ELA and math (DOE's 1–4.5 scale, where 3 is proficient)
// and attendance; for high schools the 4- and 6-year graduation rates, college enrollment within
// 18 months, the college and career preparatory course index, and attendance. Each value comes with
// DOE's comparison group average, schools serving similar students.
import { paths } from "../config";
import { q, withSpatial } from "../duck";
import { pullSocrataFile } from "../io/fetch";
import { log } from "../log";
import { openStore, publishSet, putHashed, readPubJson } from "../publish/publish";
import { schoolAreas } from "./areas.split";

export const SQR_ID = "dnpx-dfnc";
export const SCHOOL_POINTS_ID = "a3nt-yts4";

/** Published measure key -> DOE metric variable, per report type. */
export const SCHOOL_MEASURES = {
  ela: "rating_mean_ela_all",
  math: "rating_mean_mth_all",
  attendance_k8: "attendance_k8_all",
  attend_90_k8: "chronic_absent_ems_all",
  grad_4yr: "grad_pct_4_all",
  grad_6yr: "grad_pct_6_all",
  college_18mo: "pct_cer_18mo_all",
  ccpci: "pct_cpci_all",
  attendance_hs: "attendance_hs_all",
  attend_90_hs: "chronic_absent_hs_all",
} as const;
export type SchoolMeasure = keyof typeof SCHOOL_MEASURES;

/** The SoQL for the measures, in the last few school years. */
export const sqrQuery = (sinceYear: number) => ({
  $select: "dbn, school_name, report_type, school_year, metric_variable_name, metric_value, comparison_group_average, number_of_students",
  $where: `school_year >= ${sinceYear} AND metric_variable_name IN (${Object.values(SCHOOL_MEASURES).map((m) => `'${m}'`).join(", ")})`,
  $limit: "1000000",
});

export async function buildSchools() {
  const since = new Date().getFullYear() - 4;
  const sqr = await pullSocrataFile(SQR_ID, "csv", sqrQuery(since), { dir: paths.raw("socrata", `${SQR_ID}-schools`) });
  const pts = await pullSocrataFile(SCHOOL_POINTS_ID, "geojson", { $limit: "10000" }, { dir: paths.raw("socrata", `${SCHOOL_POINTS_ID}-schools`) });
  const store = openStore();
  const { rows, locs, inNta } = await withSpatial(async (d) => {
    await d.run(`CREATE TEMP TABLE m AS SELECT trim(dbn) dbn, school_name, report_type, TRY_CAST(school_year AS INT) y, metric_variable_name v,
        TRY_CAST(metric_value AS DOUBLE) val, TRY_CAST(comparison_group_average AS DOUBLE) cmp, TRY_CAST(number_of_students AS INT) n
      FROM read_csv(${q(sqr.file)}, header = true, all_varchar = true) WHERE dbn IS NOT NULL`);
    // Each school's latest year with any measure, and its name and report type in that year.
    const rows = await d.all<{ dbn: string; name: string; type: string; y: number; v: string; val: number | null; cmp: number | null; n: number | null }>(`
      WITH last AS (SELECT dbn, max(y) y FROM m GROUP BY dbn)
      SELECT m.dbn, m.school_name name, m.report_type type, m.y, m.v, m.val, m.cmp, m.n FROM m JOIN last USING (dbn, y) ORDER BY m.dbn`);
    const locs = await d.all<{ dbn: string; name: string | null; lon: number; lat: number }>(`
      SELECT trim(ats_code) dbn, any_value(loc_name) name, round(any_value(ST_X(geom)), 5) lon, round(any_value(ST_Y(geom)), 5) lat
      FROM ST_Read(${q(pts.file)}) WHERE geom IS NOT NULL AND ats_code IS NOT NULL GROUP BY 1`);
    // The 2020 neighborhood each school stands in, so a neighborhood can show how its schools do.
    await d.run(`CREATE TEMP TABLE poly_nta AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))})`);
    const inNta = await d.all<{ dbn: string; nta: string | null }>(`
      WITH p AS (SELECT trim(ats_code) dbn, any_value(geom) g FROM ST_Read(${q(pts.file)}) WHERE geom IS NOT NULL AND ats_code IS NOT NULL GROUP BY 1)
      SELECT p.dbn, (SELECT any_value(geo_id) FROM poly_nta t WHERE ST_Contains(t.geom, p.g)) nta FROM p`);
    return { rows, locs, inNta };
  });

  const byVar = Object.fromEntries(Object.entries(SCHOOL_MEASURES).map(([k, v]) => [v, k])) as Record<string, SchoolMeasure>;
  const at = new Map(locs.map((l) => [l.dbn, l]));
  const r3 = (v: number | null) => (v == null ? null : Math.round(v * 1000) / 1000);
  const schools: Record<string, [string, string, number, number | null, number | null, Partial<Record<SchoolMeasure, [number | null, number | null, number | null]>>]> = {};
  for (const r of rows) {
    const s = (schools[r.dbn] ??= [r.name, r.type, r.y, at.get(r.dbn)?.lon ?? null, at.get(r.dbn)?.lat ?? null, {}]);
    const k = byVar[r.v];
    if (k) s[5][k] = [r3(r.val), r3(r.cmp), r.n];
  }
  // Schools with a place but no report this year (new or closed) are left out: nothing to show.
  const set = {
    v: 1,
    as_of: { [SQR_ID]: sqr.stamp, [SCHOOL_POINTS_ID]: pts.stamp },
    /** DBN -> [name, report type (EMS, HS, HST, EC, D75), school year, lon, lat, { measure: [value, comparison group average, students] }]. */
    schools,
    /** DBN -> the 2020 NTA its building stands in, for schools with a report. */
    nta: Object.fromEntries(inNta.filter((x) => x.nta && schools[x.dbn]).map((x) => [x.dbn, x.nta])),
    /** Measure key -> DOE metric variable. ela and math are average proficiency on DOE's 1–4.5 scale; the rest are shares from 0 to 1. */
    measures: SCHOOL_MEASURES,
  };
  const rel = await putHashed(store, "sets", "schools", "json", JSON.stringify(set));
  const n = Object.keys(schools).length;
  const placed = Object.values(schools).filter((s) => s[3] !== null).length;
  const root = await readPubJson<{ datasets: Record<string, unknown> }>(store, "manifest.json");
  const v = await publishSet(store, {
    dataset: "schools",
    source_updated_at: set.as_of,
    inputs: { [SQR_ID]: sqr.file.replace(paths.raw(), "raw"), [SCHOOL_POINTS_ID]: pts.file.replace(paths.raw(), "raw") },
    files: { set: rel, ...(await schoolAreas(store, schools)) },
    headline: { schools: n, placed },
    changes: { kind: "publish", summary: root?.datasets.schools ? "School measures refreshed" : `${n.toLocaleString("en-US")} public schools with their School Quality Report measures` },
  });
  log(`schools: ${n} schools (${placed} with a location); ${v}`);
}
