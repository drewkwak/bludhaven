// Generates point-source configs and catalog entries for the inventory's tier 2 (hundreds of
// datasets), from the inventory CSV plus each dataset's column list on its portal.
//
//   bun pipeline points:tier2 <inventory.csv>
//
// Writes (all generated, do not edit by hand):
//   packages/pipeline/src/sources/points/tier2.points.gen.json   pipeline configs
//   packages/catalog/src/tier2.index.gen.json                    id, name, domain, tier (client bundle)
//   packages/catalog/src/tier2.details.gen.json                  source, url, cadence, notes (lazy)
//   .data/work/tier2-skipped.json                                why the rest were left out
//
// Rules: place by latitude/longitude columns, else a point column, else BBL, BIN or ZIP. Date is
// the inventory's date column when the portal types it as a calendar date; otherwise the dataset
// is a snapshot. Category is the first inventory category column that is plain text and not about
// a person. Names, contact details and person attributes are never selected.
import { resolve } from "node:path";
import { config, paths } from "../../config";
import { log } from "../../log";
import type { Loc, PointSource } from "./sources";

interface Col { fieldName: string; dataTypeName: string }
export interface Tier2Detail { id: string; name: string; source: string; sourceUrl: string; geography: string; cadence: string; licence: string; domain: string; notes: string }

const PERSON = /(^|_)(first|last|middle|full)?_?name|owner|contact|phone|telephone|email|e_mail|address|street|house|apt|apartment|unit_no|respondent|applicant|permittee|licensee|filer|agent|perp|vic_|susp_|race|ethnic|gender|sex|age_group|dob$|birth|ssn|signature|website|url|fax|mailing|zip|city|state$|county/i;
const LAT = /^(latitude|lat|gis_latitude|y_lat|.*_latitude|latitude_.*|lat_.*)$/i;
const LON = /^(longitude|lon|long|lng|gis_longitude|x_lon|.*_longitude|longitude_.*|lon_.*|long_.*)$/i;

export function pickLoc(cols: Col[]): Loc | null {
  const num = (c: Col) => c.dataTypeName === "number" || c.dataTypeName === "text";
  const lat = cols.find((c) => LAT.test(c.fieldName) && num(c) && !c.fieldName.startsWith(":"));
  const lon = cols.find((c) => LON.test(c.fieldName) && num(c) && !c.fieldName.startsWith(":"));
  if (lat && lon) return { kind: "latlon", lat: lat.fieldName, lon: lon.fieldName };
  const pt = cols.find((c) => c.dataTypeName === "point" || c.dataTypeName === "location");
  if (pt) return { kind: "point", col: pt.fieldName };
  const bbl = cols.find((c) => /^(bbl|base_bbl|borough_block_lot|bbl_10)$/i.test(c.fieldName));
  if (bbl) return { kind: "bblcol", bbl: bbl.fieldName };
  const boro = cols.find((c) => /^(boro|borough|borocode|boro_code|boroid)$/i.test(c.fieldName));
  const block = cols.find((c) => /^block$/i.test(c.fieldName));
  const lot = cols.find((c) => /^lot$/i.test(c.fieldName));
  if (boro && block && lot) return { kind: "bbl", boro: boro.fieldName, block: block.fieldName, lot: lot.fieldName };
  const bin = cols.find((c) => /^(bin|bin__|bin_number|building_identification_number)$/i.test(c.fieldName));
  if (bin) return { kind: "bin", bin: bin.fieldName };
  const zip = cols.find((c) => /^(zip|zipcode|zip_code|postcode|postal_code|incident_zip|zip_code_5)$/i.test(c.fieldName));
  if (zip) return { kind: "zip", zip: zip.fieldName };
  return null;
}

export function pickCat(cols: Col[], candidates: string[], privacy: Set<string>) {
  for (const name of candidates) {
    const c = cols.find((x) => x.fieldName === name);
    if (c && c.dataTypeName === "text" && !privacy.has(name) && !PERSON.test(name)) return name;
  }
  return undefined;
}

const DOMAINS: [RegExp, string][] = [
  [/housing|buildings|development/i, "housing"], [/health|environment|energy/i, "health"], [/education|school/i, "education"],
  [/transit|transportation/i, "transit"], [/business|economic/i, "business"], [/safety|police/i, "safety"],
  [/social|human services/i, "social"], [/recreation|parks/i, "health"], [/quality of life/i, "311"],
];
export const domainFor = (themes: string, category: string) =>
  DOMAINS.find(([rx]) => rx.test(themes.split(";")[0] ?? ""))?.[1] ?? DOMAINS.find(([rx]) => rx.test(category))?.[1] ?? "government";

export const keyFor = (name: string, taken: Set<string>) => {
  const words = name.toLowerCase().replace(/\(.*?\)/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().split(" ");
  let base = "";
  for (const w of words) if ((base ? base.length + 1 : 0) + w.length <= 32) base = base ? `${base}-${w}` : w; else break;
  let k = base || "dataset";
  for (let i = 2; taken.has(k); i++) k = `${base}-${i}`;
  taken.add(k);
  return k;
};

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i] ?? ""])));
}

const portalOf = (p: string): { portal: "nyc" | "nys" | "nyshealth"; domain: string } =>
  p.includes("health.data.ny.gov") ? { portal: "nyshealth", domain: config.socrata.nysHealthDomain }
  : p.includes("data.ny.gov") ? { portal: "nys", domain: config.socrata.nysDomain }
  : { portal: "nyc", domain: config.socrata.domain };

export async function generateTier2(csvPath: string) {
  const inv = parseCsv(await Bun.file(csvPath).text()).filter((r) => r.tier === "2");
  const existing = new Set((await import("./sources")).TIER1_SOURCES.flatMap((s) => s.parts.map((p) => p.id)));
  const taken = new Set((await import("./sources")).TIER1_SOURCES.map((s) => s.dataset));
  const sources: PointSource[] = [];
  const index: { id: string; name: string; domain: string; tier: number }[] = [];
  const details: Record<string, Tier2Detail> = {};
  const skipped: { id: string; name: string; why: string }[] = [];
  const thisYear = new Date().getFullYear();
  for (const r of inv) {
    const id = r.id!;
    if (existing.has(id)) { skipped.push({ id, name: r.name!, why: "already a dataset" }); continue; }
    const { portal, domain } = portalOf(r.portal!);
    let cols: Col[];
    try {
      const v = (await (await fetch(`${domain}/api/views/${id}.json`, { signal: AbortSignal.timeout(60_000) })).json()) as { columns?: Col[]; viewType?: string };
      cols = (v.columns ?? []).filter((c) => !c.fieldName.startsWith(":@"));
    } catch (e) {
      skipped.push({ id, name: r.name!, why: `metadata unreachable (${String(e).slice(0, 80)})` });
      continue;
    }
    if (!cols.length) { skipped.push({ id, name: r.name!, why: "not a table (no columns)" }); continue; }
    const loc = pickLoc(cols);
    if (!loc) { skipped.push({ id, name: r.name!, why: `no location column (geo keys: ${r.geo_keys || "none"})` }); continue; }
    const dcol = cols.find((c) => c.fieldName === r.date_column && c.dataTypeName === "calendar_date");
    const privacy = new Set((r.privacy_columns ?? "").split(",").map((x) => x.trim()).filter(Boolean));
    const cat = pickCat(cols, (r.category_columns ?? "").split(",").map((x) => x.trim()).filter(Boolean), privacy);
    const rows = Number(r.rows || 0);
    const minYear = Number((r.date_min ?? "").slice(0, 4)) || 2000;
    const from = Math.min(thisYear, Math.max(2000, minYear));
    const key = keyFor(r.name!, taken);
    sources.push({
      dataset: key, name: r.name!,
      parts: [{ id, ...(portal === "nyc" ? {} : { portal }) }],
      date: dcol ? { col: dcol.fieldName, kind: "date" } : null,
      loc, ...(cat ? { cat } : {}), topK: 6,
      measures: { records: "count" }, from,
      ...(rows > 3_000_000 ? { grain: "year" as const } : {}),
      ...(dcol && rows < 400_000 ? { whole: true } : {}),
    });
    index.push({ id: key, name: r.name!, domain: domainFor(r.themes ?? "", r.category ?? ""), tier: 2 });
    details[key] = {
      id: key, name: r.name!, source: r.agency || "NYC Open Data",
      sourceUrl: `${domain}/d/${id}`, geography: loc.kind === "zip" ? "ZIPs" : "Census tracts, NTAs, ZIPs",
      cadence: r.update_freq || "As published", licence: portal === "nyc" ? "NYC Open Data, attribution requested" : "NY Open Data, attribution requested",
      domain: domainFor(r.themes ?? "", r.category ?? ""),
      notes: [r.entity && `One row: ${r.entity}.`, dcol ? `Counted by ${dcol.fieldName.replace(/_/g, " ")}${cat ? ` and ${cat.replace(/_/g, " ")}` : ""}.` : `A snapshot of the current file${cat ? `, by ${cat.replace(/_/g, " ")}` : ""}.`, r.coverage_gaps]
        .filter(Boolean).join(" "),
    };
    log(`${key}: ${loc.kind}${dcol ? `, ${dcol.fieldName}` : ", snapshot"}${cat ? `, by ${cat}` : ""}`);
  }
  const here = resolve(import.meta.dir);
  const cat = resolve(config.root, "packages/catalog/src");
  await Bun.write(`${here}/tier2.points.gen.json`, JSON.stringify(sources, null, 1) + "\n");
  await Bun.write(`${cat}/tier2.index.gen.json`, JSON.stringify(index) + "\n");
  await Bun.write(`${cat}/tier2.details.gen.json`, JSON.stringify(details, null, 1) + "\n");
  await Bun.write(paths.work("tier2-skipped.json"), JSON.stringify(skipped, null, 1));
  log(`tier 2: ${sources.length} sources, ${skipped.length} skipped`);
}
