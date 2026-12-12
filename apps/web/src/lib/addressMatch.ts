// Whether a geocoder's answer is the address that was typed. NYC's GeoSearch answers every query,
// falling back to the nearest street it knows ("123 Main St" comes back as 719 Main Street, Roosevelt
// Island), so a candidate counts only when its house number and street are the ones asked for.
import { stripOrdinal } from "./text";

const WORDS: Record<string, string> = {
  st: "street",
  str: "street",
  ave: "avenue",
  av: "avenue",
  blvd: "boulevard",
  rd: "road",
  pl: "place",
  pkwy: "parkway",
  dr: "drive",
  ln: "lane",
  ct: "court",
  ter: "terrace",
  hwy: "highway",
  sq: "square",
  e: "east",
  w: "west",
  n: "north",
  s: "south",
};
const BOROUGHS: [RegExp, string][] = [
  [/\bmanhattan\b/i, "Manhattan"],
  [/\b(brooklyn|bklyn)\b/i, "Brooklyn"],
  [/\bqueens\b/i, "Queens"],
  [/\b(bronx)\b/i, "Bronx"],
  [/\bstaten island\b/i, "Staten Island"],
];

const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => WORDS[t] ?? stripOrdinal(t));
const num = (s: string) => s.replace(/[\s-]/g, "").toLowerCase();

/** The borough a typed address names, if it names one. */
export const boroughNamed = (text: string) =>
  BOROUGHS.find(([re]) => re.test(text.replace(/^\s*[\d-]+\s+\S+/, "")))?.[1];

/** Kinds of street (the words after the name), as the geocoder spells them. */
const KINDS = new Set(["street", "avenue", "boulevard", "road", "place", "parkway", "drive", "lane", "court", "terrace", "highway", "square"]);
/** True when a candidate's house number and street are the typed ones (abbreviations and ordinals aside). */
export function sameAddress(typed: string, house: string | undefined, street: string | undefined): boolean {
  const m = /^\s*(\d+[a-z]?(?:-\d+)?)\s+(.+)$/i.exec(typed.split(",")[0]!);
  if (!m || !house || !street) return false;
  if (num(m[1]!) !== num(house)) return false;
  const want = tokens(m[2]!),
    got = tokens(street);
  // "1 Centre" names CENTRE STREET: a street typed without its kind still matches (QA-200).
  const core = got.length > 1 && want.length === got.length - 1 && KINDS.has(got.at(-1)!) ? got.slice(0, -1) : got;
  return core.length > 0 && core.every((t, i) => want[i] === t);
}

/** One candidate per borough, in the geocoder's order. */
export function perBorough<T extends { borough?: string }>(cands: T[]): T[] {
  const seen = new Set<string>();
  return cands.filter((c) => {
    const b = c.borough ?? "";
    if (seen.has(b)) return false;
    seen.add(b);
    return true;
  });
}

/** "Manhattan and Brooklyn", "Queens, Brooklyn and the Bronx". */
export const boroughList = (names: string[]) => {
  const n = names.map((b) => (b === "Bronx" ? "the Bronx" : b));
  return n.length < 2 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`;
};
