// Names of the places in a selection, as one label. A name the city splits in parts ("Bushwick
// (West)", "Bushwick (East)") reads as the place it is, "Bushwick", not a comparison (QA-93).
const base = (n: string) => n.replace(/\s*\(.*\)$/, "");

/** "Bushwick" for its parts; "Astoria vs Sunnyside" for different places. */
export function placeList(names: readonly string[]): string {
  if (names.length > 1 && names.every((n) => base(n) === base(names[0]!))) return base(names[0]!);
  return names.join(" vs ");
}
