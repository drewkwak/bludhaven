// Lot-level sources for building pages. Each is pulled already grouped by Socrata (lot x month,
// plus a category for some), like the point datasets, but keyed by BBL so every count lands on its
// building. Sources the point pipeline already pulls by lot (DOB violations, ECB, DOB NOW filings,
// DOB complaints, rolling sales) are read from those raw files instead of pulled twice.
//
// Person-name columns are never selected, with one reviewed exception: PLUTO's ownername, which the
// build publishes only under the owner-display rule in docs/adr/0011-building-owners.md.
import type { LaneKey } from "@bludhaven/schema/building";
import type { DateCol, Loc, PointSource } from "../sources/points/sources";
import { RESIDENTIAL_EVICTION } from "../sources/socrata/evictions";

export interface LotSource {
  lane: LaneKey;
  /** The event key the counts land under, when not the lane itself ("hpdviol.open"). */
  key?: string;
  /** Raw folder name, when one source is pulled twice (raw/buildings/<dir>/). */
  dir?: string;
  id: string;
  date: DateCol;
  loc: Loc;
  cat?: string;
  where?: string;
  from: number;
  to?: number;
  /** Pull a year one month at a time (311). */
  chunk?: "month";
  /** Sums packed beside the count under "<key>.<measure>" (LANE_MEASURES). */
  sums?: Record<string, `sum:${string}`>;
  /** A status that changes after the fact (open violations): every year is pulled again each time. */
  snapshot?: boolean;
}

/** Pulled for building pages (raw/buildings/<id>/<year>.csv). */
export const LOT_PULLS: LotSource[] = [
  { lane: "hpdviol", id: "wvxf-dwi5", date: { col: "novissueddate", kind: "date" }, loc: { kind: "bblcol", bbl: "bbl" }, cat: "class", from: 2010 },
  // By major category (HEAT/HOT WATER, PLUMBING, ...) as hpdcomp:<CATEGORY>, so heat can be told apart.
  { lane: "hpdcomp", id: "ygpa-z7cr", date: { col: "received_date", kind: "date" }, loc: { kind: "bblcol", bbl: "bbl" }, cat: "major_category", from: 2014 },
  // Still-open violations by the month issued: a snapshot, pulled again in full each time.
  { lane: "hpdviol", key: "hpdviol.open", dir: "wvxf-dwi5-open", id: "wvxf-dwi5", date: { col: "novissueddate", kind: "date" }, loc: { kind: "bblcol", bbl: "bbl" }, cat: "class",
    from: 2000, where: "violationstatus = 'Open'", snapshot: true },
  { lane: "litig", id: "59kj-x8nc", date: { col: "caseopendate", kind: "date" }, loc: { kind: "bblcol", bbl: "bbl" }, from: 2010 },
  { lane: "evict", id: "6z8x-wfk4", date: { col: "executed_date", kind: "date" }, loc: { kind: "bblcol", bbl: "bbl" }, from: 2017,
    where: RESIDENTIAL_EVICTION },
  { lane: "permits", id: "ipu4-2q9a", date: { col: "issuance_date", kind: "mdy" }, loc: { kind: "bbl", boro: "borough", block: "block", lot: "lot" }, from: 2000 },
  { lane: "permits", id: "rbx6-tga4", date: { col: "issued_date", kind: "date" }, loc: { kind: "bbl", boro: "borough", block: "block", lot: "lot" }, from: 2016 },
  // A condo apartment sells as its unit lot; `bbl` (text) is the condo's billing lot, where its page is.
  { lane: "sales", id: "w2pb-icbu", date: { col: "sale_date", kind: "date" }, loc: { kind: "bbl", boro: "borough", block: "block", lot: "lot", billing: "bbl" }, from: 2016, to: 2025,
    where: "sale_price > 10000", sums: { usd: "sum:sale_price" } },
  // One filing per building a year (periods run November to October).
  { lane: "bedbug", id: "wz6d-d3jb", date: { col: "filing_date", kind: "date" }, loc: { kind: "bblcol", bbl: "bbl" }, from: 2018,
    // One filing has claimed about 415,000 dwelling units every year since 2023 (95% of the city's
    // infested units); counts that large are typos, so they are left out, as the bedbugs map does.
    where: "(of_dwelling_units IS NULL OR of_dwelling_units < 5000) AND (infested_dwelling_unit_count IS NULL OR infested_dwelling_unit_count < 5000)",
    sums: { units: "sum:infested_dwelling_unit_count" } },
  // bbl is often empty here; boro_code, block and lot are not. Baiting, stoppages and cleanups are not inspections.
  { lane: "rodent", id: "p937-wjvj", date: { col: "inspection_date", kind: "date" }, loc: { kind: "bbl", boro: "boro_code", block: "block", lot: "lot" }, cat: "result",
    from: 2010, where: "upper(inspection_type) in ('INITIAL', 'COMPLIANCE')" },
  { lane: "311", id: "erm2-nwe9", date: { col: "created_date", kind: "date" }, loc: { kind: "bblcol", bbl: "bbl" }, from: 2020, chunk: "month",
    where: "bbl IS NOT NULL" },
];

/**
 * DOB complaint categories that jump after a building sale (studies/building-sales-and-construction):
 * work without a permit in an occupied building (7J), work past a stop-work order (86), a tenant safety
 * inspection (6V), no permit (05) and illegal after-hours work (04).
 */
export const DOB_CONSTRUCTION = ["7J", "86", "6V", "05", "04"] as const;

/** Already pulled by lot or building for the point datasets (raw/points/<id>/<year>.csv). */
export const LOT_REUSE: { lane: LaneKey; id: string; sums?: Record<string, string>; cats?: readonly string[] }[] = [
  { lane: "dobviol", id: "3h2n-5cm9" },
  { lane: "ecb", id: "6bgk-3dad" },
  { lane: "filings", id: "w9ak-ipjd" },
  // The construction categories, kept as dobcomp:<code> for the after-a-sale warning on building pages.
  { lane: "dobcomp", id: "eabe-havv", cats: DOB_CONSTRUCTION },
  // Pulled as raw rows for a median, one row a sale: its price column is summed into sales.usd.
  { lane: "sales", id: "usep-8jbt", sums: { usd: "v_median_price" } },
];

/**
 * Rent-stabilized units by tax bill year, scraped from DOF property tax bills by others. Only the
 * BBL and unit-count columns are read; these files also carry owner names, which are never selected.
 */
export const RENTSTAB = [
  { name: "taxbills", url: "https://taxbillsnyc.s3.amazonaws.com/joined.csv", years: [2007, 2017], col: (y: number) => `${y}uc`,
    credit: "taxbills.nyc (John Krauss), CC BY-SA 4.0" },
  { name: "doffer", url: "https://s3.amazonaws.com/justfix-data/rentstab_counts_from_doffer_2024.csv", years: [2018, 2024], col: (y: number) => `uc${y}`,
    credit: "JustFix nyc-doffer" },
] as const;

/** Every address in the city by building number (CSCL address points), for lots PLUTO gives no address and "also known as". */
export const ADDRESS_POINTS = { id: "uf93-f8nk", dir: "addresses", select: "bin, house_number, house_number_suffix, full_street_name, zipcode" } as const;

/** PLUTO lot facts. The only pull here that selects a name column (ownername; see ADR 0011). */
export const PLUTO_FACTS = {
  id: "64uk-42ks",
  select: "bbl, address, zipcode, ownername, unitsres, unitstotal, yearbuilt, numfloors, bldgclass, landuse, bct2020, latitude, longitude",
} as const;

/** The same shape the point pull builds its SoQL from, so lot pulls share queryFor and its tests. */
export const asPointSource = (s: LotSource): PointSource => ({
  dataset: `lots-${s.lane}`, name: s.id, parts: [{ id: s.id }], date: s.date, loc: s.loc,
  ...(s.cat ? { cat: s.cat } : {}), ...(s.where ? { where: s.where } : {}),
  measures: { events: "count", ...s.sums }, from: s.from, ...(s.chunk ? { chunk: s.chunk } : {}),
});
