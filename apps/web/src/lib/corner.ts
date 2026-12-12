// A corner typed into the search box ("1st and 17th", "34th and 5th", "Atlantic and Flatbush",
// "Broadway & Wall St"): the street-cleaning set's corner table says where it is, so the map opens
// there instead of the question going to Ask (messy round 2, Nov 30). The address search has no corners.
import { cornerKey, cornerShard, type AspCorners } from "@bludhaven/schema/asp";
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { boroDigit, BORO_NAME, cornerKeys, cornerOf as streetsOf } from "./parkPlace";
import { pubJson } from "./pub";
import { ORDINAL_RE } from "./text";

/** Words before a corner ("corner of", "the intersection of") and a borough after it with no comma ("… Flatbush Ave Brooklyn"). */
const LEAD_IN = /^\s*(?:at\s+)?(?:the\s+)?(?:corner|intersection)\s+of\s+/i;
const BORO_AFTER = /\s+(?:in\s+)?(?:manhattan|brooklyn|queens|(?:the\s+)?bronx|staten island)\s*$/i;

/** The two streets of a typed corner, without the words around them. */
export function cornerOf(text: string): [string, string] | undefined {
  return streetsOf(text.replace(LEAD_IN, "").replace(BORO_AFTER, ""));
}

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
    if (ORDINAL_RE.test(x))
      return [x, `${x} Avenue`, `${x} Street`, `East ${x} Street`, `West ${x} Street`];
    // East or West and a bare number ("W 42nd") is a street.
    if (/^(?:e|w|east|west)\.?\s+\d+(st|nd|rd|th)?$/i.test(x)) return [x, `${x} Street`];
    // A bare name: an avenue or a street, and a street split East and West ("Houston" is East or West Houston Street).
    if (/^[a-z][a-z' .-]+$/i.test(x)) return [x, `${x} Avenue`, `${x} Street`, `East ${x} Street`, `West ${x} Street`];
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
  // Every pair of readings, the readings closest to what was typed first, so the cap never cuts those.
  const [xs, ys] = [more(a), more(b)];
  const pairs = xs.flatMap((x, i) => ys.map((y, j) => ({ k: cornerKey(x, y), r: i + j })));
  keys.push(...pairs.sort((p, q) => p.r - q.r).map((p) => p.k));
  return [...new Set(keys)];
}

/** Readings tried at most: two streets read every way are a few dozen shard files. */
const MAX_READINGS = 24;

export type Corner =
  | { spot: { lon: number; lat: number; label: string; boro: number } }
  | { which: { boro: string; lon: number; lat: number }[]; label: string };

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
  // Every reading's shards at once (each is cached).
  const shard = (dir: string, key: string) =>
    pubJson<AspCorners>(`${dir}${cornerShard(key)}.json`).catch(() => ({}) as AspCorners);
  const shards = await Promise.all(keys.map((key) => Promise.all(dirs.map((d) => shard(d, key)))));
  // The first reading the city has, with every reading that is the same two streets but for East or
  // West, from both tables: "34th and 5th" is 5th Ave & E 34th St in Manhattan (crash corners) and
  // 5th Ave & 34th St in Brooklyn (cleaning signs), so both boroughs count (QA-260).
  const first = keys.findIndex((_, i) => shards[i]!.some((sh) => sh[keys[i]!]?.length));
  if (first < 0) return undefined;
  const family = sameStreets(keys[first]!);
  const per = new Map<number, [number, number]>();
  for (const [i, key] of keys.entries()) {
    if (sameStreets(key) !== family) continue;
    for (const sh of shards[i]!) for (const [b, lon, lat] of sh[key] ?? []) if (!per.has(b)) per.set(b, [lon, lat]);
  }
  const boros = [...per.keys()].filter((b) => !want || b === want);
  const spot = (b: number) => ({ spot: { lon: per.get(b)![0], lat: per.get(b)![1], label, boro: b } });
  if (boros.length === 1) return spot(boros[0]!);
  if (!boros.length) return undefined;
  // Two numbered streets ("34th and 5th", "1st and 17th") are Manhattan's grid when Manhattan has
  // them: that is what nearly everyone typing them means. Any other tie asks which borough.
  if (NUMBERED.test(c[0]) && NUMBERED.test(c[1]) && boros.includes(1)) return spot(1);
  return { which: boros.sort((a, b) => (a === 1 ? -1 : b === 1 ? 1 : a - b)).map((b) => ({ boro: BORO_NAME[b]!, lon: per.get(b)![0], lat: per.get(b)![1] })), label };
}

/** A numbered street as typed: "34th", "5th Ave", "E 17th St", "fifth avenue". */
const NUMBERED = /^\s*(?:(?:e|w|east|west)\.?\s+)?(?:\d+(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\b/i;
/** A corner key without East or West, so both sides of an avenue read as one corner. */
const sameStreets = (key: string) =>
  key
    .split("|")
    .map((s) => s.replace(/^(EAST|WEST) /, ""))
    .sort()
    .join("|");

/** Whether text is shaped like two streets ("1st Ave & E 17th St", "Broadway and Wall"), not just any "X and Y". */
export function streetShaped(pair: readonly [string, string] | readonly string[]): boolean {
  // One side clearly a street ("42nd and Park"), the other a short name.
  const street = (x: string) => NUMBERED.test(x) || TYPED.test(x.trim()) || /\b(broadway|bowery)\b/i.test(x);
  return pair.length === 2 && pair.some(street) && pair.every((x) => x.trim().split(/\s+/).length <= 3);
}
