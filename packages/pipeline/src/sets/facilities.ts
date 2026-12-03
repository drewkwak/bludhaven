// bun pipeline sets:facilityplaces. The city's Facilities Database (DCP's FacDB, NYC Open Data ji82-xba5)
// as named points, so "daycares in Crown Heights" or "senior centers in the Bronx" is answered with
// the places themselves (lib/kindPlaces) instead of a shaded count by area. Kinds are the database's
// own facility types, so a new type answers with no change in the app. Types that are someone's home
// or a residence are never published (@bludhaven/schema/facilities PRIVATE_TYPE).
import {
  facilityKey,
  FACILITY_MIN,
  PRIVATE_TYPE,
  type FacilityKind,
  type FacilityRow,
  type FacilitySet,
} from "@bludhaven/schema/facilities";
import { log } from "../log";
import { openStore, publishDataset, putHashed } from "../publish/publish";
import { config } from "../config";
import { pull, str, type Want } from "./projects";

export const FACDB = "ji82-xba5";
/** The State Liquor Authority's active licenses (data.ny.gov), each with its premises' point. */
export const SLA = "9s3h-dpkz";
const SLA_WANT: Want = {
  dba: ["dba"],
  legal: ["legalname"],
  type: ["description"],
  address: ["actualaddressofpremises"],
  city: ["city"],
  county: ["premisescounty"],
  geo: ["georeference"],
};
/** A legal name that is a company, not a person licensed in their own name. */
const COMPANY = /\b(inc|llc|l\.l\.c|corp|corporation|co|company|ltd|lp|llp|pllc|group|enterprises?|holdings?|associates|partners|restaurant|bar|tavern|cafe|grill|pub|lounge|club|wine|liquors?|deli|market|foods?|bistro|kitchen)\b\.?/i;

/** SLA rows in the database's shape: the trade name (or a company's legal name), its license kind and point. */
export function slaRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.flatMap((r) => {
    const g = r.geo as { coordinates?: [number, number] } | string | undefined;
    const c = typeof g === "string" ? (JSON.parse(g) as { coordinates?: [number, number] }).coordinates : g?.coordinates;
    const legal = clean(r.legal, 120);
    const name = clean(r.dba, 120) || (COMPANY.test(legal) ? legal : "");
    const type = clean(r.type, 60);
    if (!c || !name || !type) return [];
    return [{ name, type: `Liquor license: ${type}`, address: r.address, boro: r.city, lon: c[0], lat: c[1] }];
  });
}

const WANT: Want = {
  name: ["facname"],
  type: ["factype"],
  address: ["address"],
  boro: ["boro", "borough"],
  lat: ["latitude"],
  lon: ["longitude"],
};

const clean = (v: unknown, max: number) => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s && s !== "undefined" && s !== "null" ? s.slice(0, max) : "";
};

const inCity = (lon: number, lat: number) =>
  Number.isFinite(lon) && Number.isFinite(lat) && lon > -74.3 && lon < -73.6 && lat > 40.45 && lat < 40.95;

/** "DAY CARE" → "Day Care"; short words stay as written ("NYPD" stays "NYPD"). */
export const labelOf = (type: string) =>
  type
    .toLowerCase()
    .replace(/\b([a-z])([a-z]*)/g, (_, a: string, b: string) => a.toUpperCase() + b)
    .replace(/\b(Nypd|Fdny|Nycha|Doe|Dycd|Hra|Dhs|Acs|Omh|Oasas|Snap|Wic|Hiv|Aids|K-?12)\b/g, (w) => w.toUpperCase());

/** The set from the database's rows: private types out, kinds with too few places out. */
export function facilitySet(src: Record<string, unknown>[], asOf: string): FacilitySet {
  const kept: { lon: number; lat: number; name: string; type: string; address: string }[] = [];
  for (const r of src) {
    const type = clean(r.type, 80);
    const name = clean(r.name, 120);
    const lon = Number(r.lon);
    const lat = Number(r.lat);
    if (!type || !name || PRIVATE_TYPE.test(type) || !inCity(lon, lat)) continue;
    const street = clean(r.address, 100);
    const boro = clean(r.boro, 20);
    kept.push({ lon, lat, name, type, address: street ? [street, boro].filter(Boolean).join(", ") : "" });
  }
  const counts = new Map<string, number>();
  for (const k of kept) counts.set(k.type, (counts.get(k.type) ?? 0) + 1);
  const types = [...counts]
    .filter(([, n]) => n >= FACILITY_MIN)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const index = new Map(types.map(([t], i) => [t, i]));
  const kinds: FacilityKind[] = types.map(([t, n]) => [facilityKey(t), labelOf(t), n, n]);
  const rows: FacilityRow[] = kept
    .filter((k) => index.has(k.type))
    .map((k): FacilityRow => [
      Math.round(k.lon * 1e6) / 1e6,
      Math.round(k.lat * 1e6) / 1e6,
      k.name,
      index.get(k.type)!,
      k.address,
    ])
    .sort((a, b) => a[3] - b[3] || a[2].localeCompare(b[2]) || a[0] - b[0]);
  return { v: 1, as_of: asOf, kinds, rows };
}

export async function buildFacilities() {
  const src = await pull(FACDB, WANT, () => "1=1");
  const sla = await pull(
    SLA,
    SLA_WANT,
    (c) => `upper(trim(${c.county})) in ('KINGS','QUEENS','NEW YORK','BRONX','RICHMOND')`,
    config.socrata.nysDomain,
  );
  const set = facilitySet([...src.rows, ...slaRows(sla.rows)], src.stamp);
  if (set.rows.length < 5000) throw new Error(`facilities: only ${set.rows.length} rows, expected about 30,000`);
  const store = openStore();
  const rel = await putHashed(store, "sets", "facilityplaces", "json", JSON.stringify(set));
  const v = await publishDataset(store, {
    dataset: "facilityplaces",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { facilityplaces: src.stamp, liquor_licenses: sla.stamp },
    watermark: null,
    inputs: { facilityplaces: FACDB, liquor_licenses: SLA },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: rel },
    headline: { facilities: set.rows.length, kinds: set.kinds.length },
    changes: {
      kind: "publish",
      summary: `${set.rows.length.toLocaleString("en-US")} facilities of ${set.kinds.length} kinds`,
    },
  });
  log(`facilityplaces: ${set.rows.length} in ${set.kinds.length} kinds; ${v}`);
}
