// Names of the places in a selection, as one label. A name the city splits in parts ("Bushwick
// (West)", "Bushwick (East)") reads as the place it is, "Bushwick", not a comparison (QA-93, QA-103).
export const baseName = (n: string) => n.replace(/\s*\(.*\)$/, "");

/**
 * The neighborhoods an NTA name joins with hyphens, each without its side: "Mott Haven-Port Morris"
 * is Mott Haven and Port Morris, "Chelsea-Hudson Yards" Chelsea and Hudson Yards. The search reads
 * each part as the neighborhood (lib/parse), so a building or station never takes a part's name.
 */
export const nameParts = (n: string): string[] =>
  n.split(/-(?=[A-Z])/).map((x) => baseName(x).trim()).filter((x) => x.length > 2 && x !== n);

/** "Bushwick" for its parts; "Astoria vs Sunnyside" for different places, each part named once. */
export function placeList(names: readonly string[]): string {
  return [...new Set(names.map(baseName))].join(" vs ");
}

export interface PlaceGroup {
  name: string;
  ids: string[];
}

/**
 * Neighborhoods as the places a person named: parts of one name ("Bushwick (West)", "(East)") join
 * into one place. When that would leave a single place (someone comparing the parts themselves),
 * each stays its own.
 */
export function groupPlaces(ids: readonly string[], nameOf: (id: string) => string): PlaceGroup[] {
  const by = new Map<string, string[]>();
  for (const id of ids) {
    const b = baseName(nameOf(id));
    by.set(b, [...(by.get(b) ?? []), id]);
  }
  if (by.size < 2) return ids.map((id) => ({ name: nameOf(id), ids: [id] }));
  return [...by].map(([name, ids]) => ({ name, ids }));
}
