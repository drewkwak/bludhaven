// Map overlays: things drawn over whatever measure the map shows (subway lines, live traffic cameras,
// street-cleaning curbs, public restrooms). Any number can be on at once; turning one on or off leaves the others alone.
import type { LayerId, ViewSearch } from "@bludhaven/schema";

/** The overlays, in the order their buttons and keys appear. */
export const MAP_OVERLAYS = ["subwaymap", "trafficcams", "asp", "restrooms"] as const;
export type MapOverlay = (typeof MAP_OVERLAYS)[number];

const isOverlay = (l: LayerId) => (MAP_OVERLAYS as readonly string[]).includes(l);
/** The default base map: plain rent under borough lines, with nothing asked of it. */
const isPlainRent = (layers: readonly LayerId[]) => layers.every((l) => l === "rent" || l === "boro" || isOverlay(l));

/**
 * The view with one overlay switched. Cameras and parking are about the street right now, so over the
 * plain rent map they take the stage (the panel and the chips are then about them, not about rent);
 * over a measure someone chose, they draw on top and the measure stays. The subway always draws on
 * top. Turning the last overlay off over an empty map brings back rent.
 */
export function withOverlay(search: Pick<ViewSearch, "layers">, id: MapOverlay): Partial<ViewSearch> {
  const on = search.layers.includes(id);
  if (on) {
    const rest = search.layers.filter((l) => l !== id);
    return { layers: rest.some((l) => l !== "boro") ? rest : ["rent", "boro"] };
  }
  const base =
    id !== "subwaymap" && isPlainRent(search.layers) ? search.layers.filter((l) => l !== "rent") : search.layers;
  const layers = [...base.filter((l) => l !== "boro"), id, "boro"];
  return id !== "subwaymap" && base !== search.layers
    ? { layers, cat: undefined, steps: [], year: undefined, from: undefined, rank: undefined }
    : { layers };
}
