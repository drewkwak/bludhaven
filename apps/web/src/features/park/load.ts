// Street cleaning on the map: the asp set's files, read in the browser from /pub (they never change
// under one manifest), and finding the spot a parking question names: a corner from the set's own
// corner table (the city's address search doesn't know corners, QA-239), else the address search.
import { cornerShard, type AspCorners, type AspIndex, type AspSide, type AspTile } from "@bludhaven/schema/asp";
import type { Boot } from "../../lib/boot";
import { loadManifest } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { geocodeAll } from "../../lib/parse";
import { boroDigit, cornerKeys, cornerOf, BORO_NAME } from "../../lib/parkPlace";

type Files = { index?: string; tiles?: string; corners?: string };
const files = async (boot: Boot): Promise<Files | undefined> =>
  (await loadManifest(boot.root, boot.datasets, "asp").catch(() => undefined))?.files as Files | undefined;

/** The block sides in these tiles, in the order asked (a tile with no curbs, over water, is empty). */
export async function curbTiles(boot: Boot, keys: readonly string[]): Promise<{ key: string; sides: AspSide[] }[]> {
  const f = await files(boot);
  if (!f?.tiles) return [];
  return Promise.all(
    keys.map(async (key) => ({
      key,
      sides: await pubJson<AspTile>(`${f.tiles}${key}.json`).then(
        (t) => t.sides,
        () => [] as AspSide[],
      ),
    })),
  );
}

/** The day DOT's sign table was last updated. */
export async function curbsAsOf(boot: Boot): Promise<string | null> {
  const f = await files(boot);
  return f?.index
    ? pubJson<AspIndex>(f.index).then(
        (i) => i.as_of,
        () => null,
      )
    : null;
}

export type Spot = { lon: number; lat: number; label: string };
export type Found = { spot: Spot } | { which: Spot[] } | { street: string } | { none: true };

/**
 * Where a typed place is: a corner ("1st Ave & E 17th St"), an address or a named place. A corner in
 * several boroughs with none named comes back as `which`; a street named alone ("1st Ave") as
 * `street`, since a whole avenue isn't a spot.
 */
export async function findSpot(boot: Boot, text: string): Promise<Found> {
  const corner = cornerOf(text);
  if (corner) {
    const f = await files(boot);
    if (f?.corners) {
      for (const key of cornerKeys(...corner)) {
        const shard = await pubJson<AspCorners>(`${f.corners}${cornerShard(key)}.json`).catch(() => ({}) as AspCorners);
        const hits = shard[key];
        if (!hits?.length) continue;
        const want = boroDigit(text);
        const label = `${corner[0].trim()} & ${corner[1].trim()}`;
        const mine = want ? hits.filter((h) => h[0] === want) : hits;
        if (mine.length === 1) return { spot: { lon: mine[0]![1], lat: mine[0]![2], label } };
        if (mine.length > 1)
          return { which: mine.map(([b, lon, lat]) => ({ lon, lat, label: `${label}, ${BORO_NAME[b]}` })) };
      }
    }
  }
  // "1st Ave", "Bedford Avenue": a street alone. The address search would answer with some point on
  // it, which would be a guess.
  if (!/\d+\s*\S*\s+\S/.test(text.replace(/^\s*\d+(st|nd|rd|th)\s+/i, "")) && !corner && STREET_ONLY.test(text.trim()))
    return { street: text.trim() };
  // A place known by its name ("Grand Central", "Stuy Town") is where the name index puts it; the
  // address search answers a bare name with some street that shares a word with it.
  if (!/^\s*\d/.test(text) && boot.root.datasets.placenames) {
    const m = await import("../../lib/namedPlaces");
    const index = await m.loadNames(boot).catch(() => undefined);
    const lead = index ? m.findLeading(text.trim(), index) : undefined;
    if (lead && !lead.extra.replace(/[^a-z0-9]+/gi, ""))
      return { spot: { lon: lead.place.x, lat: lead.place.y, label: lead.place.n } };
  }
  const named = /\b(ny|nyc|new york|brooklyn|queens|bronx|manhattan|staten island)\b/i.test(text);
  const c = (await geocodeAll(named ? text : `${text}, New York`).catch(() => []))[0];
  if (!c) return { none: true };
  return { spot: { lon: c.place.center[0], lat: c.place.center[1], label: text.trim() } };
}
const STREET_ONLY =
  /^(?:(?:e|w|n|s|east|west|north|south)\s+)?[\w' ]+?\s+(?:st|street|ave|avenue|av|rd|road|blvd|boulevard|pl|place|pkwy|parkway|dr|drive|ln|lane|ct|court)\.?$/i;
