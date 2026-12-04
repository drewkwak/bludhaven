// Everything about each dataset that the catalog page and Sources list show on demand.
import { TIER1_DATASETS, type DatasetInfo } from "./tier1";
import { EXPANSION_DATASETS } from "./expansion";
import TIER2_DETAILS from "./tier2.details.gen.json";
import { TIER2_NAMES, TIER2_SOURCES } from "./tier2.fixes";

const fixed = (all: Record<string, DatasetInfo>): Record<string, DatasetInfo> =>
  Object.fromEntries(Object.entries(all).map(([id, d]) => [id, { ...d, name: TIER2_NAMES[id] ?? d.name, source: TIER2_SOURCES[id] ?? d.source }]));

export const DETAILS: Record<string, DatasetInfo> = { ...TIER1_DATASETS, ...EXPANSION_DATASETS, ...fixed(TIER2_DETAILS as Record<string, DatasetInfo>) };
