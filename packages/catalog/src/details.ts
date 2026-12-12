// Everything about each dataset that the catalog page and Sources list show on demand.
import { NYC, NY_OPEN, NYS, NYS_HEALTH, OPEN, TIER1_DATASETS, type DatasetInfo } from "./tier1";
import { EXPANSION_DATASETS } from "./expansion";
import TIER2_INDEX from "./tier2.index.gen.json";
import TIER2_DETAILS from "./tier2.details.gen.json";
import { TIER2_NAMES, TIER2_SOURCES } from "./tier2.fixes";

export interface CompactTier2Detail {
  name: string;
  source: string;
  pid: string;
  portal?: "nys" | "nyshealth";
  zip?: true;
  cadence: string;
  notes: string;
}

const PORTAL_URL = { nyc: NYC, nys: NYS, nyshealth: NYS_HEALTH } as const;
const INDEX_DOMAIN = new Map((TIER2_INDEX as { id: string; domain: string }[]).map((e) => [e.id, e.domain]));

export function hydrateTier2Detail(id: string, d: CompactTier2Detail, domain = INDEX_DOMAIN.get(id)): DatasetInfo {
  const url = PORTAL_URL[d.portal ?? "nyc"](d.pid);
  return {
    id,
    name: TIER2_NAMES[id] ?? d.name,
    source: TIER2_SOURCES[id] ?? d.source,
    sourceUrl: url,
    geography: d.zip ? "ZIPs" : "Census tracts, NTAs, ZIPs",
    cadence: d.cadence,
    licence: d.portal ? NY_OPEN : OPEN,
    ...(domain ? { domain } : {}),
    notes: d.notes,
  };
}

const hydratedTier2: Record<string, DatasetInfo> = Object.fromEntries(
  Object.entries(TIER2_DETAILS as Record<string, CompactTier2Detail>).map(([id, d]) => [id, hydrateTier2Detail(id, d)]),
);

export const DETAILS: Record<string, DatasetInfo> = { ...TIER1_DATASETS, ...EXPANSION_DATASETS, ...hydratedTier2 };
