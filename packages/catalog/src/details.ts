// Everything about each dataset that the catalog page and Sources list show on demand.
import { TIER1_DATASETS, type DatasetInfo } from "./tier1";
import { EXPANSION_DATASETS } from "./expansion";
import TIER2_DETAILS from "./tier2.details.gen.json";

export const DETAILS: Record<string, DatasetInfo> = { ...TIER1_DATASETS, ...EXPANSION_DATASETS, ...(TIER2_DETAILS as Record<string, DatasetInfo>) };
