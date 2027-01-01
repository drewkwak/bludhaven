// Community board names and keys for the priority streets pages (/priority-streets/{key}), with no
// data, so the pages and the search can read them without carrying the streets.

/** Each borough's key word, name and number of community boards. */
export const BOROUGHS = [
  ["manhattan", "Manhattan", 12],
  ["bronx", "Bronx", 12],
  ["brooklyn", "Brooklyn", 18],
  ["queens", "Queens", 14],
  ["staten-island", "Staten Island", 3],
] as const;

/** A board key's borough name and its number (null for the parks and airports outside every board). */
export function partsOf(key: string): { boro: string; n: number | null } | undefined {
  const m = /^([a-z-]+)-(\d{1,2}|parks)$/.exec(key);
  const b = m && BOROUGHS.find(([slug]) => slug === m[1]);
  if (!m || !b) return undefined;
  if (m[2] === "parks") return { boro: b[1], n: null };
  const n = Number(m[2]);
  return n >= 1 && n <= b[2] && String(n) === m[2] ? { boro: b[1], n } : undefined;
}
