// The catalog: every dataset by domain, with what is live and where it comes from.
import type { LayerId } from "@bludhaven/schema";
import { TIER1_DATASETS, type DatasetInfo } from "./tier1";
import { EXPANSION_DATASETS } from "./expansion";
import TIER2_INDEX from "./tier2.index.gen.json";
import { titleOf } from "./names";
import { language } from "./language";
import { DOMAINS_ES, NOTES_ES } from "./names.es";
import { DOMAINS_ZH_HANS, NOTES_ZH_HANS } from "./names.zh-hans";
import { DOMAINS_ZH_HANT, NOTES_ZH_HANT } from "./names.zh-hant";

/** Domain names and layer notes by language; English is the code's own. */
const DOMAINS: Record<string, Record<string, string>> = { es: DOMAINS_ES, "zh-hans": DOMAINS_ZH_HANS, "zh-hant": DOMAINS_ZH_HANT };
const NOTES: Record<string, Record<string, string>> = { es: NOTES_ES, "zh-hans": NOTES_ZH_HANS, "zh-hant": NOTES_ZH_HANT };

export interface LayerInfo {
  name: string;
  sub: string;
  /** Overlays draw as ice density over a grayed colored layer; only one at a time. */
  overlay: boolean;
  dataset?: string;
  /** The publisher's name when the title differs (QA-83): menus match it and the source line can show it. */
  official?: string;
}

export type { DatasetInfo } from "./tier1";

/** The hand-configured (tier 1) datasets with their details; Ask's core set is built from these. */
export const DATASETS: Record<string, DatasetInfo> = TIER1_DATASETS;

const BASE_DOMAINS: Record<string, string> = { rent: "housing", hpd: "housing", evictions: "housing", affordable: "housing", "311": "311", dob: "buildings", geo: "reference" };

export interface DatasetIndexEntry {
  id: string;
  name: string;
  domain: string;
  /** 1: hand-configured; 2: generated from the inventory. */
  tier: number;
  /** The source is no longer updated: marked inactive or historical, or untouched for three years. */
  archived?: true;
}

/** Every dataset, small enough for the client bundle. Details load with loadDatasetDetails(). */
export const DATASET_INDEX: DatasetIndexEntry[] = [
  ...[...Object.values(TIER1_DATASETS), ...Object.values(EXPANSION_DATASETS)].map((d) => ({ id: d.id, name: d.name, domain: d.domain ?? BASE_DOMAINS[d.id] ?? "reference", tier: 1 })),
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
].map(({ domain, name: en }) => ({
  domain,
  /** In the page's language (setCatalogLanguage). */
  get name() {
    return DOMAINS[language()]?.[domain] || en;
  },
  live: DATASET_INDEX.filter((d) => d.domain === domain).length,
}));

const BY_ID = new Map(DATASET_INDEX.map((d) => [d.id, d]));
export const indexEntry = (id: string) => BY_ID.get(id);
/** The domain a dataset belongs to, from the small index. */
export const domainOfId = (id: string) => BY_ID.get(id)?.domain ?? BASE_DOMAINS[id] ?? "reference";

const SUB: Record<string, string> = {
  hpd: "Housing code violations by inspection year",
  evictions: "Executed by city marshals, residential",
  "311": "All service requests, by ZIP",
  affordable: "Housing New York, by project start year",
  dob: "DOB NOW permits issued",
};

/** A layer note in the page's language: its own note, else its geography and cadence word by word. */
function noteIn(k: string, en: string, parts?: [string, string]): string {
  const notes = NOTES[language()];
  if (!notes) return en;
  const own = notes[`id:${k}`];
  if (own) return own;
  if (!parts) return en;
  const [g, c] = parts.map((x) => notes[x]);
  return g && c ? `${g} · ${c}` : en;
}

/** A dataset's geography and cadence in the page's language, each word group as published when it has no entry. */
export const geoCadence = (geography: string, cadence: string): string => {
  const notes = NOTES[language()];
  return notes ? `${notes[geography] ?? geography} · ${notes[cadence] ?? cadence}` : `${geography} · ${cadence}`;
};

/** A layer's name and note follow the page's language (getters, read at render). */
function localized(k: string, raw: string, en: Omit<LayerInfo, "name" | "sub"> & { name: string; sub: string }, parts?: [string, string]): LayerInfo {
  const { name, sub, ...rest } = en;
  return {
    ...rest,
    get name() {
      return language() === "en" ? name : titleOf(k, raw);
    },
    get sub() {
      return noteIn(k, sub, parts);
    },
  };
}

function layerInfo(k: string): LayerInfo | undefined {
  if (k === "rent") return localized(k, "Median gross rent", { name: "Median gross rent", sub: "ACS 5-year, census tracts, capped at $3,500", overlay: false, dataset: "rent" });
  if (k === "boro") return localized(k, "Borough lines", { name: "Borough lines", sub: "City Planning, 2020", overlay: false });
  const d = BY_ID.get(k);
  if (!d || k === "geo") return undefined;
  const t1 = TIER1_DATASETS[k] ?? EXPANSION_DATASETS[k];
  const name = titleOf(k, d.name, "en");
  return localized(
    k,
    d.name,
    { name, sub: SUB[k] ?? (t1 ? `${t1.geography} · ${t1.cadence}` : ""), overlay: true, dataset: k, ...(name !== d.name ? { official: d.name } : {}) },
    t1 ? [t1.geography, t1.cadence] : undefined,
  );
}

/** Every layer: rent, borough lines, and every dataset as an overlay. Keyed by layer id (C7). */
export const LAYER_INFO: Record<LayerId, LayerInfo> = Object.fromEntries(
  ["rent", "boro", ...DATASET_INDEX.map((d) => d.id).filter((d) => d !== "rent" && d !== "geo")].map((k) => [k, layerInfo(k)!]),
);

export { friendlyName, titleOf, TITLES } from "./names";
export { setCatalogLanguage } from "./language";
export { PRESETS, type Preset, type PresetGroup, type PresetMeasure } from "./presets";
