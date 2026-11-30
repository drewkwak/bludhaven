// A building typed by its name alone ("Empire State Building", "Stuy Town", "Barclays") opens its
// home report, before a business that shares the name (QA-233: a Bronx contractor called "Empire
// State Building And Home Repairs") or a map of the neighborhood around it.
import type { Boot } from "./boot";
import type { Places } from "./data";
import { COMPLEXES } from "./complexes";
import { findName, loadNames, looseName, lotOfName, normName, type NameIndex, type PlaceName } from "./namedPlaces";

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

const asBuilding = (p: PlaceName | undefined) => {
  const bbl = p && !OPEN_GROUND.has(p.k) ? lotOfName(p) : undefined;
  return p && bbl ? { bbl, name: p.n } : undefined;
};

/**
 * The building a whole typed text names, with the lot its page opens. Undefined for anything more
 * than a name (a question about it stays a question), for a neighborhood's or borough's own name
 * ("Co-op City", "Parkchester" open as neighborhoods), and for a place with no lot.
 */
export function buildingNamed(
  text: string,
  index: NameIndex,
  neighborhoods: readonly string[],
): { bbl: string; name: string } | undefined {
  const t = text.trim().replace(/[?.!]+$/, "");
  if (!t || t.split(/\s+/).length > 6) return undefined;
  const key = normName(t);
  if (!key || neighborhoods.some((n) => normName(n) === key)) return undefined;
  const spelled = SHORT.reduce((s, [re, w]) => s.replace(re, w), key);
  // A complex the name files don't carry by the name people use (lib/complexes), typo'd or not.
  const words = key.split(" ");
  for (const c of COMPLEXES)
    for (const n of c.names) {
      const ns = normName(n).split(" ");
      if (ns.length === words.length && ns.every((w, i) => w === words[i] || editsBetween(words[i]!, w, slips(w)) <= slips(w)) && ns.some((w, i) => w === words[i]))
        return { bbl: c.bbl, name: n };
    }
  for (const q of new Set([key, spelled])) {
    const hit = asBuilding(findName(q, index) ?? looseName(q, index));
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
function nearName(key: string, index: NameIndex): { bbl: string; name: string } | undefined {
  const ws = key.split(" ");
  if (ws.length < 2) return undefined;
  const words = vocab(index);
  if (!ws.some((w) => words.has(w) && w.length >= 3)) return undefined;
  const fixed = ws.map((w) => nameWord(w, words));
  if (fixed.some((w) => !w)) return undefined;
  const look = (q: string) => (q === key ? undefined : asBuilding(findName(q, index) ?? looseName(q, index)));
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

/** The building the search box's text names, from the published names index; never a neighborhood's or borough's own name. */
export async function buildingTyped(text: string, boot: Boot, places: Places) {
  const index = await loadNames(boot).catch(() => undefined);
  const own = [...Object.values(places.nta).map((n) => n[0]), ...Object.values(places.borough).map((b) => b[0])];
  return index ? buildingNamed(text, index, own) : undefined;
}
