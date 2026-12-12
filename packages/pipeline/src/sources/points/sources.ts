import DOB_COMPLAINT_CATEGORIES from "./dob-complaint-categories.json";
import { EXPANSION_SOURCES, TIER2_OVERRIDES } from "./expansion";
import TIER2 from "./tier2.points.gen.json";
import { indexEntry } from "@bludhaven/catalog";
import { TIER2_NAMES } from "@bludhaven/catalog/tier2-fixes";
import { periodOf } from "./period";

// Tier 1 datasets that are lists of things at places: complaints, crashes, licenses, inspections.
// Each is pulled already aggregated by Socrata (per location, category and month), then placed on
// 2020 tracts, NTAs and ZIPs by point-in-polygon in the build. Person-name columns are never selected.

export type Loc =
  /** Latitude and longitude columns. */
  | { kind: "latlon"; lat: string; lon: string }
  /** Borough, block and lot columns; placed through PLUTO's lot centroids. */
  | {
      kind: "bbl"; boro: string; block: string; lot: string;
      /**
       * A 10-digit column naming the building's own lot where the row's lot is a part of it: DOF's sales
       * list gives a condo apartment's unit lot (75xx billing lots never sell), with the billing lot here.
       */
      billing?: string;
    }
  /** A BIN column; placed through building footprints (BIN -> BBL) and PLUTO. */
  | { kind: "bin"; bin: string }
  /** A ZIP column only (no tract or NTA). */
  | { kind: "zip"; zip: string }
  /** A Socrata point or location column (CSV gives "POINT (lon lat)" or "(lat, lon)"). */
  | { kind: "point"; col: string }
  /** A single 10-digit BBL column. */
  | { kind: "bblcol"; bbl: string };

export interface DateCol {
  col: string;
  /** "date" is a Socrata calendar date; "ymd" is text like 20240131; "mdy" is text like 01/31/2024. */
  kind: "date" | "ymd" | "mdy";
}

/** count(*), sum of a column, median of a column, or a count of distinct values (graded restaurants). */
/** count rows; count:col counts non-null values; sum:expr sums a column or SoQL expression; median:col needs raw rows. */
export type Agg = "count" | `count:${string}` | `sum:${string}` | `median:${string}` | `distinct:${string}`;

export interface Part {
  id: string;
  /** Which portal (config.socrata): NYC Open Data by default, the state's, or the CDC's. */
  portal?: "nyc" | "nys" | "nyshealth" | "cdc";
  from?: number;
  to?: number;
  /**
   * A current-period file (NYPD year to date, DOF's rolling twelve months) beside a yearly one that
   * catches up months later. Both are pulled for the years they share; each year is built from the
   * part with the most rows, and a past year of this part is never replaced by a much smaller pull,
   * since the file moves on to the new period before the yearly one has the old.
   */
  rolling?: boolean;
  /** Overrides for this part (sales: the rolling file has no coordinates). */
  loc?: Loc;
  where?: string;
  /** Raw folder name when another dataset pulls the same table with a different query (default: id). */
  raw?: string;
  /** Not on Socrata: pulled by its own module into the same raw folder (Citi Bike). */
  external?: boolean;
}

export interface PointSource {
  dataset: string;
  name: string;
  parts: Part[];
  /** null: a snapshot (one period, the source's own update year). */
  date: DateCol | null;
  loc: Loc;
  /** SoQL expression for the category; omitted means one category, "all". */
  cat?: string;
  /** Plain labels for raw category values. */
  catLabels?: Record<string, string>;
  /** Tidy raw values: drop a leading code ("01 ONE FAMILY") or everything up to the first dash ("E-ELEVATOR"). */
  labelStyle?: "codePrefix" | "afterDash";
  /** How many of the largest categories get their own cubes (the rest are "other"). Default 8. */
  topK?: number;
  /** Categories that always get their own cube (matched case-insensitively, by substring). */
  keep?: string[];
  /** Raw values that start with `match` (case-insensitively) join one category with this label. */
  catGroups?: { match: string; label: string }[];
  where?: string;
  /** Bump when the query changes (a new where): the next pull re-pulls every year once. */
  revision?: number;
  /** measure -> aggregation. The first is the headline measure. */
  measures: Record<string, Agg>;
  units?: Record<string, string>;
  from: number;
  /** "month" (default) or "year": the grain of the pull. */
  grain?: "month" | "year";
  /** A snapshot of a fixed year (the 2015 tree census), with its own period label. */
  snapshotYear?: number;
  snapshotLabel?: string;
  /** Small sources: one request for every year instead of one per year. */
  whole?: boolean;
  /** Pull each year one month at a time (sources too large to group a year at once). */
  chunk?: "month";
  /**
   * A fixed yearly line for one spot, in place of the flood rule's 5x the 99.9th percentile: for a
   * source whose 99.9th percentile is itself the flood (NYPD records arrests at the station house).
   */
  floodLine?: number;
}

/** NYPD offense types (ofns_desc, cut to 30 characters by NYPD) in plain words. */
export const OFFENSE_LABELS: Record<string, string> = {
  "MURDER & NON-NEGL. MANSLAUGHTER": "Murder",
  "FELONY ASSAULT": "Felony assault",
  "ASSAULT 3 & RELATED OFFENSES": "Assault (misdemeanor)",
  ROBBERY: "Robbery",
  BURGLARY: "Burglary",
  "GRAND LARCENY": "Grand larceny (theft over $1,000)",
  "PETIT LARCENY": "Petit larceny (theft)",
  "GRAND LARCENY OF MOTOR VEHICLE": "Car theft",
  "HARRASSMENT 2": "Harassment",
  "CRIMINAL MISCHIEF & RELATED OF": "Vandalism",
  "DANGEROUS DRUGS": "Drugs",
  "DANGEROUS WEAPONS": "Weapons",
  "OFF. AGNST PUB ORD SENSBLTY &": "Public order",
  "MISCELLANEOUS PENAL LAW": "Other penal law",
  "OFFENSES AGAINST PUBLIC ADMINI": "Offenses against public administration",
  "VEHICLE AND TRAFFIC LAWS": "Vehicle and traffic laws",
  "INTOXICATED & IMPAIRED DRIVING": "Drunk or impaired driving",
  "CRIMINAL TRESPASS": "Trespassing",
  "THEFT-FRAUD": "Fraud",
  FORGERY: "Forgery",
  "POSSESSION OF STOLEN PROPERTY": "Possessing stolen property",
  "OFFENSES INVOLVING FRAUD": "Fraud",
  ARSON: "Arson",
  "KIDNAPPING & RELATED OFFENSES": "Kidnapping",
};

export const TIER1_SOURCES: PointSource[] = [
  {
    dataset: "dcwp", name: "DCWP business licenses issued",
    parts: [{ id: "w7w3-xahh" }],
    date: { col: "license_creation_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "business_category", topK: 12, keep: ["tobacco", "electronic cigarette"],
    measures: { licenses: "count" }, from: 2000,
  },
  {
    dataset: "cannabis", name: "OCM cannabis licenses (New York City)",
    parts: [{ id: "jskf-tt3q", portal: "nys" }],
    date: { col: "issued_date", kind: "date" },
    loc: { kind: "zip", zip: "zip_code" },
    where: "upper(county) in ('KINGS','QUEENS','NEW YORK','BRONX','RICHMOND')",
    cat: "license_type", measures: { licenses: "count" }, from: 2022, grain: "month",
  },
  {
    dataset: "nypd", name: "NYPD complaints",
    parts: [{ id: "qgea-i56i" }, { id: "5uac-w243", from: 2026, rolling: true }],
    date: { col: "cmplnt_fr_dt", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "law_cat_cd", catLabels: { FELONY: "Felony", MISDEMEANOR: "Misdemeanor", VIOLATION: "Violation" },
    measures: { complaints: "count" }, from: 2006,
  },
  {
    // What sort of crime: NYPD's offense types by year, so "what sort of crimes in Bed-Stuy?" has an
    // answer. The same complaints as "nypd", on the 311x grid (about 50 m). NYPD publishes rape and
    // other sex crimes without a location, so here they would read as near zero everywhere: they are
    // left out (the precinct set counts them).
    dataset: "crimetypes", name: "NYPD crimes by type",
    parts: [
      { id: "qgea-i56i", raw: "qgea-i56i-types" },
      { id: "5uac-w243", from: 2026, rolling: true, raw: "5uac-w243-types" },
    ],
    date: { col: "cmplnt_fr_dt", kind: "date" },
    loc: { kind: "latlon", lat: "round(latitude * 2000, 0) / 2000", lon: "round(longitude * 2000, 0) / 2000" },
    where: "ofns_desc IS NOT NULL AND upper(ofns_desc) NOT LIKE '%SEX%' AND upper(ofns_desc) NOT LIKE 'RAPE%'",
    cat: "ofns_desc", catLabels: OFFENSE_LABELS, topK: 18,
    keep: ["murder", "robbery", "burglary", "felony assault", "grand larceny of motor"],
    measures: { crimes: "count" }, from: 2014, grain: "year",
  },
  {
    // 23M rows since 2020 and 23M more from 2010 to 2019: pulled by year on a ~50 m grid, which is
    // fine for tracts and keeps it to a few hundred thousand rows a year. NYC publishes 311 in two
    // tables with the same columns (2010 to 2019, and 2020 on). The 2010 table's own raw folder is
    // taken by a generated set with another query, so this pull keeps its own.
    dataset: "311x", name: "311 service requests by type",
    // The 2020 table stays first: the warehouse keys this set's rows by its first part.
    parts: [{ id: "erm2-nwe9", from: 2020 }, { id: "76ig-c548", raw: "76ig-c548-311x", from: 2010, to: 2019 }],
    date: { col: "created_date", kind: "date" },
    loc: { kind: "latlon", lat: "round(latitude * 2000, 0) / 2000", lon: "round(longitude * 2000, 0) / 2000" },
    cat: "complaint_type", topK: 15, from: 2010, grain: "year",
    // Abandoned vehicles ranked in the top 15 from 2020 on but fall out once 2010 to 2019 count:
    // kept, so its cubes and the links and answers that name it keep working.
    keep: ["abandoned vehicle"],
    // Time to close: closed requests and their summed whole days open (negative spans count as 0),
    // so average days to close = days_open / closed for any place, year and type.
    measures: { requests: "count", closed: "count:closed_date", days_open: "sum:case(closed_date >= created_date, date_diff_d(closed_date, created_date), true, 0)" },
    units: { days_open: "days" },
    // 311 splits noise into five types (residential, street, vehicle, commercial, helicopter); people ask for "noise".
    // Until 2014, 311 filed heat complaints as "HEATING"; since then as "HEAT/HOT WATER". One group,
    // under the label (and so the key) the newer type always had, keeps the heat line continuous.
    catGroups: [{ match: "noise", label: "Noise" }, { match: "heat", label: "Heat/hot water" }],
  },
  {
    // Noise complaints by month and time of day: night is 10 pm to 7 am. A request stamped exactly
    // midnight usually has no time recorded, so it counts as unknown rather than night.
    dataset: "noise311", name: "311 noise complaints, day and night",
    parts: [{ id: "erm2-nwe9", raw: "erm2-nwe9-noise", from: 2020 }, { id: "76ig-c548", raw: "76ig-c548-noise", from: 2010, to: 2019 }],
    date: { col: "created_date", kind: "date" },
    loc: { kind: "latlon", lat: "round(latitude * 2000, 0) / 2000", lon: "round(longitude * 2000, 0) / 2000" },
    where: "starts_with(upper(complaint_type), 'NOISE')",
    cat: "case(created_date = date_trunc_ymd(created_date), 'Unknown', date_extract_hh(created_date) >= 22 OR date_extract_hh(created_date) < 7, 'Night', true, 'Day')",
    measures: { complaints: "count" }, from: 2010,
  },
  {
    dataset: "collisions", name: "Motor vehicle collisions",
    parts: [{ id: "h9gi-nx95" }],
    date: { col: "crash_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    measures: {
      crashes: "count", injured: "sum:number_of_persons_injured", killed: "sum:number_of_persons_killed",
      pedestrians_injured: "sum:number_of_pedestrians_injured", cyclists_injured: "sum:number_of_cyclist_injured",
    },
    from: 2012,
  },
  {
    dataset: "restaurants", name: "Restaurant inspection violations",
    parts: [{ id: "43nn-pn8j" }],
    date: { col: "inspection_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    where: "violation_code IS NOT NULL",
    cat: "critical_flag", measures: { violations: "count" }, from: 2015,
  },
  {
    dataset: "dobviol", name: "DOB violations",
    parts: [{ id: "3h2n-5cm9" }],
    date: { col: "issue_date", kind: "ymd" },
    loc: { kind: "bbl", boro: "boro", block: "block", lot: "lot" },
    cat: "violation_type", labelStyle: "afterDash", topK: 10, measures: { violations: "count" }, from: 2000,
  },
  {
    dataset: "dobcomplaints", name: "DOB complaints received",
    parts: [{ id: "eabe-havv" }],
    date: { col: "date_entered", kind: "mdy" },
    loc: { kind: "bin", bin: "bin" },
    cat: "complaint_category", catLabels: DOB_COMPLAINT_CATEGORIES, topK: 12, measures: { complaints: "count" }, from: 2000,
  },
  {
    dataset: "pluto", name: "PLUTO tax lots",
    parts: [{ id: "64uk-42ks" }],
    date: null,
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "landuse",
    catLabels: {
      "1": "One and two family", "2": "Multi-family walk-up", "3": "Multi-family elevator", "4": "Mixed residential and commercial",
      "5": "Commercial and office", "6": "Industrial and manufacturing", "7": "Transportation and utility", "8": "Public facilities and institutions",
      "9": "Open space and outdoor recreation", "10": "Parking", "11": "Vacant land",
    },
    topK: 11,
    measures: { lots: "count", units_res: "sum:unitsres", bldg_area: "sum:bldgarea" }, units: { bldg_area: "sqft" }, from: 2000,
  },
  {
    dataset: "sales", name: "Property sales (DOF)",
    parts: [
      { id: "w2pb-icbu", from: 2016 },
      { id: "usep-8jbt", from: 2026, rolling: true, loc: { kind: "bbl", boro: "borough", block: "block", lot: "lot" } },
    ],
    date: { col: "sale_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    where: "sale_price > 10000",
    cat: "building_class_category", labelStyle: "codePrefix", topK: 8,
    measures: { sales: "count", median_price: "median:sale_price" }, units: { median_price: "usd" }, from: 2016,
  },
  {
    dataset: "subway", name: "Subway ridership (MTA)",
    parts: [{ id: "wujg-7c2s", portal: "nys", from: 2020, to: 2024 }, { id: "5wq4-mkjj", portal: "nys", from: 2025 }],
    date: { col: "transit_timestamp", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "payment_method", catLabels: { METROCARD: "MetroCard", OMNY: "OMNY" },
    measures: { riders: "sum:ridership" }, from: 2020, chunk: "month",
  },
  {
    dataset: "citibike", name: "Citi Bike trips",
    parts: [{ id: "citibike", external: true }],
    date: { col: "started_at", kind: "date" },
    loc: { kind: "latlon", lat: "start_lat", lon: "start_lng" },
    cat: "member_casual", catLabels: { member: "Member", casual: "Casual" },
    measures: { trips: "count" }, from: 2025,
  },
  // The rest of the inventory's tier 1.
  {
    dataset: "rodents", name: "Rodent inspections",
    parts: [{ id: "p937-wjvj" }],
    date: { col: "inspection_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "result", measures: { inspections: "count" }, from: 2010,
    // "Failed for Rat Activity and Other Reason" is a quarter of the inspections that found rats; a
    // rats count without it read 571 for the Upper East Side, not 962 (place audit, cause F).
    catGroups: [{ match: "Failed for Rat Activity", label: "Failed for Rat Activity" }],
  },
  {
    dataset: "bedbugs", name: "Bedbug reports (building filings)",
    parts: [{ id: "wz6d-d3jb" }],
    date: { col: "filing_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    // ADR 0019: one building files ~415,000 dwelling units (and as many infested) every year since
    // 2023, 95% of the city's total. No NYC building has 5,000 homes; such filings are typos.
    where: "(of_dwelling_units IS NULL OR of_dwelling_units < 5000) AND (infested_dwelling_unit_count IS NULL OR infested_dwelling_unit_count < 5000)",
    revision: 1,
    measures: { filings: "count", infested_units: "sum:infested_dwelling_unit_count", units: "sum:of_dwelling_units" }, from: 2017,
  },
  {
    dataset: "litigations", name: "HPD housing litigations",
    parts: [{ id: "59kj-x8nc" }],
    date: { col: "caseopendate", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "casetype", measures: { cases: "count" }, from: 2010,
  },
  {
    dataset: "hpdcomplaints", name: "HPD housing complaints (problems)",
    parts: [{ id: "ygpa-z7cr" }],
    date: { col: "received_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "major_category", topK: 12, measures: { problems: "count" }, from: 2014, grain: "year",
  },
  {
    dataset: "shootings", name: "NYPD shooting incidents",
    parts: [{ id: "5ucz-vwe8" }],
    date: { col: "occur_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    measures: { shootings: "count" }, from: 2006,
  },
  {
    dataset: "arrests", name: "NYPD arrests",
    parts: [{ id: "8h9b-rp9u" }, { id: "uip8-fykc", from: 2026, rolling: true }],
    date: { col: "arrest_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "law_cat_cd", catLabels: { F: "Felony", M: "Misdemeanor", V: "Violation", I: "Infraction", "9": "Unknown", "(null)": "Unknown" },
    // NYPD records many arrests at the station house: in 2025, 14 of the 15 busiest spots were within
    // 60 m of their precinct's station (Pct 44's 1,565 made a Bronx tract "4th in felony arrests"),
    // and spots of 300+ held 40% of all arrests. Their 99.9th percentile (908) is those stations, so
    // the usual line (4,538) capped nothing.
    floodLine: 300,
    measures: { arrests: "count" }, from: 2006,
  },
  {
    dataset: "liquor", name: "SLA liquor licenses (active)",
    parts: [{ id: "9s3h-dpkz", portal: "nys" }],
    // A snapshot: original issue dates are blank for all but the newest licenses.
    date: null,
    loc: { kind: "zip", zip: "zipcode" },
    where: "upper(trim(premisescounty)) in ('KINGS','QUEENS','NEW YORK','BRONX','RICHMOND')",
    cat: "description", topK: 10, measures: { licenses: "count" }, from: 1980,
  },
  {
    dataset: "ecb", name: "DOB ECB violations",
    parts: [{ id: "6bgk-3dad" }],
    date: { col: "issue_date", kind: "ymd" },
    loc: { kind: "bbl", boro: "boro", block: "block", lot: "lot" },
    cat: "severity", measures: { violations: "count" }, from: 2000,
  },
  {
    dataset: "cofo", name: "DOB certificates of occupancy",
    parts: [{ id: "bs8b-p36w" }],
    date: { col: "c_o_issue_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "job_type", catLabels: { A1: "Major alteration (A1)", NB: "New building" }, measures: { certificates: "count" }, from: 2012,
  },
  {
    dataset: "storefronts", name: "Storefront registry (vacant or not)",
    parts: [{ id: "92iy-9c3n" }],
    date: { col: "filing_due_date", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "vacant_on_12_31", catLabels: { YES: "Vacant", NO: "Occupied", Y: "Vacant", N: "Occupied" },
    measures: { storefronts: "count" }, from: 2020, grain: "year",
  },
  {
    dataset: "trees", name: "Street trees (2015 census)",
    parts: [{ id: "uvpi-gqnh" }],
    date: null, snapshotYear: 2015, snapshotLabel: "2015 census",
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "health", measures: { trees: "count" }, from: 2015,
  },
  {
    dataset: "dcwpinsp", name: "DCWP inspections",
    parts: [{ id: "jzhd-m6uv" }],
    date: { col: "date_of_occurrence", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "business_category", topK: 10, keep: ["tobacco", "electronic cigarette"], measures: { inspections: "count" }, from: 2015,
  },
  {
    dataset: "childcare", name: "Child care programs (active)",
    parts: [{ id: "gy3q-4tzp" }],
    date: null,
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "program_type", measures: { programs: "count" }, from: 2000,
  },
  {
    dataset: "dobfilings", name: "DOB NOW job filings",
    parts: [{ id: "w9ak-ipjd" }],
    date: { col: "filing_date", kind: "date" },
    loc: { kind: "bbl", boro: "borough", block: "block", lot: "lot" },
    cat: "building_type", measures: { filings: "count" }, from: 2016,
  },
  {
    dataset: "dobbispermits", name: "DOB permits issued (BIS, before DOB NOW)",
    parts: [{ id: "ipu4-2q9a" }],
    date: { col: "issuance_date", kind: "mdy" },
    loc: { kind: "latlon", lat: "gis_latitude", lon: "gis_longitude" },
    cat: "permit_type", catLabels: { NB: "New building", AL: "Alteration", DM: "Demolition", EQ: "Construction equipment", PL: "Plumbing", EW: "Equipment work", SG: "Sign", FO: "Foundation" },
    measures: { permits: "count" }, from: 1990,
  },
  {
    dataset: "dobbisjobs", name: "DOB job filings (BIS, before DOB NOW)",
    parts: [{ id: "ic3t-wcy2" }],
    date: { col: "pre__filing_date", kind: "mdy" },
    loc: { kind: "latlon", lat: "gis_latitude", lon: "gis_longitude" },
    cat: "job_type", catLabels: { NB: "New building", A1: "Major alteration (A1)", A2: "Alteration (A2)", A3: "Minor alteration (A3)", DM: "Demolition", SG: "Sign", PA: "Place of assembly", SC: "Subdivision (condo)", SI: "Subdivision (improved)", SU: "Subdivision (unimproved)" },
    measures: { filings: "count" }, from: 2000,
  },
  {
    dataset: "energy", name: "Building energy and water (Local Law 84)",
    parts: [{ id: "5zyy-y8am" }],
    date: { col: "year_ending", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "primary_property_type", topK: 8,
    measures: { buildings: "count", median_site_eui: "median:site_eui_kbtu_ft" }, units: { median_site_eui: "kbtu_sqft" }, from: 2022, grain: "year",
  },
];

export interface CompactTier2Point {
  dataset: string;
  id: string;
  portal?: "nys" | "nyshealth";
  date?: string;
  loc: Loc;
  cat?: string;
  from?: number;
  grain?: "year";
  whole?: true;
}

export function hydrateTier2Point(c: CompactTier2Point, name = indexEntry(c.dataset)?.name ?? c.dataset): PointSource {
  return {
    dataset: c.dataset,
    name,
    parts: [{ id: c.id, ...(c.portal ? { portal: c.portal } : {}) }],
    date: c.date ? { col: c.date, kind: "date" } : null,
    loc: c.loc,
    ...(c.cat ? { cat: c.cat } : {}),
    topK: 6,
    measures: { records: "count" },
    from: c.from ?? 2000,
    ...(c.grain ? { grain: c.grain } : {}),
    ...(c.whole ? { whole: true } : {}),
  };
}

/** Tier 2 is generated from the inventory (`bun pipeline points:tier2 <inventory.csv>`). */
export const POINT_SOURCES: PointSource[] = [
  ...TIER1_SOURCES,
  ...EXPANSION_SOURCES,
  // A title that names its period (the 1995 tree census, 2012-13 school locations) dates the file (period.ts).
  ...(TIER2 as CompactTier2Point[]).map((c) => {
    const s = hydrateTier2Point(c);
    return { ...s, ...periodOf(s, TIER2_NAMES[s.dataset] ?? s.name, !!indexEntry(s.dataset)?.archived), ...TIER2_OVERRIDES[s.dataset] };
  }),
];

export const pointSource = (dataset: string) => POINT_SOURCES.find((s) => s.dataset === dataset);
