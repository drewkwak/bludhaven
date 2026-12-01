// Small readers for the trip box: "work" as a destination, and a station typed by its name.
import type { Station } from "./transit";

/** "Work", "my job", "the office": the saved work place, not a place to look up. */
export const isWork = (s: string) => /^(?:to\s+)?(?:(?:my|the)\s+)?(?:work|job|office|workplace)$/i.test(s.trim());

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(street|st)\b/g, "st")
    .replace(/\b(avenue|ave|av)\b/g, "av")
    .replace(/\b(square|sq)\b/g, "sq")
    .replace(/\b(station|stop|subway)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * The station a name means: the whole name ("14 St-Union Sq") or one of its parts ("Union Sq",
 * "Times Sq"), when all the stations so named are one place (a complex's parts sit within a few
 * hundred metres). "14 St" names several, so it's left to the address search.
 */
export function stationNamed(stations: Station[], text: string): Station | undefined {
  const q = norm(text);
  if (q.length < 3) return undefined;
  const hits = stations.filter((s) => norm(s[1]) === q || s[1].split(/[-/]/).some((p) => norm(p) === q));
  if (!hits.length) return undefined;
  const [x, y] = [hits[0]![2], hits[0]![3]];
  return hits.every((h) => Math.abs(h[2] - x) < 0.005 && Math.abs(h[3] - y) < 0.004) ? hits[0] : undefined;
}

/** Two names that are the same apart from case and punctuation ("Park Slope", "park-slope"). */
export const sameName = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The middle of a neighborhood in parts ("Midtown" is Midtown South and Midtown-Times Square): the
 * mean of its parts' middles, not the first part's, which would put Midtown at 23 St. */
export function middleOf(place: { kind: string; id: string; center: [number, number] }, nta: Record<string, readonly [string, string, number, number]>): [number, number] {
  if (place.kind !== "nta" || !place.id.includes("+")) return place.center;
  const parts = place.id.split("+").map((id) => nta[id]).filter((x) => !!x);
  if (!parts.length) return place.center;
  return [parts.reduce((a, x) => a + x[2], 0) / parts.length, parts.reduce((a, x) => a + x[3], 0) / parts.length];
}
