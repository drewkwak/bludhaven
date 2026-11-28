import DOB_COMPLAINT_CATEGORIES from "./dob-complaint-categories.json";

// Tier 1 datasets that are lists of things at places: complaints, crashes, licenses, inspections.
// Each is pulled already aggregated by Socrata (per location, category and month), then placed on
// 2020 tracts, NTAs and ZIPs by point-in-polygon in the build. Person-name columns are never selected.

export type Loc =
  /** Latitude and longitude columns. */
  | { kind: "latlon"; lat: string; lon: string }
  /** Borough, block and lot columns; placed through PLUTO's lot centroids. */
  | { kind: "bbl"; boro: string; block: string; lot: string }
  /** A BIN column; placed through building footprints (BIN -> BBL) and PLUTO. */
  | { kind: "bin"; bin: string }
  /** A ZIP column only (no tract or NTA). */
  | { kind: "zip"; zip: string };

export interface DateCol {
  col: string;
  /** "date" is a Socrata calendar date; "ymd" is text like 20240131; "mdy" is text like 01/31/2024. */
  kind: "date" | "ymd" | "mdy";
}

export type Agg = "count" | `sum:${string}` | `median:${string}`;

export interface Part {
  id: string;
  /** Which portal (config.socrata): NYC Open Data by default, or the state's. */
  portal?: "nyc" | "nys";
  from?: number;
  to?: number;
  /** Overrides for this part (sales: the rolling file has no coordinates). */
  loc?: Loc;
  where?: string;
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
  where?: string;
  /** measure -> aggregation. The first is the headline measure. */
  measures: Record<string, Agg>;
  units?: Record<string, string>;
  from: number;
  /** "month" (default) or "year": the grain of the pull. */
  grain?: "month" | "year";
  /** Pull each year one month at a time (sources too large to group a year at once). */
  chunk?: "month";
}

export const POINT_SOURCES: PointSource[] = [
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
    parts: [{ id: "qgea-i56i", to: 2025 }, { id: "5uac-w243", from: 2026 }],
    date: { col: "cmplnt_fr_dt", kind: "date" },
    loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
    cat: "law_cat_cd", catLabels: { FELONY: "Felony", MISDEMEANOR: "Misdemeanor", VIOLATION: "Violation" },
    measures: { complaints: "count" }, from: 2006,
  },
  {
    // 23M rows since 2020: pulled by year on a ~50 m grid, which is fine for tracts and keeps it to
    // a few hundred thousand rows a year.
    dataset: "311x", name: "311 service requests by type",
    parts: [{ id: "erm2-nwe9" }],
    date: { col: "created_date", kind: "date" },
    loc: { kind: "latlon", lat: "round(latitude * 2000, 0) / 2000", lon: "round(longitude * 2000, 0) / 2000" },
    cat: "complaint_type", topK: 15, measures: { requests: "count" }, from: 2020, grain: "year",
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
      { id: "w2pb-icbu", from: 2016, to: 2025 },
      { id: "usep-8jbt", from: 2026, loc: { kind: "bbl", boro: "borough", block: "block", lot: "lot" } },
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
    cat: "payment_method", catLabels: { metrocard: "MetroCard", omny: "OMNY" },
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
];

export const pointSource = (dataset: string) => POINT_SOURCES.find((s) => s.dataset === dataset);
