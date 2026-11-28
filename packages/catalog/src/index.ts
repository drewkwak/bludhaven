// The catalog: every dataset by domain, with what is live and where it comes from.
import type { LayerId } from "@bludhaven/schema";
import { TIER1_DATASETS, type DatasetInfo } from "./tier1";
import TIER2_INDEX from "./tier2.index.gen.json";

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

export type { DatasetInfo } from "./tier1";

/** Kept while the app moves to DATASET_INDEX + loadDatasetDetails(); tier 1 only. */
export const DATASETS: Record<string, DatasetInfo> = TIER1_DATASETS;

const BASE_DOMAINS: Record<string, string> = { rent: "housing", hpd: "housing", evictions: "housing", affordable: "housing", "311": "311", dob: "buildings", geo: "reference" };

export interface DatasetIndexEntry {
  id: string;
  name: string;
  domain: string;
  /** 1: hand-configured; 2: generated from the inventory. */
  tier: number;
}

/** Every dataset, small enough for the client bundle. Details load with loadDatasetDetails(). */
export const DATASET_INDEX: DatasetIndexEntry[] = [
  ...Object.values(TIER1_DATASETS).map((d) => ({ id: d.id, name: d.name, domain: d.domain ?? BASE_DOMAINS[d.id] ?? "reference", tier: 1 })),
  ...(TIER2_INDEX as DatasetIndexEntry[]),
];

/** Source, link, cadence, licence and notes for every dataset (a separate chunk). */
export const loadDatasetDetails = async (): Promise<Record<string, DatasetInfo>> => (await import("./details")).DETAILS;

/** Domains in the catalog and how many datasets in each are live. */
export const CATALOG = [
  { domain: "housing", name: "Housing" },
  { domain: "buildings", name: "Buildings and land" },
  { domain: "311", name: "311 and city services" },
  { domain: "safety", name: "Safety" },
  { domain: "transit", name: "Transit and streets" },
  { domain: "business", name: "Business and jobs" },
  { domain: "health", name: "Health and environment" },
  { domain: "education", name: "Education" },
  { domain: "social", name: "Social services" },
  { domain: "government", name: "City government" },
].map((c) => ({ ...c, live: DATASET_INDEX.filter((d) => d.domain === c.domain).length }));
