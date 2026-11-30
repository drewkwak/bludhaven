// A corner typed into the search box ("1st and 17th", "34th and 5th", "Atlantic and Flatbush",
// "Broadway & Wall St"): the street-cleaning set's corner table says where it is, so the map opens
// there instead of the question going to Ask (messy round 2, Nov 30). The address search has no corners.
import { cornerKey, cornerShard, type AspCorners } from "@bludhaven/schema/asp";
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { boroDigit, BORO_NAME, cornerKeys, cornerOf } from "./parkPlace";
import { pubJson } from "./pub";

export { cornerOf };

const TYPED =
  /\b(st|street|ave|avenue|av|rd|road|pl|place|blvd|boulevard|pkwy|parkway|dr|drive|ln|lane|ct|court|ter|terrace|sq|square|hwy|highway|way|plaza|plz|broadway|bowery)\.?\s*$/i;

/**
 * Every way to read two typed streets, most likely first: as typed (lib/parkPlace), then a bare
 * ordinal as an avenue too ("34th and 5th"), then a bare name as an avenue or a street ("Atlantic
 * and Flatbush").
 */
export function cornerReadings(a: string, b: string): string[] {
  const more = (s: string) => {
    const x = s.trim();
    if (TYPED.test(x)) return [x];
    if (/^\d+(st|nd|rd|th)?$/i.test(x))
      return [x, `${x} Avenue`, `${x} Street`, `East ${x} Street`, `West ${x} Street`];
    if (/^[a-z][a-z' .-]+$/i.test(x)) return [x, `${x} Avenue`, `${x} Street`];
    return [x];
  };
  const keys: string[] = [];
  // Two bare numbers ("1st and 17th", "34th and 5th"): the smaller is the avenue, as New Yorkers say it.
  const n = [a, b].map((s) => /^\s*(\d+)(st|nd|rd|th)?\s*$/i.exec(s)?.[1]);
  if (n[0] && n[1] && n[0] !== n[1]) {
    const [ave, st] = Number(n[0]) < Number(n[1]) ? [a, b] : [b, a];
    for (const y of [`East ${st.trim()} Street`, `West ${st.trim()} Street`, `${st.trim()} Street`])
      keys.push(cornerKey(`${ave.trim()} Avenue`, y));
  }
  keys.push(...cornerKeys(a, b));
  for (const x of more(a)) for (const y of more(b)) keys.push(cornerKey(x, y));
  return [...new Set(keys)];
}

/** Readings tried at most: two streets read every way are a few dozen shard files. */
const MAX_READINGS = 24;

export type Corner =
  { spot: { lon: number; lat: number; label: string; boro: number } } | { which: string[]; label: string };

/** Where a typed corner is, from the corner table; undefined when the text is no corner the city has. */
export async function cornerTyped(boot: Boot, text: string): Promise<Corner | undefined> {
  const c = cornerOf(text);
  if (!c) return undefined;
  // Street cleaning's corners (its signs), then every corner NYPD has a crash at, which covers the
  // streets with no cleaning rules (Midtown).
  const dirs = (
    await Promise.all(
      (["asp", "intersections"] as const).map((id) =>
        boot.root.datasets[id]
          ? loadManifest(boot.root, boot.datasets, id).then(
              (m) => (m?.files as { corners?: string } | undefined)?.corners,
              () => undefined,
            )
          : Promise.resolve(undefined),
      ),
    )
  ).filter((d): d is string => !!d);
  if (!dirs.length) return undefined;
  const label = `${c[0].trim()} & ${c[1].trim()}`;
  const want = boroDigit(text);
  const keys = cornerReadings(...c).slice(0, MAX_READINGS);
  // Every reading's shards at once (each is cached), then the first reading the city has.
  const shard = (dir: string, key: string) =>
    pubJson<AspCorners>(`${dir}${cornerShard(key)}.json`).catch(() => ({}) as AspCorners);
  const shards = await Promise.all(keys.map((key) => Promise.all(dirs.map((d) => shard(d, key)))));
  for (const [i, key] of keys.entries()) {
    const hits = shards[i]!.map((sh) => sh[key]).find((h) => h?.length);
    if (!hits) continue;
    const mine = want ? hits.filter((h) => h[0] === want) : hits;
    // The same two streets cross more than once in a borough (a curved street): the first is near enough.
    const boros = [...new Set(mine.map((h) => h[0]))];
    if (boros.length === 1) {
      const [b, lon, lat] = mine[0]!;
      return { spot: { lon, lat, label, boro: b } };
    }
    if (boros.length > 1) return { which: boros.map((b) => BORO_NAME[b]!), label };
  }
  return undefined;
}
