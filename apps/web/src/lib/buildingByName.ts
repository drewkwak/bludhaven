// A building typed by its name alone ("Empire State Building", "Stuy Town", "Barclays") opens its
// home report, before a business that shares the name (QA-233: a Bronx contractor called "Empire
// State Building And Home Repairs") or a map of the neighborhood around it.
import type { Boot } from "./boot";
import type { Places } from "./data";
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
  return undefined;
}

/** The building the search box's text names, from the published names index; never a neighborhood's or borough's own name. */
export async function buildingTyped(text: string, boot: Boot, places: Places) {
  const index = await loadNames(boot).catch(() => undefined);
  const own = [...Object.values(places.nta).map((n) => n[0]), ...Object.values(places.borough).map((b) => b[0])];
  return index ? buildingNamed(text, index, own) : undefined;
}
