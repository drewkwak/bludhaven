// The catalog: every dataset by domain, with what is live and where it comes from.
import type { LayerId } from "@bludhaven/schema";

export interface LayerInfo {
  name: string;
  sub: string;
  /** Overlays draw as ice density over a grayed colored layer; only one at a time. */
  overlay: boolean;
  dataset?: string;
}

export const LAYER_INFO: Record<LayerId, LayerInfo> = {
  rent: { name: "Median gross rent", sub: "ACS 5-year, census tracts", overlay: false, dataset: "rent" },
  hpd: { name: "HPD violations", sub: "Housing code violations by inspection year", overlay: true, dataset: "hpd" },
  evictions: { name: "Evictions", sub: "Executed by city marshals, residential", overlay: true, dataset: "evictions" },
  "311": { name: "311 requests", sub: "All service requests, by ZIP", overlay: true, dataset: "311" },
  affordable: { name: "Affordable units started", sub: "Housing New York, by project start year", overlay: true, dataset: "affordable" },
  dob: { name: "Building permits", sub: "DOB NOW permits issued", overlay: true, dataset: "dob" },
  boro: { name: "Borough lines", sub: "City Planning, 2020", overlay: false },
};

export interface DatasetInfo {
  id: string;
  name: string;
  source: string;
  sourceUrl: string;
  geography: string;
  cadence: string;
  licence: string;
}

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
  geo: {
    id: "geo", name: "Boundaries", source: "NYC Department of City Planning; Census TIGER/Line",
    sourceUrl: "https://data.cityofnewyork.us/d/63ge-mke6", geography: "Tracts, NTAs, ZIPs, boroughs", cadence: "With each census", licence: "Public domain / attribution requested",
  },
};

/** Domains in the catalog and how many datasets in each are live. */
export const CATALOG = [
  { domain: "housing", name: "Housing", live: 4 },
  { domain: "buildings", name: "Buildings and land", live: 1 },
  { domain: "311", name: "311 and city services", live: 1 },
  { domain: "safety", name: "Safety", live: 0 },
  { domain: "transit", name: "Transit and streets", live: 0 },
  { domain: "business", name: "Business and jobs", live: 0 },
  { domain: "health", name: "Health and environment", live: 0 },
];
