// Map overlays: things drawn over whatever measure the map shows (subway lines,
// street-cleaning curbs, free help with public restrooms among it). Any number can be on at once; turning one on or off leaves the others alone.
import type { LayerId, ViewSearch } from "@bludhaven/schema";
import { m } from "../paraglide/messages.js";

/** The overlays, in the order their buttons and keys appear. */
export const MAP_OVERLAYS = ["subwaymap", "asp", "help"] as const;
export type MapOverlay = (typeof MAP_OVERLAYS)[number];

/** Links from before free help name the restrooms alone: `restrooms` is the Help layer showing restrooms. */
export const LEGACY_RESTROOMS = "restrooms";
/** The Help layer is on (by its key, or by the older restrooms key). */
export const helpOn = (layers: readonly LayerId[]) => layers.includes("help") || layers.includes(LEGACY_RESTROOMS);

/** The Streets Plan's priority streets: drawn over the map, opened by a search, with no button of its own. */
export const PRIORITY = "priority";
/** One of the overlays (or the older restrooms key, or the priority streets). */
export const isMapOverlay = (l: LayerId) => (MAP_OVERLAYS as readonly string[]).includes(l) || l === LEGACY_RESTROOMS || l === PRIORITY;
/** The default base map: plain rent under borough lines, with nothing asked of it. */
const isPlainRent = (layers: readonly LayerId[]) => layers.every((l) => l === "rent" || l === "boro" || isMapOverlay(l));

/**
 * The view with one overlay switched. Over the plain rent map an overlay takes the stage (the panel and
 * the chips are then about it, not about rent, which a subway map read as a rent map otherwise); over a
 * measure someone chose, it draws on top and the measure stays. Turning the last overlay off over an
 * empty map brings back rent.
 */
export function withOverlay(search: Pick<ViewSearch, "layers">, id: MapOverlay): Partial<ViewSearch> {
  const on = id === "help" ? helpOn(search.layers) : search.layers.includes(id);
  if (on) {
    const rest = search.layers.filter((l) => l !== id && !(id === "help" && l === LEGACY_RESTROOMS));
    return { layers: rest.some((l) => l !== "boro") ? rest : ["rent", "boro"] };
  }
  const base = isPlainRent(search.layers) ? search.layers.filter((l) => l !== "rent") : search.layers;
  const layers = [...base.filter((l) => l !== "boro"), id, "boro"];
  return base !== search.layers
    ? { layers, cat: undefined, steps: [], year: undefined, from: undefined, rank: undefined }
    : { layers };
}

const STREET_NAME: Partial<Record<LayerId, () => string>> = {
  subwaymap: m.app_street_subway,
  asp: m.app_street_asp,
  help: m.app_street_help,
  [LEGACY_RESTROOMS]: m.app_street_restrooms,
  [PRIORITY]: m.ps_map_title,
};

/**
 * What the map shows when street-level overlays (curbs, free help, the subway alone) are on with no measure
 * under them, so the chips name those instead of the rent the map would otherwise default to. A
 * question kept for the panel ("can I park near Grand Central") doesn't make it a rent map.
 */
export function streetAlone(layers: readonly LayerId[]): string | undefined {
  if (layers.some((l) => l !== "boro" && !isMapOverlay(l))) return undefined;
  // The subway names the map only when it's the only overlay: with others on, they lead.
  const others = layers.filter((l) => l !== "boro" && l !== "subwaymap");
  const names = (others.length ? others : layers).flatMap((l) => STREET_NAME[l]?.() ?? []);
  return names.length ? names.join(" + ") : undefined;
}

/** Layers the site no longer draws; an old link that names one opens the plain rent map instead. */
const RETIRED = new Set(["trafficcams"]);
export function withoutRetired(search: ViewSearch): ViewSearch {
  if (!search.layers.some((l) => RETIRED.has(l))) return search;
  const layers = search.layers.filter((l) => !RETIRED.has(l));
  return { ...search, layers: layers.some((l) => l !== "boro") ? layers : ["rent", "boro"] };
}
