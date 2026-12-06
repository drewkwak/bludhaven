const SMALL = new Set(["of", "and", "the", "at", "on", "in"]);
/** "GOMPERS" -> "Gompers", "1010 EAST 178TH STREET" -> "1010 East 178th Street". */
export function title(s: string) {
  return s
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("")
    .replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (_, n, x) => n + x.toLowerCase());
}

/** "rent near you" -> "Rent near you". */
export const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
