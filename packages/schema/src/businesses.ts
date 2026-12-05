// Businesses by name (the `businesses` set, ADR 0024): every business the city's public records name,
// so ⌘K finds "greenberg's bagel" and its page shows the health grade, inspections, violations,
// licenses and complaints the city holds about it. Shared by the pipeline (writer) and the app (reader).
//
// Two kinds of business, each keyed by the agency's own id:
//   r  a food service establishment DOHMH inspects, by CAMIS (8 digits): "50012345".
//   d  a business DCWP licenses, inspects or takes complaints about, by Business Unique ID: "BA-1234567-2022".
//
// Published files (manifest `files`):
//   index   BusinessIndex.
//   names   a folder: `${names}${nameKey}.json` -> NameEntry[]. A business sits in the file of each of its
//           name words' first two letters, so a search reads one small file.
//   detail  a folder: `${detail}${businessShard(id)}.json` -> Record<id, Business>.
//   kinds   a folder (ADR 0030): `${kinds}${kindSlug(category)}.json` -> KindRow[], every DCWP
//           business with a place on the map that holds a license of that category, for the dots
//           an answer draws ("smoke shops in Bed-Stuy"). BusinessIndex.kinds lists the categories.
//   lots    a folder: `${lots}${bbl.slice(0, 6)}.json` (one file per tax block) -> LotFile, the
//           businesses on each lot of the block, for a building page's "Businesses here". Sets built
//           before it was added have no `lots`.
//
// People are never named: DCWP licenses people too (sightseeing guides, home improvement
// salespeople), and a sole proprietor's legal name is a person's name. A DCWP business is kept only
// when it trades under a DBA name or its legal name carries a company word (LLC, INC, CORP…), and
// individual licenses are never read.

/** Files in the detail folder. */
export const BUSINESS_SHARDS = 512;

/** A business id: a DOHMH CAMIS or a DCWP Business Unique ID. */
export const BUSINESS_ID_RE = /^(\d{5,10}|BA-\d{1,9}-\d{4})$/;
export const businessKind = (id: string): "r" | "d" | null =>
  /^\d{5,10}$/.test(id) ? "r" : /^BA-\d{1,9}-\d{4}$/.test(id) ? "d" : null;

/** FNV-1a: the detail file that holds a business, the same in the pipeline and the app. */
export function businessShard(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return String(h % BUSINESS_SHARDS).padStart(3, "0");
}

/**
 * A name as search words: lower case, accents dropped, apostrophes removed inside words (so
 * "Greenberg's" and "GREENBERGS" are the same word), "&" read as "and", other marks as spaces.
 */
export function nameWords(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** Words too common to pick a names file by (they still count when matching). */
export const NAME_STOP = new Set([
  "the",
  "and",
  "of",
  "a",
  "an",
  "at",
  "on",
  "in",
  "for",
  "to",
  "by",
  "de",
  "la",
  "el",
  "le",
  "nyc",
  "ny",
  "new",
  "york",
  "inc",
  "llc",
  "corp",
  "co",
  "ltd",
  "lp",
  "llp",
  "corporation",
  "company",
]);

/** The names files a name is listed in: the first two letters of each word, stop words left out. */
export function nameKeys(name: string): string[] {
  return [
    ...new Set(
      nameWords(name)
        .filter((w) => w.length >= 2 && !NAME_STOP.has(w))
        .map((w) => w.slice(0, 2)),
    ),
  ];
}

/**
 * [id, name as shown, "address, borough", tag, lon, lat]. The tag is the latest letter grade for a
 * restaurant ("A", "B", "C", "P" for grade pending, "X" for closed by DOHMH, "" for none) or the DCWP
 * category. lon and lat (5 decimals) are there when the business has a place on the map, so a
 * neighborhood typed after a name ("elder hudson yards") can pick it; files built before they were
 * added have four items.
 */
export type NameEntry = [id: string, name: string, sub: string, tag: string, lon?: number, lat?: number];

/** [date YYYY-MM-DD, inspection type, score, grade, index into BusinessIndex.actions, violation codes]. */
export type FoodInspection = [
  date: string,
  type: string,
  score: number | null,
  grade: string | null,
  action: number,
  codes: string[],
];
/** [license number, category, status, created YYYY-MM-DD, expires YYYY-MM-DD]. */
export type DcwpLicense = [
  number: string,
  category: string,
  status: string,
  created: string | null,
  expires: string | null,
];
/** [date, inspection type, result]. */
export type DcwpInspection = [date: string, type: string, result: string];
/** [intake date, category, complaint, result, refund in dollars]. */
export type DcwpComplaint = [date: string, category: string, complaint: string, result: string, refund: number | null];

export interface Business {
  id: string;
  name: string;
  /** DCWP's legal name when it differs from the name shown and is a company's. */
  legal?: string;
  /** DOHMH cuisine, or DCWP's business categories. */
  what: string | null;
  address: string | null;
  /** Borough name. */
  boro: string | null;
  zip: string | null;
  bbl: string | null;
  /** The building's BIN, kept only when the record names no lot, so a building page can still list it. */
  bin?: string;
  lon: number | null;
  lat: number | null;
  /** DOHMH: every inspection in the source's window (about three years), newest first. */
  inspections?: FoodInspection[];
  /** DCWP. */
  licenses?: DcwpLicense[];
  dcwp_inspections?: DcwpInspection[];
  complaints?: DcwpComplaint[];
  /** Other businesses that are this one in another agency's records: the same lot and the same name. */
  same?: string[];
}

/**
 * A category's file name: the same key the dcwp cube gives the category ("Tobacco Retail Dealer" ->
 * "tobacco-retail-dealer"), so an answer about a cube category finds its dots.
 */
export const kindSlug = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "unknown";

/** [category key, label as DCWP writes it, businesses with a place on the map, of them with an active license]. */
export type KindEntry = [key: string, label: string, n: number, active: number];
/** [business id, name, "address, borough" or "", lon, lat, 1 if its license of the category is active]. */
export type KindRow = [id: string, name: string, address: string, lon: number, lat: number, active: 0 | 1];

/**
 * A restaurant's inspections as a building page reads them: FoodInspection with only the codes
 * DOHMH marks critical (the ones a serious finding can name) and the type cut to "Initial" or "".
 */
export type LotInspection = FoodInspection;

/**
 * One business on a lot: [id, name, cuisine or DCWP category, tag as NameEntry has it, a restaurant's
 * inspections (LotInspection, newest first; [] when not yet inspected), or null for a DCWP business].
 */
export type LotBusiness = [id: string, name: string, what: string, tag: string, inspections: LotInspection[] | null];

/** A lots file: tax lot (BBL) -> its businesses, restaurants first, then by name. */
export interface LotFile {
  v: 1;
  lots: Record<string, LotBusiness[]>;
}

export interface BusinessIndex {
  v: 1;
  /** Each source's last update (YYYY-MM-DD), by Socrata id. */
  as_of: Record<string, string>;
  /** DOHMH violation code -> [text, critical]. */
  violations: Record<string, [string, boolean]>;
  /** DOHMH inspection actions, as FoodInspection's action index names them. */
  actions: string[];
  totals: { food: number; dcwp: number; linked: number };
  /** DCWP license categories with a kinds file, most businesses first (ADR 0030). */
  kinds?: KindEntry[];
}
