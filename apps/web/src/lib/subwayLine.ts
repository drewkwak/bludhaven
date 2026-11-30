// "Cheap 2 bedroom near the L train" (QA-129): a subway line named in a question, and how far each
// place is on foot from that line's nearest station, from the transit set's stations and their
// routes. Pure.
import { DETOUR, metresBetween, type Station } from "./transit";

/** The lines the subway runs, as the MTA names them. */
const ROUTES = new Set([
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "J",
  "L",
  "M",
  "N",
  "Q",
  "R",
  "W",
  "Z",
  "S",
]);
/** "Near" a line: a walk this long or shorter to one of its stations. */
export const LINE_WALK_MIN = 10;

/**
 * The line a question names: "the L train", "near the G", "on the 7 line", "A train". A lone
 * lowercase "a train" is an article, not the A.
 */
export function lineAsked(q: string): string | undefined {
  const m =
    /\b(?:the\s+)([A-Za-z]|[1-7])\s*(?:train|line)s?\b/i.exec(q) ??
    /\b([A-Z]|[1-7])\s*(?:train|line)s?\b/.exec(q) ??
    /\b(?:near|by|on|along|off|close to)\s+the\s+([A-Z]|[1-7])\b(?!['’]s)/.exec(q);
  const r = m?.[1]?.toUpperCase();
  return r && ROUTES.has(r) ? r : undefined;
}

/** The stations a line stops at. */
export const lineStations = (stations: readonly Station[], route: string) =>
  stations.filter((s) => s[4].split(/\s+/).includes(route));

/** Walking minutes from a point to the nearest of these stations, and its name. */
export function walkToLine(
  stops: readonly Station[],
  p: readonly [number, number],
  walkMPerMin: number,
): { minutes: number; station: string } | undefined {
  let best: { minutes: number; station: string } | undefined;
  for (const s of stops) {
    const minutes = (metresBetween(p, [s[2], s[3]]) * DETOUR) / walkMPerMin;
    if (!best || minutes < best.minutes) best = { minutes, station: s[1] };
  }
  return best;
}
