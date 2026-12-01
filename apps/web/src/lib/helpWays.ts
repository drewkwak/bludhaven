// The city's own ways in for help the map can't show as places: shelter goes through intake offices
// (the dots are drop-in centers only), and free eviction lawyers through the Tenant Helpline. Shown
// above the list when the reader asks for that kind, so a short list is never the whole answer.
import type { HelpKind } from "@bludhaven/schema/help";

export interface Ways {
  title: string;
  lines: readonly string[];
}

export const WAYS: Partial<Record<HelpKind, Ways>> = {
  shelter: {
    title: "Shelter: where to go tonight",
    lines: [
      "Families with children: PATH, 151 E 151st St, Bronx. Open 24 hours",
      "Single men: 400-430 E 30th St, Manhattan. Open 24 hours",
      "Single women: Franklin Shelter, 1122 Franklin Ave, Bronx. Open 24 hours",
      "Couples without children: AFIC, 400-430 E 30th St, Manhattan",
      "Anywhere, any time: call 311. The dots are drop-in centers only",
    ],
  },
  legal: {
    title: "Free lawyers",
    lines: [
      "Facing eviction: call 311 and ask for the Tenant Helpline",
      "The dots are Family Justice Centers, for domestic and gender-based violence",
    ],
  },
};

/** The ways in for the kinds switched on, when the reader narrowed to a few. */
export function waysFor(kinds: readonly HelpKind[], all: number): Ways[] {
  if (kinds.length >= all || kinds.length > 2) return [];
  return kinds.map((k) => WAYS[k]).filter((w): w is Ways => !!w);
}

/** A walk under 45 minutes in minutes; farther, the distance, since nobody walks that. */
export const awayLabel = (m: number, walk: (m: number) => number): string =>
  walk(m) <= 45 ? `${walk(m)} min` : `${(m / 1000).toFixed(1)} km`;

/** Roughly within the map's view: half a 512 px tile's span either way of its middle. */
export function onScreen(p: [number, number], v: { lon: number; lat: number; zoom: number }) {
  const span = 360 / 2 ** v.zoom;
  return Math.abs(p[0] - v.lon) < span / 2 && Math.abs(p[1] - v.lat) < (span / 2) * 0.76;
}
