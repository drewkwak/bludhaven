// The Health Department's Environment and Health Data Portal, whole: every indicator it publishes
// (asthma visits, heat deaths, housing conditions, births, air, noise, ...) with every measure,
// geography and time period, from the portal's own open data repository (Apache-2.0).
//
// Shipped as an index (indicators, measures, time periods, place names and crosswalks) and one small
// file per indicator. Geographies stay as DOHMH publishes them (community district, UHF42, NTA,
// PUMA, borough, city); the index carries the lookups that bring them to our places: NTA -> community
// district, ZIP -> UHF42, 2020 PUMA -> community district.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { log } from "../log";
import { openStore, publishDataset, PUB, hash8 } from "../publish/publish";
import { cdOfNta } from "./environment";

interface Measure { MeasureID: number; MeasureName: string; MeasurementType: string; how_calculated?: string; Sources?: string; DisplayType?: string; AvailableGeoTypes?: string[] }
interface Indicator { IndicatorID: number; IndicatorName: string; IndicatorLabel?: string; IndicatorDescription?: string; Measures: Measure[] }
interface Period { TimePeriodID: number; TimePeriod: string; TimeType: string }
/** A data file: parallel arrays, one per field. */
export interface Columns { MeasureID: number[]; GeoType: string[]; GeoID: (string | number)[]; TimePeriodID: number[]; Value: (number | null)[]; DisplayValue?: (string | null)[] }

/** Geographies kept; the NYC Kids survey areas, harbor and evacuation zones are left out. */
export const EHDP_GEOS = ["Citywide", "Borough", "CD", "UHF42", "UHF34", "NTA2020", "NTA2010", "CDTA2020", "PUMA2020", "PUMA2010", "Subboro"];

const COUNTY_BORO: Record<string, string> = { "5": "BX", "47": "BK", "61": "MN", "81": "QN", "85": "SI" };
/** DOHMH's numeric 2020 NTA id (county FIPS without zeros, district, NTA: "50101") as the DCP code ("BX0101"). */
export function ntaCode(id: string) {
  const m = id.match(/^(5|47|61|81|85)(\d\d)(\d\d)$/);
  return m ? `${COUNTY_BORO[m[1]!]}${m[2]}${m[3]}` : null;
}

/** Plain text from the portal's HTML snippets. */
export const plain = (s: string | null | undefined) => (s ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** One indicator's data as measure -> geography type -> place -> [[period, value], ...], periods in time order. Suppressed values (DisplayValue set, Value empty) stay null. */
export function reshape(c: Columns, periodOrder: Map<number, number>, periodLabel: Map<number, string>) {
  const out: Record<string, Record<string, Record<string, [string, number | null][]>>> = {};
  const idx = c.MeasureID.map((_, i) => i).sort((a, b) => (periodOrder.get(c.TimePeriodID[a]!) ?? 0) - (periodOrder.get(c.TimePeriodID[b]!) ?? 0));
  for (const i of idx) {
    const g = c.GeoType[i]!;
    if (!EHDP_GEOS.includes(g)) continue;
    const v = c.Value[i];
    const row: [string, number | null] = [periodLabel.get(c.TimePeriodID[i]!) ?? String(c.TimePeriodID[i]), v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 1000) / 1000];
    (((out[c.MeasureID[i]!] ??= {})[g] ??= {})[String(c.GeoID[i])] ??= []).push(row);
  }
  return out;
}

async function get(path: string, dir: string) {
  const file = `${dir}/${path.replace(/\//g, "__")}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${config.ehdp.base}/${path}`, { signal: AbortSignal.timeout(300_000) }).catch((e) => e as Error);
    if (!(res instanceof Error) && res.ok) {
      const body = new Uint8Array(await res.arrayBuffer());
      await Bun.write(file, body);
      return body;
    }
    if (!(res instanceof Error) && res.status === 404) return null;
    if (attempt >= 4) throw new Error(`ehdp ${path}: ${res instanceof Error ? res.message : res.status}`);
    await Bun.sleep(2000 * 2 ** attempt);
  }
}

const csvRows = (b: Uint8Array | null) => (b ? new TextDecoder().decode(b).split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(",").map((s) => s.trim().replace(/^"|"$/g, ""))) : []);

export async function buildEhdp() {
  const stamp = new Date().toISOString().slice(0, 10);
  const dir = paths.raw("ehdp", stamp);
  await mkdir(dir, { recursive: true });
  const metaBytes = await get("indicators/metadata/metadata.json", dir);
  if (!metaBytes) throw new Error("ehdp: no metadata.json");
  const indicators = JSON.parse(new TextDecoder().decode(metaBytes)) as Indicator[];
  const periods = JSON.parse(new TextDecoder().decode((await get("indicators/metadata/TimePeriods.json", dir))!)) as Period[];
  const lookup = csvRows(await get("geography/GeoLookup.csv", dir));
  const zipUhf = csvRows(await get("geography/zcta_to_uhf.csv", dir));
  const pumaCd = csvRows(await get("geography/puma2020_to_cd.csv", dir));

  const periodOrder = new Map(periods.map((p, i) => [p.TimePeriodID, i]));
  const periodLabel = new Map(periods.map((p) => [p.TimePeriodID, p.TimePeriod]));
  const store = openStore();
  const base = `ehdp/${hash8(createHash("sha256").update(metaBytes).digest("hex") + stamp)}/`;
  const list: unknown[] = [];
  let files = 0;
  for (const ind of indicators) {
    const data = await get(`indicators/data/${ind.IndicatorID}.json`, dir);
    if (!data) continue;
    const parsed = JSON.parse(new TextDecoder().decode(data)) as Columns | Columns[];
    const cols = Array.isArray(parsed) ? parsed[0]! : parsed;
    const shaped = reshape(cols, periodOrder, periodLabel);
    if (!Object.keys(shaped).length) continue;
    await store.put(`${PUB}${base}ind/${ind.IndicatorID}.json`, JSON.stringify(shaped), "application/json");
    files++;
    list.push({
      id: ind.IndicatorID,
      name: ind.IndicatorName,
      about: plain(ind.IndicatorDescription),
      measures: ind.Measures.filter((m) => shaped[m.MeasureID]).map((m) => ({
        id: m.MeasureID, name: m.MeasureName, type: m.MeasurementType, display: m.DisplayType || null,
        geos: Object.keys(shaped[m.MeasureID]!), how: plain(m.how_calculated).slice(0, 300), source: plain(m.Sources),
      })),
    });
  }
  const names: Record<string, Record<string, string>> = {};
  for (const r of lookup) if (r[0] && EHDP_GEOS.includes(r[0]) && r[3]) (names[r[0]] ??= {})[r[3]] = r[4] ?? "";
  const ntas = Object.keys(names.NTA2020 ?? {}).map((id) => [id, ntaCode(id)] as const).filter((x): x is readonly [string, string] => x[1] !== null);
  const index = {
    v: 1,
    as_of: stamp,
    source: "NYC DOHMH Environment and Health Data Portal (nychealth/EHDP-data, Apache-2.0)",
    /** [{ id, name, about, measures: [{ id, name, type, display, geos, how, source }] }]; data in ind/<id>.json as measure -> geo type -> place -> [[period, value]]. */
    indicators: list,
    /** Geo type -> place id -> name. CD ids are DCP borough-district codes (101 = Manhattan 1). */
    names,
    /** DOHMH's NTA2020 id -> DCP NTA code ("50101" -> "BX0101"). */
    nta2020: Object.fromEntries(ntas),
    /** DCP 2020 NTA code -> community district id, for NTAs DOHMH reports. */
    nta_cd: Object.fromEntries(ntas.map(([, n]) => [n, cdOfNta(n)]).filter(([, c]) => c)),
    /** ZIP -> UHF42 code. */
    zip_uhf: Object.fromEntries(zipUhf.map((r) => [r[1], r[0]])),
    /** 2020 PUMA -> community districts it reports on. */
    puma2020_cd: pumaCd.reduce<Record<string, string[]>>((a, [p, c]) => ((a[p!] ??= []).push(c!), a), {}),
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");

  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as { datasets: Record<string, unknown> };
  const v = await publishDataset(store, {
    dataset: "ehdp",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { ehdp: stamp },
    watermark: null,
    inputs: { ehdp: dir.replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, ind: `${base}ind/` },
    headline: { indicators: files, measures: list.reduce((a: number, i) => a + (i as { measures: unknown[] }).measures.length, 0) },
    changes: { kind: "publish", summary: root.datasets.ehdp ? "Environment and Health Data Portal refreshed" : `${files} health and environment indicators from the Health Department` },
  });
  log(`ehdp: ${files} indicators; ${v}`);
}
