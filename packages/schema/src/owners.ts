// Owner networks (an addition to C4, ADR 0013): lots whose owners turn out to be one landlord.
// The owners dataset's `files.networks` prefix holds one JSON file per network, and `files.lots`
// one small index per lot prefix (the first four BBL digits) that says which network a lot is in.
// Both prefixes are content-hashed folders, so every file in them is immutable.
//
// People are never in these files. Head-officer and owner names are used as join keys inside the
// pipeline only, as salted hashes that are never written to disk. A network shows the
// organizations it links and, for each lot, what links it, never who.

export const NETWORKS_FORMAT = 1;

/**
 * What a link key is.
 * - `org`: an organization's name, normalized (HPD corporate owner or PLUTO owner of record).
 * - `addr`: a business address on HPD registrations of owners and head officers.
 * - `person`: a person on HPD registrations (head officer, individual or joint owner), as a hash.
 * - `deed`: an ACRIS deed for $100 or less from one organization to another, which joins the lots
 *   of both. `label` is the grantor, `to` the grantee.
 */
export type KeyKind = "org" | "addr" | "person" | "deed";

/** One link key in a network. `label` is null when it is never shown (every person, some addresses). */
export interface NetworkKey {
  k: KeyKind;
  label: string | null;
  /** Why a label is withheld: a person, or an address that may be a home. */
  hidden?: "person" | "home";
  /** Lots in this network that carry the key. For a deed, the lots the deeds were recorded on. */
  n: number;
  /** A deed's grantee. */
  to?: string;
}

/** One lot: [bbl, address, homes, indexes into `keys` that link it, its organization's index in `orgs` or -1]. */
export type NetworkLot = [bbl: string, address: string | null, units: number | null, via: number[], org: number];

export interface NetworkFile {
  v: typeof NETWORKS_FORMAT;
  id: string;
  /** "Acme Management LLC", or a business address ("185 MADISON AVE") when `office` is set or no organization can be named. */
  name: string;
  /** Named after its office: a business address links far more of its lots than any one organization. */
  office?: true;
  /** True lot and home counts; `lots` is capped. */
  n: number;
  units: number;
  /** Lots per borough code ("1" to "5"). */
  boroughs: Record<string, number>;
  /** Every organization named on its lots, most lots first: [name, lots]. */
  orgs: [name: string, lots: number][];
  keys: NetworkKey[];
  /** Most homes first. */
  lots: NetworkLot[];
  /** [lon, lat, homes] per lot, for the map; same order as `lots`, every lot (not capped). [0, 0, homes] when a lot has no point. */
  at: [lon: number, lat: number, units: number][];
  /** HPD registrations' newest date, PLUTO's release and the newest ACRIS deed read, ISO dates. */
  asOf: { hpd: string | null; pluto: string | null; acris?: string | null };
}

/** The lot index: BBL -> [network id, name, lots, homes]. */
export type NetworkIndex = Record<string, [id: string, name: string, n: number, units: number]>;

/**
 * The city frame network maps draw in: lon/lat to x/y in a box `CITY_FRAME.w` x `CITY_FRAME.h`
 * (north up, true proportions at 40.7° N). The owners dataset's optional `files.city` is an SVG of
 * every tax lot in this frame, the grey the network's lots are drawn on.
 */
export const CITY_FRAME = { w: 987, h: 1000, west: -74.26, north: 40.92, scale: 1000 / 0.43 } as const;
const COS = Math.cos((40.7 * Math.PI) / 180);
export const cityXY = (lon: number, lat: number): [number, number] =>
  [(lon - CITY_FRAME.west) * COS * CITY_FRAME.scale, (CITY_FRAME.north - lat) * CITY_FRAME.scale];

/** The lot index shard a BBL lives in: borough and the first three block digits. */
export const networkShard = (bbl: string) => bbl.slice(0, 4);

/** Network ids are 10 lowercase hex digits. */
export const isNetworkId = (s: string) => /^[0-9a-f]{10}$/.test(s);

const SUFFIX: [RegExp, string][] = [
  [/\bL\s?L\s?C\b|\bLIMITED LIABILITY (COMPANY|CO)\b/g, "LLC"],
  [/\bINCORPORATED\b/g, "INC"],
  [/\bCORPORATION\b/g, "CORP"],
  [/\bCOMPANY\b/g, "CO"],
  [/\bL\s?P\b|\bLIMITED PARTNERSHIP\b/g, "LP"],
  [/\bASSOCIATES\b|\bASSOC\b|\bASSN\b/g, "ASSOC"],
  [/\bSTREET\b/g, "ST"],
  [/\bAVENUE\b|\bAVE\b/g, "AV"],
  [/\bROAD\b/g, "RD"],
  [/\bPLACE\b/g, "PL"],
  [/\bBOULEVARD\b|\bBLVD\b/g, "BL"],
  [/\bEAST\b/g, "E"],
  [/\bWEST\b/g, "W"],
  [/\bNORTH\b/g, "N"],
  [/\bSOUTH\b/g, "S"],
];

/**
 * Organization names compared for linking: ownerKey's upper case, letters and digits, then common
 * suffix and street words spelled one way, a leading THE dropped. "123 Main Street, L.L.C." and
 * "123 MAIN ST LLC" match.
 */
export function orgKey(name: string) {
  let s = name.toUpperCase().replace(/&/g, " AND ").replace(/\./g, "").replace(/[^A-Z0-9]+/g, " ").trim();
  for (const [re, to] of SUFFIX) s = s.replace(re, to);
  return s.replace(/^THE /, "").replace(/\s+/g, " ").trim();
}

/** Business addresses compared for linking: number, street and ZIP in orgKey's spelling, no unit. */
export function addressKey(house: string | null | undefined, street: string | null | undefined, zip: string | null | undefined) {
  const h = (house ?? "").toUpperCase().replace(/[^0-9A-Z-]/g, "");
  const st = orgKey(street ?? "").replace(/\b(\d+)(ST|ND|RD|TH)\b/g, "$1");
  const z = (zip ?? "").trim().slice(0, 5);
  if (!h || !st || !/^\d{5}$/.test(z)) return null;
  return `${h} ${st} ${z}`;
}
