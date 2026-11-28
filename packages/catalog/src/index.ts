// The catalog: every dataset by domain, with what is live and where it comes from.
import type { LayerId } from "@bludhaven/schema";

export interface LayerInfo {
  name: string;
  sub: string;
  /** Overlays draw as ice density over a grayed colored layer; only one at a time. */
  overlay: boolean;
  dataset?: string;
}

const SHORT: Record<string, { name: string; sub: string }> = {
  hpd: { name: "HPD violations", sub: "Housing code violations by inspection year" },
  evictions: { name: "Evictions", sub: "Executed by city marshals, residential" },
  "311": { name: "311 requests", sub: "All service requests, by ZIP" },
  affordable: { name: "Affordable units started", sub: "Housing New York, by project start year" },
  dob: { name: "Building permits", sub: "DOB NOW permits issued" },
};

function layerInfo(k: string): LayerInfo | undefined {
  if (k === "rent") return { name: "Median gross rent", sub: "ACS 5-year, census tracts", overlay: false, dataset: "rent" };
  if (k === "boro") return { name: "Borough lines", sub: "City Planning, 2020", overlay: false };
  const d = DATASETS[k];
  if (!d || k === "geo") return undefined;
  return { name: SHORT[k]?.name ?? d.name, sub: SHORT[k]?.sub ?? `${d.geography} · ${d.cadence}`, overlay: true, dataset: k };
}

export interface DatasetInfo {
  id: string;
  name: string;
  source: string;
  sourceUrl: string;
  geography: string;
  cadence: string;
  licence: string;
  /** Catalog domain (see CATALOG). */
  domain?: string;
  /** What one row means, how it was aggregated, and any caveat a reader needs. */
  notes?: string;
}

const NYC = (id: string) => `https://data.cityofnewyork.us/d/${id}`;
const NYS = (id: string) => `https://data.ny.gov/d/${id}`;
const OPEN = "NYC Open Data, attribution requested";

export const DATASETS: Record<string, DatasetInfo> = {
  rent: {
    id: "rent", name: "Median gross rent", source: "U.S. Census Bureau, ACS 5-year (B25064) and Census 2000 (H063)",
    sourceUrl: "https://www.census.gov/programs-surveys/acs", geography: "Census tracts, neighborhoods (NTA), ZIPs",
    cadence: "Yearly, each December", licence: "Public domain",
  },
  hpd: {
    id: "hpd", name: "HPD housing code violations", source: "NYC Department of Housing Preservation and Development",
    sourceUrl: "https://data.cityofnewyork.us/d/wvxf-dwi5", geography: "Census tracts", cadence: "Daily", licence: "NYC Open Data, attribution requested",
  },
  evictions: {
    id: "evictions", name: "Evictions", source: "NYC Department of Investigation, city marshals",
    sourceUrl: "https://data.cityofnewyork.us/d/6z8x-wfk4", geography: "Census tracts", cadence: "Daily", licence: "NYC Open Data, attribution requested",
  },
  "311": {
    id: "311", name: "311 service requests", source: "NYC 311", sourceUrl: "https://data.cityofnewyork.us/d/erm2-nwe9",
    geography: "ZIP codes", cadence: "Daily", licence: "NYC Open Data, attribution requested",
  },
  affordable: {
    id: "affordable", name: "Affordable housing production", source: "NYC Department of Housing Preservation and Development (Housing New York)",
    sourceUrl: "https://data.cityofnewyork.us/d/hg8x-zxpr", geography: "Census tracts", cadence: "Quarterly", licence: "NYC Open Data, attribution requested",
  },
  dob: {
    id: "dob", name: "DOB NOW building permits", source: "NYC Department of Buildings",
    sourceUrl: "https://data.cityofnewyork.us/d/rbx6-tga4", geography: "Census tracts", cadence: "Daily", licence: "NYC Open Data, attribution requested",
  },
  dcwp: {
    id: "dcwp", name: "Business licenses", source: "NYC Department of Consumer and Worker Protection (Issued Licenses)",
    sourceUrl: NYC("w7w3-xahh"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "business",
    notes: "Licenses on file, by the month each was first created, by business category. Tobacco retail and e-cigarette dealers are their own categories. Licenses held by people (tour guides, tow truck drivers, pedicab drivers) have no business address and are not on the map. No names are kept.",
  },
  cannabis: {
    id: "cannabis", name: "Cannabis licenses", source: "NYS Office of Cannabis Management (Current OCM Licenses)",
    sourceUrl: NYS("jskf-tt3q"), geography: "ZIPs", cadence: "Daily", licence: "NY Open Data, attribution requested", domain: "business",
    notes: "Current licenses in the five boroughs by issue month and license type. The source has no coordinates, so ZIP is the finest level. No entity or contact names are kept.",
  },
  nypd: {
    id: "nypd", name: "NYPD complaints", source: "New York City Police Department (Complaint Data Historic and Year to Date)",
    sourceUrl: NYC("qgea-i56i"), geography: "Census tracts, NTAs, ZIPs", cadence: "Quarterly (historic), quarterly (year to date)", licence: OPEN, domain: "safety",
    notes: "Felony, misdemeanor and violation complaints by the month they began. Complaints NYPD publishes without a location are not on the map. No victim or suspect fields are kept.",
  },
  "311x": {
    id: "311x", name: "311 service requests by type", source: "NYC 311 (Service Requests from 2020 to Present)",
    sourceUrl: NYC("erm2-nwe9"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "311",
    notes: "Requests by year and complaint type (the 15 largest, plus other). Located on a 0.0005 degree grid (about 50 m) before being placed on tracts.",
  },
  collisions: {
    id: "collisions", name: "Motor vehicle collisions", source: "New York City Police Department (Motor Vehicle Collisions - Crashes)",
    sourceUrl: NYC("h9gi-nx95"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "transit",
    notes: "Crashes, people injured and killed, and pedestrians and cyclists injured, by month. Crashes without coordinates (about one in ten) are not on the map.",
  },
  restaurants: {
    id: "restaurants", name: "Restaurant inspection violations", source: "NYC Department of Health and Mental Hygiene",
    sourceUrl: NYC("43nn-pn8j"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "health",
    notes: "Violations cited at inspections, critical or not, by inspection month. The source keeps only about the last three years of each restaurant's inspections.",
  },
  dobviol: {
    id: "dobviol", name: "DOB violations", source: "NYC Department of Buildings",
    sourceUrl: NYC("3h2n-5cm9"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "buildings",
    notes: "Violations by issue month and violation type, placed on the lot's PLUTO centroid.",
  },
  dobcomplaints: {
    id: "dobcomplaints", name: "DOB complaints", source: "NYC Department of Buildings (Complaints Received)",
    sourceUrl: NYC("eabe-havv"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "buildings",
    notes: "Complaints by month entered and complaint category, placed through the building's BIN (building footprints) and its lot's PLUTO centroid.",
  },
  pluto: {
    id: "pluto", name: "Tax lots (PLUTO)", source: "NYC Department of City Planning",
    sourceUrl: NYC("64uk-42ks"), geography: "Census tracts, NTAs, ZIPs", cadence: "Quarterly", licence: OPEN, domain: "buildings",
    notes: "The current release only: lots, residential units and building floor area by land use. A snapshot, not a history. Owner names are not kept.",
  },
  sales: {
    id: "sales", name: "Property sales", source: "NYC Department of Finance (Annualized and Rolling Sales)",
    sourceUrl: NYC("w2pb-icbu"), geography: "Census tracts, NTAs, ZIPs", cadence: "Yearly, plus a rolling 12 months", licence: OPEN, domain: "buildings",
    notes: "Sales over $10,000 and their median price, by month and building class, since 2016. ACRIS deeds were not used: DOF's sales files are the cleaned version of the same transfers.",
  },
  citibike: {
    id: "citibike", name: "Citi Bike trips", source: "Lyft / Citi Bike (System Data)",
    sourceUrl: "https://citibikenyc.com/system-data", geography: "Census tracts, NTAs, ZIPs (by start)", cadence: "Monthly", licence: "Citi Bike Data License Agreement", domain: "transit",
    notes: "Trips by month and rider type (member or casual), counted where they started, since January 2025. Each month's file is counted and then discarded; only the counts are kept.",
  },
  subway: {
    id: "subway", name: "Subway ridership", source: "Metropolitan Transportation Authority (Subway Hourly Ridership)",
    sourceUrl: NYS("5wq4-mkjj"), geography: "Census tracts, NTAs, ZIPs (by station)", cadence: "Weekly", licence: "NY Open Data, attribution requested", domain: "transit",
    notes: "Entries by month and payment method, summed over the station complexes in each area. Since 2020.",
  },
  rodents: {
    id: "rodents", name: "Rodent inspections", source: "NYC Department of Health and Mental Hygiene",
    sourceUrl: NYC("p937-wjvj"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "health",
    notes: "Inspections by month and result (rat activity, passed, and so on).",
  },
  bedbugs: {
    id: "bedbugs", name: "Bedbug reports", source: "NYC Department of Housing Preservation and Development (Bedbug Reporting)",
    sourceUrl: NYC("wz6d-d3jb"), geography: "Census tracts, NTAs, ZIPs", cadence: "Yearly filings", licence: OPEN, domain: "housing",
    notes: "Owners' yearly filings by filing month: filings, units with bedbugs, and units covered.",
  },
  litigations: {
    id: "litigations", name: "Housing litigations", source: "NYC Department of Housing Preservation and Development",
    sourceUrl: NYC("59kj-x8nc"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "housing",
    notes: "Cases HPD brought in Housing Court, by month opened and case type. Respondent names are not kept.",
  },
  hpdcomplaints: {
    id: "hpdcomplaints", name: "HPD housing complaints", source: "NYC Department of Housing Preservation and Development (Complaints and Problems)",
    sourceUrl: NYC("ygpa-z7cr"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "housing",
    notes: "Problems reported by tenants (heat, plumbing, pests and so on), by year received and major category, since 2014.",
  },
  shootings: {
    id: "shootings", name: "Shooting incidents", source: "New York City Police Department",
    sourceUrl: NYC("5ucz-vwe8"), geography: "Census tracts, NTAs, ZIPs", cadence: "Quarterly", licence: OPEN, domain: "safety",
    notes: "Shooting incidents by month, since 2006. No victim or perpetrator fields are kept.",
  },
  arrests: {
    id: "arrests", name: "NYPD arrests", source: "New York City Police Department (Arrests Historic and Year to Date)",
    sourceUrl: NYC("8h9b-rp9u"), geography: "Census tracts, NTAs, ZIPs", cadence: "Quarterly", licence: OPEN, domain: "safety",
    notes: "Arrests by month and level of offense, since 2006. No fields about the person arrested are kept.",
  },
  liquor: {
    id: "liquor", name: "Liquor licenses", source: "NYS Liquor Authority (Current Active Licenses)",
    sourceUrl: NYS("9s3h-dpkz"), geography: "ZIPs", cadence: "Daily", licence: "NY Open Data, attribution requested", domain: "business",
    notes: "Licenses active today in the five boroughs, by license type (a snapshot: the file leaves most original issue dates blank). ZIP only: the file has no usable coordinates. No licensee names are kept.",
  },
  ecb: {
    id: "ecb", name: "DOB ECB violations", source: "NYC Department of Buildings (ECB violations)",
    sourceUrl: NYC("6bgk-3dad"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "buildings",
    notes: "Environmental Control Board violations by issue month and severity, placed on the lot's PLUTO centroid. Respondent names are not kept.",
  },
  cofo: {
    id: "cofo", name: "Certificates of occupancy", source: "NYC Department of Buildings",
    sourceUrl: NYC("bs8b-p36w"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "buildings",
    notes: "Certificates issued by month and job type (new building or alteration).",
  },
  storefronts: {
    id: "storefronts", name: "Storefront registry", source: "NYC Department of Finance (Storefronts Reported Vacant or Not)",
    sourceUrl: NYC("92iy-9c3n"), geography: "Census tracts, NTAs, ZIPs", cadence: "Yearly", licence: OPEN, domain: "business",
    notes: "Ground- and second-floor storefronts registered each year, vacant or occupied at year end.",
  },
  trees: {
    id: "trees", name: "Street trees", source: "NYC Parks (2015 Street Tree Census)",
    sourceUrl: NYC("uvpi-gqnh"), geography: "Census tracts, NTAs, ZIPs", cadence: "One time (2015)", licence: OPEN, domain: "health",
    notes: "Every street tree counted in 2015, by health. A snapshot, not a history.",
  },
  dcwpinsp: {
    id: "dcwpinsp", name: "DCWP inspections", source: "NYC Department of Consumer and Worker Protection",
    sourceUrl: NYC("jzhd-m6uv"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "business",
    notes: "Inspections by month and business category, tobacco and e-cigarette sellers included. No business names are kept.",
  },
  childcare: {
    id: "childcare", name: "Child care programs", source: "NYC Department of Health and Mental Hygiene",
    sourceUrl: NYC("gy3q-4tzp"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "health",
    notes: "Active programs today by program type. A snapshot, not a history.",
  },
  dobfilings: {
    id: "dobfilings", name: "DOB NOW job filings", source: "NYC Department of Buildings",
    sourceUrl: NYC("w9ak-ipjd"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "buildings",
    notes: "Job applications filed in DOB NOW by month and building type, placed on the lot's PLUTO centroid. No applicant, owner or representative names are kept.",
  },
  dobbispermits: {
    id: "dobbispermits", name: "DOB permits (BIS)", source: "NYC Department of Buildings (Permit Issuance)",
    sourceUrl: NYC("ipu4-2q9a"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "buildings",
    notes: "Permits issued in the old BIS system, by month and permit type. BIS gives way to DOB NOW from about 2017, so recent years are mostly in the DOB NOW permits dataset. No permittee or owner names are kept.",
  },
  dobbisjobs: {
    id: "dobbisjobs", name: "DOB job filings (BIS)", source: "NYC Department of Buildings (Job Application Filings)",
    sourceUrl: NYC("ic3t-wcy2"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "buildings",
    notes: "Job applications in the old BIS system, by month and job type (new building, alterations, demolition).",
  },
  energy: {
    id: "energy", name: "Building energy and water", source: "NYC Mayor's Office of Climate and Environmental Justice (Local Law 84)",
    sourceUrl: NYC("5zyy-y8am"), geography: "Census tracts, NTAs, ZIPs", cadence: "Yearly", licence: OPEN, domain: "health",
    notes: "Large buildings' yearly benchmarking reports since calendar 2022: buildings reporting and their median site energy use intensity (kBtu per square foot), by property type.",
  },
  geo: {
    id: "geo", name: "Boundaries", source: "NYC Department of City Planning; Census TIGER/Line",
    sourceUrl: "https://data.cityofnewyork.us/d/63ge-mke6", geography: "Tracts, NTAs, ZIPs, boroughs", cadence: "With each census", licence: "Public domain / attribution requested",
  },
};

const BASE_DOMAINS: Record<string, string> = { rent: "housing", hpd: "housing", evictions: "housing", affordable: "housing", "311": "311", dob: "buildings" };
export const domainOf = (d: DatasetInfo) => d.domain ?? BASE_DOMAINS[d.id];

/** Domains in the catalog and how many datasets in each are live. */
export const CATALOG = [
  { domain: "housing", name: "Housing" },
  { domain: "buildings", name: "Buildings and land" },
  { domain: "311", name: "311 and city services" },
  { domain: "safety", name: "Safety" },
  { domain: "transit", name: "Transit and streets" },
  { domain: "business", name: "Business and jobs" },
  { domain: "health", name: "Health and environment" },
].map((c) => ({ ...c, live: Object.values(DATASETS).filter((d) => domainOf(d) === c.domain).length }));

/** Every layer: rent, borough lines, and every dataset as an overlay. Keyed by layer id (C7). */
export const LAYER_INFO: Record<LayerId, LayerInfo> = Object.fromEntries(
  ["rent", "boro", ...Object.keys(DATASETS).filter((d) => d !== "rent" && d !== "geo")].map((k) => [k, layerInfo(k)!]),
);
