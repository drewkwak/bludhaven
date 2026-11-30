// A building typed by its name alone ("Empire State Building", "Stuy Town", "Barclays") opens its
// home report, before a business that shares the name (QA-233: a Bronx contractor called "Empire
// State Building And Home Repairs") or a map of the neighborhood around it.
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "./boot";
import { loadManifest, type Places } from "./data";
import { findName, loadNames, looseName, lotOfName, nameTails, normName, type NameIndex, type PlaceName } from "./namedPlaces";
import { pubJson } from "./pub";

/** Short forms people type, as the names spell them out. */
const SHORT: [RegExp, string][] = [
  [/\bBLDG\b/g, "BUILDING"],
  [/\bCTR\b/g, "CENTER"],
  [/\bSTA\b/g, "STATION"],
  [/\bHSES\b/g, "HOUSES"],
];
/** The one word after a name that says it is a building. */
const BUILDING_WORD =
  /^ (CENTER|CENTRE|BUILDING|TOWER|TOWERS|HOUSES|APARTMENTS|STADIUM|ARENA|HALL|TERMINAL|STATION|PLAZA|GARDEN|GARDENS|VILLAGE)$/;
/** Open ground, not a building: a park opens on the map, not as a home report. */
const OPEN_GROUND = new Set(["park"]);

/** A named building: the lot its page opens, and for housing, the complex's other lots. */
export type NamedBuilding = { bbl: string; name: string; housing?: boolean; lots?: string[] };

const asBuilding = (p: PlaceName | undefined): NamedBuilding | undefined => {
  const bbl = p && !OPEN_GROUND.has(p.k) ? lotOfName(p) : undefined;
  if (!p || !bbl) return undefined;
  return p.k === "residential" ? { bbl, name: p.n, housing: true, lots: (p.lots ?? []).map(String) } : { bbl, name: p.n };
};

/**
 * Of places sharing a name, the housing one with a lot: "Kips Bay Towers" is filed both as the
 * towers' commercial lot and as the homes, and someone typing it means the homes.
 */
const housingFirst = (q: string, index: NameIndex) =>
  index.get(normName(q))?.find((p) => p.k === "residential" && lotOfName(p)) ?? findName(q, index);

/**
 * Housing names by their bare words: the house number in front and a common last word dropped, so
 * "Lefrak City" finds the city's "1 Lefrak City Plaza". Only names one place answers to, and never
 * one with a number left in it.
 */
const bareOf = new WeakMap<NameIndex, Map<string, PlaceName | null>>();
function bareName(key: string, index: NameIndex): PlaceName | undefined {
  let bare = bareOf.get(index);
  if (!bare) {
    bare = new Map();
    const tails = nameTails(index);
    for (const [k, ps] of index) {
      const homes = ps.filter((p) => p.k === "residential");
      if (!homes.length) continue;
      const ws = k.replace(/^\d+[A-Z]? /, "").split(" ");
      const keys = new Set([ws.join(" ")]);
      if (ws.length > 2 && tails.has(ws.at(-1)!)) keys.add(ws.slice(0, -1).join(" "));
      keys.delete(k);
      // Still a name, not an address: "1010 E 178 St Houses" is never "E 178 St".
      for (const b of [...keys].filter((b) => !/\d/.test(b))) bare.set(b, bare.has(b) && bare.get(b) !== homes[0] ? null : homes[0]!);
    }
    bareOf.set(index, bare);
  }
  return bare.get(key) ?? undefined;
}

/**
 * The building a whole typed text names, with the lot its page opens. Undefined for anything more
 * than a name (a question about it stays a question), for a neighborhood's or borough's own name
 * ("Co-op City", "Parkchester" open as neighborhoods), and for a place with no lot.
 */
export function buildingNamed(
  text: string,
  index: NameIndex,
  neighborhoods: readonly string[],
): NamedBuilding | undefined {
  const t = text.trim().replace(/[?.!]+$/, "");
  if (!t || t.split(/\s+/).length > 6) return undefined;
  const key = normName(t);
  if (!key || neighborhoods.some((n) => normName(n) === key)) return undefined;
  const spelled = SHORT.reduce((s, [re, w]) => s.replace(re, w), key);
  for (const q of new Set([key, spelled])) {
    const hit = asBuilding(housingFirst(q, index) ?? looseName(q, index) ?? bareName(q, index));
    if (hit) return hit;
  }
  // One word that is the whole name but a kind of building after it ("Barclays" is Barclays Center,
  // "Dakota" the Dakota Apartments), and only one such name: never a store's branch ("Starbucks").
  if (key.length >= 5 && !key.includes(" ")) {
    const ps = new Set(
      [...index.keys()]
        .filter((k) => BUILDING_WORD.test(k.slice(key.length)) && k.startsWith(`${key} `))
        .flatMap((k) => index.get(k)!),
    );
    if (ps.size === 1) return asBuilding([...ps][0]);
  }
  // A slip in a word ("Empire State Bulding", "Barclay Center", "Queensbrige Houses"): the one building
  // whose name is the same words, each within a letter or two, with one word right (round 2, Nov 30).
  for (const q of new Set([key, spelled])) {
    const hit = nearName(q, index);
    if (hit) return hit;
  }
  return undefined;
}

/** Letters added, dropped, changed or swapped between two words, stopping once past `max`. */
export function editsBetween(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      row.push(v);
      low = Math.min(low, v);
    }
    if (low > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prev[b.length]!;
}

/** How many slips a word of this length may have: none under 4 letters, one up to 7, two after. */
const slips = (w: string) => (w.length < 4 ? 0 : w.length <= 7 ? 1 : 2);

/** Every word in the names, with how many names use it. */
let vocabOf: { index: NameIndex; words: Map<string, number> } | undefined;
function vocab(index: NameIndex) {
  if (vocabOf?.index !== index) {
    const words = new Map<string, number>();
    for (const k of index.keys()) for (const w of k.split(" ")) words.set(w, (words.get(w) ?? 0) + 1);
    vocabOf = { index, words };
  }
  return vocabOf.words;
}

/**
 * The name word a typed word misspells: the fewest slips, then the commonest; itself when it is a
 * name word. With `not`, the nearest word other than that one.
 */
function nameWord(w: string, words: Map<string, number>, not?: string): string | undefined {
  if (!not && (words.has(w) || /\d/.test(w))) return words.has(w) ? w : undefined;
  let best: [string, number, number] | undefined;
  for (const [v, n] of words) {
    const max = slips(v);
    if (!max || v[0] !== w[0] || v === not) continue;
    const d = editsBetween(w, v, max);
    if (d > max) continue;
    if (!best || d < best[1] || (d === best[1] && n > best[2])) best = [v, d, n];
  }
  return best?.[0];
}

/**
 * The building a misspelled name means: each word put right against the names' own words, then the
 * name looked up as typed would be ("Queensbrige Houses" is Queensbridge Houses). Two words or more,
 * with at least one spelled right, so a single typo'd word never opens a stranger's building.
 */
function nearName(key: string, index: NameIndex): NamedBuilding | undefined {
  const ws = key.split(" ");
  if (ws.length < 2) return undefined;
  const words = vocab(index);
  if (!ws.some((w) => words.has(w) && w.length >= 3)) return undefined;
  const fixed = ws.map((w) => nameWord(w, words));
  if (fixed.some((w) => !w)) return undefined;
  const look = (q: string) =>
    q === key ? undefined : asBuilding(housingFirst(q, index) ?? looseName(q, index) ?? bareName(q, index));
  const first = look(fixed.join(" "));
  if (first) return first;
  // A slip that is itself a word ("Barclay" for Barclays): one word at a time, its nearest other word.
  for (let i = 0; i < fixed.length; i++) {
    const alt = nameWord(fixed[i]!, words, fixed[i]);
    const hit = alt ? look([...fixed.slice(0, i), alt, ...fixed.slice(i + 1)].join(" ")) : undefined;
    if (hit) return hit;
  }
  return undefined;
}

/** Lots read for one complex at most: a complex's own lots are a handful of blocks. */
const COMPLEX_LOTS_READ = 24;
/** Homes a lot needs to stand in for a housing name filed on a lot with none: a complex, never a walk-up next door. */
export const COMPLEX_LOT_HOMES = 100;

/**
 * The lot a housing name opens: of the complex's lots, the one with the most homes. A housing name
 * filed on a lot with no homes (a complex's office, garage or power plant, as the city files Lefrak
 * City and Starrett City) opens the block's largest lot instead, when that one is a complex's
 * (COMPLEX_LOT_HOMES or more). Undefined when the lots can't be read or none qualifies.
 */
export function mostHomes(lots: readonly string[], blocks: ReadonlyMap<string, BlockFile | null>, own: string) {
  const homes = (b: string) => blocks.get(blockOf(b))?.lots[b]?.u ?? 0;
  let best = lots.reduce((a, b) => (homes(b) > homes(a) ? b : a), own);
  if (homes(best) > 0) return best;
  for (const [b, l] of Object.entries(blocks.get(blockOf(own))?.lots ?? {})) if ((l.u ?? 0) > homes(best)) best = b;
  return homes(best) >= COMPLEX_LOT_HOMES ? best : undefined;
}

async function homesLot(hit: NamedBuilding, boot: Boot): Promise<string | undefined> {
  if (!boot.root.datasets.buildings) return undefined;
  const m = await loadManifest(boot.root, boot.datasets, "buildings").catch(() => undefined);
  const prefix = m?.files?.lots;
  if (!prefix) return undefined;
  const lots = [...new Set([hit.bbl, ...(hit.lots ?? [])])].slice(0, COMPLEX_LOTS_READ);
  const keys = [...new Set(lots.map(blockOf))];
  const files = await Promise.all(keys.map((k) => pubJson<BlockFile>(`${prefix}${k}.json`).catch(() => null)));
  return mostHomes(lots, new Map(keys.map((k, i) => [k, files[i] ?? null])), hit.bbl);
}

/** The building the search box's text names, from the published names index; never a neighborhood's or borough's own name. */
export async function buildingTyped(text: string, boot: Boot, places: Places) {
  const index = await loadNames(boot).catch(() => undefined);
  const own = [...Object.values(places.nta).map((n) => n[0]), ...Object.values(places.borough).map((b) => b[0])];
  const hit = index ? buildingNamed(text, index, own) : undefined;
  if (!hit?.housing) return hit;
  const bbl = await homesLot(hit, boot).catch(() => undefined);
  return { bbl: bbl ?? hit.bbl, name: hit.name };
}
