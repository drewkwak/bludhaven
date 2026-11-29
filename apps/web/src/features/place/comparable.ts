// Which datasets Compare lists, kept apart from the component so tests can import it.
import { LAYER_INFO, indexEntry } from "@bludhaven/catalog";

/** Lists of places or infrastructure, not records of activity. */
const SKIP = new Set(["pluto", "subway", "citibike", "geo", "trees", "311"]);

/** Record types worth comparing area to area: tier 1, and not lists of places or infrastructure. */
export const comparable = (ds: string) =>
  !!LAYER_INFO[ds] && indexEntry(ds)?.tier === 1 && !SKIP.has(ds);
