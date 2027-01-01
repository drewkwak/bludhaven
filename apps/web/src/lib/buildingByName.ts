// A building typed by its name alone ("Empire State Building", "Stuy Town", "Barclays") opens its
// home report, before a business that shares the name (QA-233: a Bronx contractor called "Empire
// State Building And Home Repairs") or a map of the neighborhood around it.
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "./boot";
import { loadManifest, type Places } from "./data";
import { findName, loadNames, looseName, lotOfName, nameTails, normName, type NameIndex, type PlaceName } from "./namedPlaces";
import { editsBetween } from "./edits";
import { baseName, nameParts } from "./placeNames";
import { pubJson } from "./pub";

export { editsBetween };

/** Short forms people type, as the names spell them out. */
const SHORT: [RegExp, string][] = [
  [/\bBLDG\b/g, "BUILDING"],
  [/\bCTR\b/g, "CENTER"],
  [/\bSTA\b/g, "STATION"],
  [/\bHSES\b/g, "HOUSES"],
  // "St" before a name is Saint ("St. Patrick's Cathedral" is filed as Saint Patrick's Cathedral).
  [/\bST\b(?= [A-Z])/g, "SAINT"],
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
  const lots = (p.lots ?? []).map(String);
  if (p.k === "residential") return { bbl, name: p.n, housing: true, lots };
  return lots.length ? { bbl, name: p.n, lots } : { bbl, name: p.n };
};

/**
 * Of places sharing a name, the housing one with a lot: "Kips Bay Towers" is filed both as the
 * towers' commercial lot and as the homes, and someone typing it means the homes.
 */
const housingFirst = (q: string, index: NameIndex) =>
  index.get(normName(q))?.find((p) => p.k === "residential" && lotOfName(p)) ?? findName(q, index);

/** Words after a name that only say which street it's on: "Wall Street", "on 125th St", "at Broadway". */
const STREET_AFTER = /^(?:(?:ON|AT|IN) )?(?:[A-Z0-9]+ ){0,2}(?:STREET|ST|AVENUE|AVE|AV|PLACE|PL|BOULEVARD|BLVD|ROAD|RD)$|^(?:(?:ON|AT) )?BROADWAY$/;

/** Near words tried for one typed word at most. */
const NEAR_TRIED = 8;

/** A single word needs this many letters to stand for the one name that has it. */
const RARE_MIN = 6;

/**
 * The building whose name starts with all the typed words, when only one place's does:
 * "Metropolitan Museum" is the Metropolitan Museum of Art, "One Vanderbilt" One Vanderbilt Avenue.
 * Two words or more, and never a business's branch ("Starbucks Coffee"). Every place counts, so "Brooklyn Bridge" (a park and its visitor center) and
 * "Washington Square" (a park and a hotel) open nothing.
 */
function leadingName(q: string, index: NameIndex): NamedBuilding | undefined {
  if (!q.includes(" ")) return undefined;
  let found: PlaceName | undefined;
  for (const [k, ps] of index) {
    if (!k.startsWith(`${q} `)) continue;
    for (const p of ps) {
      // Two entries for one lot are one place ("Trinity Church and Graveyard", "Trinity Church Complex").
      if (found && found !== p && !(lotOfName(p) && lotOfName(p) === lotOfName(found))) return undefined;
      found ??= p;
    }
  }
  return found?.k === "business" ? undefined : asBuilding(found);
}

/**
 * The building a name is, read each way in turn: the name itself, the name with its kind of building
 * after it, its bare words, then the start of a longer name (`leading`). A park with the same name ("Brooklyn
 * Museum" is also the museum's grounds) doesn't stop the search for the building.
 */
const lookUp = (q: string, index: NameIndex, leading = true): NamedBuilding | undefined =>
  asBuilding(housingFirst(q, index)) ??
  index.get(normName(q))?.map(asBuilding).find(Boolean) ??
  // A name that starts with the words before a looser reading of them (QA-286: "Trinity Church" is
  // Trinity Church, never the first church whose name starts with Trinity).
  (leading ? leadingName(q, index) : undefined) ??
  asBuilding(looseName(q, index)) ??
  asBuilding(bareName(q, index));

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
  fuzzy = true,
): NamedBuilding | undefined {
  const t = text.trim().replace(/[?.!]+$/, "");
  if (!t || t.split(/\s+/).length > 6) return undefined;
  // A neighborhood the city splits in parts ("Bushwick (West)", "Astoria (Central)") is also its plain
  // name, so "Bushwick" opens the neighborhood, not Bushwick Houses.
  const key = normName(t);
  // So is each neighborhood an NTA name joins with a hyphen ("Mott Haven-Port Morris", "Chelsea-Hudson
  // Yards"), unless a housing complex is called exactly that ("Stuyvesant Town" is the homes). A name read
  // from energy filings (source ll84) is a guess and never outranks the neighborhood: "Mott Haven" filed
  // for Mott Haven Houses is still Mott Haven-Port Morris.
  const home = index.get(key)?.some((p) => p.k === "residential" && p.s !== "ll84" && lotOfName(p));
  neighborhoods = [...new Set(neighborhoods.flatMap((n) => [n, baseName(n), ...(home ? [] : nameParts(n))]))];
  // A neighborhood's own name, or that name with a slip ("Co-op Cty"), is the neighborhood.
  const flat = key.replace(/ /g, "");
  const slipped = (n: string) => {
    const k = normName(n).replace(/ /g, "");
    return k === flat || (flat.length >= 6 && editsBetween(flat, k, slips(k)) <= slips(k));
  };
  if (!key || neighborhoods.some(slipped)) return undefined;
  const spelled = SHORT.reduce((s, [re, w]) => s.replace(re, w), key);
  // Words that aren't a name as typed may still be one read loosely (the start of a longer name, its
  // bare words, a slip), but only when one of them is a word few names share.
  if (!index.has(key) && !index.has(spelled) && !distinctive(key, index)) return undefined;
  // The start of a neighborhood's name ("Upper West", "Bedford") is that neighborhood on its way, never a building's.
  const leading = fuzzy && !neighborhoods.some((n) => normName(n).startsWith(key));
  for (const q of new Set([key, spelled])) {
    const hit = lookUp(q, index, leading);
    if (hit) return hit;
  }
  // A name and the street it's on ("Trinity Church Wall Street", "Apollo Theater on 125th St"): the
  // name, when the words after it are a street.
  const ws = key.split(" ");
  for (let n = ws.length - 1; n >= 2; n--) {
    if (!STREET_AFTER.test(ws.slice(n).join(" "))) continue;
    const hit = lookUp(ws.slice(0, n).join(" "), index, leading);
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
  // One word only one name has ("Guggenheim" is the Solomon R Guggenheim Museum, "Chrysler" the
  // Chrysler Building): that building, never a business's branch ("Starbucks").
  if (key.length >= RARE_MIN && !key.includes(" ") && vocab(index).get(key) === 1) {
    const k = [...index.keys()].find((n) => n.split(" ").includes(key));
    const hit = k ? asBuilding(index.get(k)!.find((p) => p.k !== "business" && asBuilding(p))) : undefined;
    if (hit) return hit;
  }
  // A slip in a word ("Empire State Bulding", "Barclay Center", "Queensbrige Houses"): the one building
  // whose name is the same words, each within a letter or two, with one word right (round 2, Nov 30).
  for (const q of fuzzy ? new Set([key, spelled]) : []) {
    const hit = nearName(q, index, leading);
    if (hit) return hit;
  }
  return undefined;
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

/** Names a word may share and still pick out a building: "Vanderbilt" names a few, "New" or "Senior" hundreds. */
const COMMON_IN_NAMES = 100;
/** A word used in so many names that it picks out none: "New", "Senior", "Center", and their plurals ("centers"). */
function common(w: string, words: Map<string, number>): boolean {
  const n = (x: string) => words.get(x) ?? 0;
  return n(w) > COMMON_IN_NAMES || (w.endsWith("S") && n(w.slice(0, -1)) > COMMON_IN_NAMES);
}
/**
 * Whether typed words can stand for one building when they aren't its whole name: at least one of them
 * must be a word few names share. "Senior centers" or "new apartments" are kinds of place in hundreds of
 * names, never the one building whose name happens to start or end with them.
 */
export function distinctive(key: string, index: NameIndex): boolean {
  const words = vocab(index);
  // The last word that ends many names ("Apartments", "Houses") says what a place is, never which one.
  const tails = nameTails(index);
  return key.split(" ").some((w) => w.length >= 3 && !/^\d/.test(w) && !tails.has(w) && !tails.has(w.replace(/S$/, "")) && !common(w, words));
}

/**
 * The name word a typed word misspells: the fewest slips, then the commonest; itself when it is a
 * name word. With `not`, the nearest word other than that one.
 */
function nameWord(w: string, words: Map<string, number>, not?: string): string | undefined {
  if (!not && (words.has(w) || /\d/.test(w))) return words.has(w) ? w : undefined;
  return nameWords(w, words, not)[0];
}

/** Every name word as near as the nearest, commonest first: "Stat" is Start, State, Star (QA-292). */
function nameWords(w: string, words: Map<string, number>, not?: string): string[] {
  let best = Infinity;
  let near: [string, number][] = [];
  for (const [v, n] of words) {
    const max = slips(v);
    if (!max || v[0] !== w[0] || v === not) continue;
    const d = editsBetween(w, v, max);
    if (d > max || d > best) continue;
    if (d < best) [best, near] = [d, []];
    near.push([v, n]);
  }
  return near.sort((a, b) => b[1] - a[1]).map(([v]) => v);
}

/**
 * The building a misspelled name means: each word put right against the names' own words, then the
 * name looked up as typed would be ("Queensbrige Houses" is Queensbridge Houses). Two words or more,
 * with at least one spelled right, so a single typo'd word never opens a stranger's building.
 */
function nearName(key: string, index: NameIndex, leading = true): NamedBuilding | undefined {
  const ws = key.split(" ");
  if (ws.length < 2) return undefined;
  const words = vocab(index);
  if (!ws.some((w) => words.has(w) && w.length >= 3)) return undefined;
  const fixed = ws.map((w) => nameWord(w, words));
  if (fixed.some((w) => !w)) return undefined;
  const look = (q: string) => (q === key ? undefined : lookUp(q, index, leading));
  const first = look(fixed.join(" "));
  if (first) return first;
  // A slip that is itself a word ("Barclay" for Barclays): one word at a time, its nearest other word.
  // Every word as near, not only the commonest: "Empire Stat Building" is State, though Start is commoner.
  for (let i = 0; i < fixed.length; i++)
    for (const alt of nameWords(fixed[i]!, words, fixed[i]).slice(0, NEAR_TRIED)) {
      const hit = look([...fixed.slice(0, i), alt, ...fixed.slice(i + 1)].join(" "));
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
export function mostHomes(lots: readonly string[], blocks: ReadonlyMap<string, BlockFile | null>, own: string, housing = true) {
  const homes = (b: string) => blocks.get(blockOf(b))?.lots[b]?.u ?? 0;
  let best = lots.reduce((a, b) => (homes(b) > homes(a) ? b : a), own);
  // A complex the city files as something else ("Kips Bay Towers", a business on its commercial lot):
  // its homes, when its own lot has none and one of its lots is a complex's.
  if (!housing) return homes(own) === 0 && homes(best) >= COMPLEX_LOT_HOMES ? best : undefined;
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
  return mostHomes(lots, new Map(keys.map((k, i) => [k, files[i] ?? null])), hit.bbl, !!hit.housing);
}

/** Words a building's name never starts or ends with in a question: "what did", "look like in". */
const EDGE =
  /^(A|AN|AND|ARE|AT|BE|BY|CAN|DID|DO|DOES|FOR|FROM|HAS|HAVE|HOW|IN|IS|IT|ITS|LIKE|LOOK|NEAR|OF|ON|OR|SHOW|THAT|THIS|TO|WAS|WERE|WHAT|WHEN|WHERE|WHICH|WHO|WHY|WITH|ME|MY|OUR|ANY|ALL|ABOUT|AROUND|OUTSIDE|NEXT|CLOSE)$/;
/** Before a name, the words that make a question about the area around it, not the building ("rent near Barclays Center"). */
const AROUND = /\b(?:near|around|by|outside|close to|next to|nearby|walking distance (?:of|from|to)|blocks? from|from)\s+(?:the\s+)?$/i;

/**
 * A building named inside a question ("what did the Empire State Building look like in 1924", "Barclays
 * Center violations"): the longest run of the typed words that names one, the way a bare name is read
 * but with no slip allowed (a question's other words are never read as a misspelt name), and `rest`, the
 * question's other words. Never a name after "near" or "around": that asks about the area around it.
 */
export function buildingIn(
  text: string,
  index: NameIndex,
  neighborhoods: readonly string[],
): (NamedBuilding & { rest: string }) | undefined {
  const words = text.replace(/[?!.,;:]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return undefined;
  const around = new Set<number>();
  // Words of a neighborhood's or borough's name are that place's ("rent in Washington Heights" is never
  // Washington Apartments), longest name first.
  const kept = new Set<number>();
  const placeKeys = new Set(neighborhoods.flatMap((n) => [n, baseName(n), ...nameParts(n)]).map((n) => normName(n)));
  for (let len = Math.min(4, words.length); len >= 1; len--)
    for (let i = 0; i + len <= words.length; i++) {
      if (words.slice(i, i + len).some((_, k) => around.has(i + k) || kept.has(i + k))) continue;
      // Unless the place's name runs on into a building's ("Queensbridge Houses", "Bushwick Houses").
      const next = words[i + len];
      if (next !== undefined && BUILDING_WORD.test(` ${normName(next)}`)) continue;
      // Unless a housing complex is called exactly that ("Stuyvesant Town" is the homes), as buildingNamed reads it.
      const key = normName(words.slice(i, i + len).join(" "));
      if (index.get(key)?.some((p) => p.k === "residential" && p.s !== "ll84" && lotOfName(p) !== undefined) === true) {
        // and none of its words is a shorter place's ("Stuyvesant" of Bedford-Stuyvesant).
        for (let k = 0; k < len; k++) kept.add(i + k);
        continue;
      }
      if (placeKeys.has(key)) for (let k = 0; k < len; k++) around.add(i + k);
    }
  // A capitalized word beside the span that isn't the question's first word: the span is part of a
  // longer proper name no building has ("is Eric Adams corrupt" is never Adams Houses).
  const proper = (j: number) => {
    const w = j > 0 ? words[j] : undefined;
    return w !== undefined && /^[A-Z][a-z]/.test(w) && !EDGE.test(normName(w)) && !around.has(j);
  };
  for (let len = Math.min(6, words.length - 1); len >= 1; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      const span = words.slice(i, i + len);
      const first = normName(span[0]!),
        last = normName(span.at(-1)!);
      // "The" may lead a name ("the Empire State Building"); no other question word may start or end one.
      if (!first || EDGE.test(first) || EDGE.test(last) || /^\d+$/.test(last)) continue;
      // One word is a name only as typed with a capital ("Barclays", "Chrysler"), never "rats".
      if (len === 1 && (!/^[A-Z]/.test(span[0]!) || span[0]!.length < 5)) continue;
      if (span.some((_, k) => around.has(i + k))) continue;
      if (proper(i - 1) || proper(i + len)) continue;
      const before = words.slice(0, i).join(" ");
      const hit = buildingNamed(span.join(" "), index, neighborhoods, false);
      // A name after "near" or "around" is the area's, and so is every word of it.
      if (hit && AROUND.test(`${before} `)) {
        for (let k = 0; k < len; k++) around.add(i + k);
        continue;
      }
      if (hit) return { ...hit, rest: [...words.slice(0, i), ...words.slice(i + len)].join(" ") };
    }
  }
  return undefined;
}

/** The building a question names inside it (`buildingIn`), with the lot its page opens. */
export async function buildingInText(text: string, boot: Boot, places: Places) {
  const index = await loadNames(boot).catch(() => undefined);
  const hit = index ? buildingIn(text, index, ownNames(places)) : undefined;
  if (!hit) return undefined;
  if (!hit.housing && !hit.lots?.length) return hit;
  const bbl = await homesLot(hit, boot).catch(() => undefined);
  return { ...hit, bbl: bbl ?? hit.bbl };
}

/** Whether the text names a building, read from the names index alone (no lots fetched): for the list as it is typed. */
/** The name of the building the whole text names ("Barclays Center"), for a row of its own above businesses with those words. */
export async function buildingNameTyped(text: string, boot: Pick<Boot, "root" | "datasets">, places: Places): Promise<string | undefined> {
  const index = await loadNames(boot).catch(() => undefined);
  return index ? buildingNamed(text, index, ownNames(places))?.name : undefined;
}

const ownNames = (places: Places) => [
  ...Object.values(places.nta).map((n) => n[0]),
  ...Object.values(places.borough).map((b) => b[0]),
];

/** The building the search box's text names, from the published names index; never a neighborhood's or borough's own name. */
export async function buildingTyped(text: string, boot: Boot, places: Places) {
  const index = await loadNames(boot).catch(() => undefined);
  const hit = index ? buildingNamed(text, index, ownNames(places)) : undefined;
  if (!hit?.housing && !hit?.lots?.length) return hit;
  const bbl = await homesLot(hit, boot).catch(() => undefined);
  return { bbl: bbl ?? hit.bbl, name: hit.name };
}
