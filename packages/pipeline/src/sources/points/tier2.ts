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
import { badCategoryName, cleanName, domainByName, fallbackCategory, fallbackDate, isArchived, portalCategoryOk, type PortalCol } from "./quality";
import type { CompactTier2Detail } from "../../../../catalog/src/details";
import { hydrateTier2Point, type CompactTier2Point, type Loc, type PointSource } from "./sources";

type Col = PortalCol;
export interface Tier2Detail { id: string; name: string; source: string; sourceUrl: string; geography: string; cadence: string; licence: string; domain: string; notes: string }

export function compactTier2Point(s: PointSource): CompactTier2Point {
  const part = s.parts[0]!;
  return {
    dataset: s.dataset,
    id: part.id,
    ...(part.portal === "nys" || part.portal === "nyshealth" ? { portal: part.portal } : {}),
    ...(s.date ? { date: s.date.col } : {}),
    loc: s.loc,
    ...(s.cat ? { cat: s.cat } : {}),
    ...(s.from !== 2000 ? { from: s.from } : {}),
    ...(s.grain === "year" ? { grain: "year" as const } : {}),
    ...(s.whole ? { whole: true as const } : {}),
  };
}

export function compactTier2Detail(d: Tier2Detail): CompactTier2Detail {
  const pid = d.sourceUrl.slice(d.sourceUrl.lastIndexOf("/") + 1);
  const portal = d.sourceUrl.includes("health.data.ny.gov") ? "nyshealth" : d.sourceUrl.includes("data.ny.gov") ? "nys" : undefined;
  return {
    name: d.name,
    source: d.source,
    pid,
    ...(portal ? { portal } : {}),
    ...(d.geography === "ZIPs" ? { zip: true as const } : {}),
    cadence: d.cadence,
    notes: d.notes,
  };
}

function hydrateDetailForRefine(id: string, d: CompactTier2Detail, domain: string): Tier2Detail {
  const dom = d.portal === "nyshealth" ? config.socrata.nysHealthDomain : d.portal === "nys" ? config.socrata.nysDomain : config.socrata.domain;
  return {
    id,
    name: d.name,
    source: d.source,
    sourceUrl: `${dom}/d/${d.pid}`,
    geography: d.zip ? "ZIPs" : "Census tracts, NTAs, ZIPs",
    cadence: d.cadence,
    licence: d.portal ? "NY Open Data, attribution requested" : "NYC Open Data, attribution requested",
    domain,
    notes: d.notes,
  };
}

export const PERSON = /(^|_)(first|last|middle|full)?_?name|middle_initial|initial$|liaison|owner|contact|phone|telephone|email|e_mail|address|street|house|apt|apartment|unit_no|respondent|applicant|permittee|licensee|filer|agent|perp|vic_|susp_|race|ethnic|gender|sex|age_group|dob$|birth|ssn|signature|website|url|fax|mailing|zip|city|state$|county/i;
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

/**
 * The inventory's first usable category column, else the best-looking type/status/class column.
 * Usable: plain text, not about a person, not a date, number, identifier or place, and (when the
 * portal summarises the column) a modest number of values that cover most rows.
 */
export function pickCat(cols: Col[], candidates: string[], privacy: Set<string>) {
  const blocked = (name: string) => privacy.has(name) || PERSON.test(name);
  for (const name of candidates) {
    const c = cols.find((x) => x.fieldName === name);
    if (c && c.dataTypeName === "text" && !blocked(name) && !badCategoryName(name) && portalCategoryOk(c)) return name;
  }
  return fallbackCategory(cols, blocked);
}

const DOMAINS: [RegExp, string][] = [
  [/housing|buildings|development/i, "housing"], [/health|environment|energy/i, "health"], [/education|school/i, "education"],
  [/transit|transportation/i, "transit"], [/business|economic/i, "business"], [/safety|police/i, "safety"],
  [/social|human services/i, "social"], [/recreation|parks/i, "health"], [/quality of life/i, "311"],
];
export const domainFor = (themes: string, category: string, name = "") =>
  domainByName(name) ?? DOMAINS.find(([rx]) => rx.test(themes.split(";")[0] ?? ""))?.[1] ?? DOMAINS.find(([rx]) => rx.test(category))?.[1] ?? "government";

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
  // Keys are URLs and layer ids: a dataset keeps the key it was first given.
  const here = resolve(import.meta.dir);
  const prevKeys = new Map<string, string>();
  try {
    for (const s of (await Bun.file(`${here}/tier2.points.gen.json`).json()) as CompactTier2Point[]) prevKeys.set(s.id, s.dataset);
  } catch {}
  for (const k of prevKeys.values()) taken.add(k);
  const sources: PointSource[] = [];
  const index: { id: string; name: string; domain: string; tier: number; archived?: true }[] = [];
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
    const dname = cols.find((c) => c.fieldName === r.date_column && c.dataTypeName === "calendar_date")?.fieldName ?? fallbackDate(cols);
    const dcol = dname ? cols.find((c) => c.fieldName === dname) : undefined;
    const privacy = new Set((r.privacy_columns ?? "").split(",").map((x) => x.trim()).filter(Boolean));
    const cat = pickCat(cols, (r.category_columns ?? "").split(",").map((x) => x.trim()).filter(Boolean), privacy);
    const rows = Number(r.rows || 0);
    const minYear = Number((r.date_min ?? "").slice(0, 4)) || 2000;
    const from = Math.min(thisYear, Math.max(2000, minYear));
    const key = prevKeys.get(id) ?? keyFor(r.name!, taken);
    const name = cleanName(r.name!);
    const domainName = domainFor(r.themes ?? "", r.category ?? "", r.name);
    const archived = isArchived(r.name!, r.data_updated ?? "");
    sources.push({
      dataset: key, name,
      parts: [{ id, ...(portal === "nyc" ? {} : { portal }) }],
      date: dcol ? { col: dcol.fieldName, kind: "date" } : null,
      loc, ...(cat ? { cat } : {}), topK: 6,
      measures: { records: "count" }, from,
      ...(rows > 3_000_000 ? { grain: "year" as const } : {}),
      ...(dcol && rows < 400_000 ? { whole: true } : {}),
    });
    index.push({ id: key, name, domain: domainName, tier: 2, ...(archived ? { archived: true } : {}) });
    details[key] = {
      id: key, name, source: r.agency || "NYC Open Data",
      sourceUrl: `${domain}/d/${id}`, geography: loc.kind === "zip" ? "ZIPs" : "Census tracts, NTAs, ZIPs",
      cadence: r.update_freq || "As published", licence: portal === "nyc" ? "NYC Open Data, attribution requested" : "NY Open Data, attribution requested",
      domain: domainName,
      notes: [archived && `No longer updated${r.data_updated ? ` (last change ${r.data_updated.slice(0, 10)})` : ""}.`, r.entity && `One row: ${r.entity}.`, dcol ? `Counted by ${dcol.fieldName.replace(/_/g, " ")}${cat ? ` and ${cat.replace(/_/g, " ")}` : ""}.` : `A snapshot of the current file${cat ? `, by ${cat.replace(/_/g, " ")}` : ""}.`, r.coverage_gaps]
        .filter(Boolean).join(" "),
    };
    log(`${key}: ${loc.kind}${dcol ? `, ${dcol.fieldName}` : ", snapshot"}${cat ? `, by ${cat}` : ""}`);
  }
  const cat = resolve(config.root, "packages/catalog/src");
  const drop = dedupe(sources, new Map(inv.map((r) => [r.id!, r])));
  for (const [k, kept] of drop) {
    skipped.push({ id: sources.find((s) => s.dataset === k)!.parts[0]!.id, name: k, why: `duplicate of ${kept}` });
    delete details[k];
  }
  sources.splice(0, sources.length, ...sources.filter((s) => !drop.has(s.dataset)));
  index.splice(0, index.length, ...index.filter((e) => !drop.has(e.id)));
  for (const s of sources) { const e = index.find((x) => x.id === s.dataset); if (e) e.name = s.name; }
  disambiguate(index);
  for (const e of index) { details[e.id]!.name = e.name; const s = sources.find((x) => x.dataset === e.id); if (s) s.name = e.name; }
  await Bun.write(`${here}/tier2.points.gen.json`, JSON.stringify(sources.map(compactTier2Point)) + "\n");
  await Bun.write(`${cat}/tier2.index.gen.json`, JSON.stringify(index) + "\n");
  await Bun.write(`${cat}/tier2.details.gen.json`, JSON.stringify(Object.fromEntries(Object.entries(details).map(([k, d]) => [k, compactTier2Detail(d)]))) + "\n");
  await Bun.write(paths.work("tier2-skipped.json"), JSON.stringify(skipped, null, 1));
  log(`tier 2: ${sources.length} sources, ${skipped.length} skipped`);
}

/**
 * Two portal tables with the same name. From the same agency they are copies of one thing: the dated
 * one with more rows (then more views) stays and the rest are dropped. From different agencies both
 * stay, named by agency.
 */
export function dedupe(sources: PointSource[], inv: Map<string, Record<string, string>>) {
  const byName = new Map<string, PointSource[]>();
  for (const s of sources) byName.set(s.name.toLowerCase(), [...(byName.get(s.name.toLowerCase()) ?? []), s]);
  const drop = new Map<string, string>();
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const row = (s: PointSource) => inv.get(s.parts[0]!.id) ?? {};
    const agencies = new Set(group.map((s) => row(s).agency ?? ""));
    if (agencies.size === group.length) {
      for (const s of group) if (row(s).agency) s.name = `${s.name} (${row(s).agency})`;
      continue;
    }
    const rank = (s: PointSource) => [s.date ? 1 : 0, Number(row(s).rows || 0), Number(row(s).views || 0)];
    const sorted = [...group].sort((a, b) => { const x = rank(a), y = rank(b); return y[0]! - x[0]! || y[1]! - x[1]! || y[2]! - x[2]!; });
    for (const s of sorted.slice(1)) drop.set(s.dataset, sorted[0]!.dataset);
  }
  return drop;
}

/** Historical copies keep "(historical)" when their cleaned name would match a live dataset's. */
export function disambiguate<T extends { name: string; archived?: true }>(entries: T[]) {
  const live = new Set(entries.filter((e) => !e.archived).map((e) => e.name.toLowerCase()));
  for (const e of entries) if (e.archived && !e.name.endsWith("(historical)") && live.has(e.name.toLowerCase())) e.name = `${e.name} (historical)`;
  return entries;
}

/**
 * Re-applies the quality rules to the generated files without the portal (no network): drops
 * category columns that are dates, numbers, identifiers, places or people; cleans names; puts each
 * dataset in the domain its name says; flags datasets that are no longer updated; drops duplicates.
 * Keys never change.
 *
 *   bun pipeline points:tier2:refine <inventory.csv>
 */
export async function refineTier2(csvPath: string) {
  const inv = new Map(parseCsv(await Bun.file(csvPath).text()).map((r) => [r.id!, r]));
  const here = resolve(import.meta.dir);
  const catDir = resolve(config.root, "packages/catalog/src");
  const index = (await Bun.file(`${catDir}/tier2.index.gen.json`).json()) as { id: string; name: string; domain: string; tier: number; archived?: true }[];
  const byId = new Map(index.map((e) => [e.id, e]));
  const sources = ((await Bun.file(`${here}/tier2.points.gen.json`).json()) as CompactTier2Point[]).map((c) => hydrateTier2Point(c, byId.get(c.dataset)?.name ?? c.dataset));
  const rawDetails = (await Bun.file(`${catDir}/tier2.details.gen.json`).json()) as Record<string, CompactTier2Detail>;
  const details: Record<string, Tier2Detail> = Object.fromEntries(
    Object.entries(rawDetails).map(([k, d]) => [k, hydrateDetailForRefine(k, d, byId.get(k)?.domain ?? "government")]),
  );
  let dropped = 0;
  for (const s of sources) {
    const r = inv.get(s.parts[0]!.id);
    const rawName = r?.name ?? s.name;
    if (s.cat && (badCategoryName(s.cat) || PERSON.test(s.cat))) {
      log(`${s.dataset}: category ${s.cat} dropped`);
      delete s.cat;
      dropped++;
    }
    s.name = cleanName(rawName);
    const e = index.find((x) => x.id === s.dataset);
    const det = details[s.dataset];
    if (!e || !det) continue;
    const archived = isArchived(rawName, r?.data_updated ?? "");
    e.domain = domainFor(r?.themes ?? "", r?.category ?? "", rawName);
    if (archived) e.archived = true; else delete e.archived;
    det.domain = e.domain;
    // Notes are rebuilt from the same parts the generator uses.
    const dcol = s.date?.col;
    det.notes = [
      archived && `No longer updated${r?.data_updated ? ` (last change ${r.data_updated.slice(0, 10)})` : ""}.`,
      r?.entity && `One row: ${r.entity}.`,
      dcol ? `Counted by ${dcol.replace(/_/g, " ")}${s.cat ? ` and ${s.cat.replace(/_/g, " ")}` : ""}.` : `A snapshot of the current file${s.cat ? `, by ${s.cat.replace(/_/g, " ")}` : ""}.`,
      r?.coverage_gaps,
    ].filter(Boolean).join(" ");
  }
  const drop = dedupe(sources, inv);
  for (const [k, kept] of drop) log(`${k}: duplicate of ${kept}, dropped`);
  const keptSources = sources.filter((s) => !drop.has(s.dataset));
  const keptIndex = index.filter((e) => !drop.has(e.id));
  for (const k of drop.keys()) delete details[k];
  for (const s of keptSources) { const e = keptIndex.find((x) => x.id === s.dataset); if (e) e.name = s.name; }
  disambiguate(keptIndex);
  for (const e of keptIndex) { details[e.id]!.name = e.name; const s = keptSources.find((x) => x.dataset === e.id); if (s) s.name = e.name; }
  await Bun.write(`${here}/tier2.points.gen.json`, JSON.stringify(keptSources.map(compactTier2Point)) + "\n");
  await Bun.write(`${catDir}/tier2.index.gen.json`, JSON.stringify(keptIndex) + "\n");
  await Bun.write(`${catDir}/tier2.details.gen.json`, JSON.stringify(Object.fromEntries(Object.entries(details).map(([k, d]) => [k, compactTier2Detail(d)]))) + "\n");
  log(`tier 2 refined: ${dropped} category columns dropped, ${keptIndex.filter((e) => e.archived).length} archived, ${drop.size} duplicates dropped`);
}
