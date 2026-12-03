// An address as a reader writes it (QA-104): "338 5 AVENUE" reads "338 5th Avenue", "350 5th ave"
// reads "350 5th Avenue", "e 14 st" reads "East 14th Street". Pure, so any panel and its tests can use it.

const SUFFIX: Record<string, string> = {
  ave: "Avenue",
  av: "Avenue",
  st: "Street",
  str: "Street",
  blvd: "Boulevard",
  pl: "Place",
  rd: "Road",
  dr: "Drive",
  pkwy: "Parkway",
  ln: "Lane",
  ct: "Court",
  ter: "Terrace",
  hwy: "Highway",
  sq: "Square",
  expy: "Expressway",
  tpke: "Turnpike",
};
const SUFFIX_WORDS =
  "avenue|street|boulevard|place|road|drive|parkway|lane|court|terrace|highway|square|expressway|turnpike";
const DIR: Record<string, string> = { e: "East", w: "West", n: "North", s: "South" };

const ordinal = (n: number) => {
  const t = n % 100;
  return `${n}${t >= 11 && t <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};

export function addressWords(raw: string): string {
  const words = raw.trim().replace(/\s+/g, " ").split(" ");
  const out = words.map((w, i) => {
    const lw = w.toLowerCase().replace(/\.$/, "");
    // The house number (and a Queens "12-34") stays as typed.
    if (i === 0 && /^\d/.test(w)) return w;
    if (i === words.length - 1 && SUFFIX[lw]) return SUFFIX[lw]!;
    // "St" before a name is Saint: "306 St James Pl" reads "306 Saint James Place".
    if (
      lw === "st" &&
      i > 0 &&
      !(i > 1 && /^\d+(st|nd|rd|th)?$/i.test(words[i - 1]!)) &&
      /^\p{L}/u.test(words[i + 1] ?? "")
    )
      return "Saint";
    // "E 14 St": a compass letter before a numbered street.
    if (DIR[lw] && /^\d+(st|nd|rd|th)?$/i.test(words[i + 1] ?? "")) return DIR[lw]!;
    // A numbered street: "5" or "5TH" before its suffix reads "5th".
    if (/^\d+(st|nd|rd|th)?$/i.test(w) && i > 0) {
      const next = (words[i + 1] ?? "").toLowerCase().replace(/\.$/, "");
      if (SUFFIX[next] || new RegExp(`^(${SUFFIX_WORDS})$`).test(next)) return ordinal(Number.parseInt(w, 10));
    }
    return /\p{L}/u.test(w) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w;
  });
  return out.join(" ");
}

/**
 * An address choice as a reader writes it: the street in words, then the borough, no ZIP code.
 * "350 5 Ave, Manhattan 10118" and "350 5 AVENUE, Brooklyn" read "350 5th Avenue, Manhattan" and
 * "350 5th Avenue, Brooklyn", whichever index each came from.
 */
export function addressChoice(label: string, borough?: string | null): string {
  const street = addressWords(label.split(",")[0]!);
  const boro = borough ?? label.match(/\b(Manhattan|Brooklyn|Queens|Bronx|Staten Island)\b/)?.[1];
  return boro ? `${street}, ${boro}` : street;
}
