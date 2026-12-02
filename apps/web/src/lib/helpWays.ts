// The city's own ways in for help the map can't show as places: shelter goes through intake offices
// (the dots are drop-in centers only), and free eviction lawyers through the Tenant Helpline. Shown
// above the list when the reader asks for that kind, so a short list is never the whole answer.
import { m } from "../paraglide/messages.js";
import type { HelpKind } from "@bludhaven/schema/help";

export interface Ways {
  title: string;
  lines: readonly string[];
}

export const WAYS: Partial<Record<HelpKind, Ways>> = {
  shelter: {
    get title() { return m.tpl_ways_shelter_title(); },
    get lines() {
      return [m.tpl_ways_shelter_families(), m.tpl_ways_shelter_men(), m.tpl_ways_shelter_women(), m.tpl_ways_shelter_couples(), m.tpl_ways_shelter_311()];
    },
  },
  legal: {
    get title() { return m.tpl_ways_legal_title(); },
    get lines() { return [m.tpl_ways_legal_eviction(), m.tpl_ways_legal_fjc()]; },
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
