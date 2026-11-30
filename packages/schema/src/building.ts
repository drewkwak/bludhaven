// Building files (an addition to C4): one JSON file per tax block under the buildings dataset's
// `files.lots` prefix, one per owner-key shard under `files.owners`, and one per tract and ZIP under
// `files.places`. The prefixes are content-hashed folders, so every file in them is immutable.
// The web server reads exactly one block file to render /b/{BBL}.
//
// Event lanes are monthly counts, packed as [month, count, month, count, ...] where month counts
// from January 2000 (0 = 2000-01). Only months with a count are listed. A lane can carry measures
// beside its count, packed the same way under "<key>.<measure>" (LANE_MEASURES), and categories
// under "<key>:<category>" or "<key>.<measure>:<category>". See docs/adr/0017-building-report-card.md.

export const BUILDINGS_FORMAT = 1;

/** Months since January 2000. */
export const monthIndex = (year: number, month: number) => (year - 2000) * 12 + (month - 1);
/** Months before 2000 are negative, so the month wraps rather than going negative (QA-203: "issued undefined 1988"). */
export const monthOf = (m: number) => ({ year: 2000 + Math.floor(m / 12), month: (((m % 12) + 12) % 12) + 1 });

/** One tax lot. Short keys: a block file can hold several hundred lots. */
export interface Lot {
  /** Address as PLUTO gives it ("350 5 AVENUE"), or the first address point on the lot. */
  a: string | null;
  /** Other addresses on the lot (address points), at most a few. */
  aka?: string[];
  z: string | null;
  /** 2020 tract GEOID. */
  t: string | null;
  /** Owner of record (PLUTO), present only when the owner-display rule allows it (ADR 0011). */
  o?: string;
  /** Why the owner is withheld: "small" for one- and two-family homes owned by a person. */
  oh?: "small";
  u: number | null;
  ut: number | null;
  y: number | null;
  f: number | null;
  /** PLUTO building class (e.g. "C1") and land use code ("2"). */
  c: string | null;
  lu: string | null;
  lon: number | null;
  lat: number | null;
  /** Lane key -> packed monthly counts. Keys are BUILDING_LANES keys, "<key>:<category>" and LANE_MEASURES keys. */
  e: Record<string, number[]>;
  /** Rent-stabilized units on the lot's tax bill, packed [year, units, year, units, ...] by tax bill year. Absent: never on a bill. */
  rs?: number[];
}

export interface BlockFile {
  v: typeof BUILDINGS_FORMAT;
  lots: Record<string, Lot>;
}

/** One owner's lots, newest PLUTO release: [bbl, address, residential units]. Capped; n is the true count. */
export interface OwnerEntry {
  name: string;
  n: number;
  units: number;
  lots: [bbl: string, address: string | null, units: number | null][];
}
export type OwnerFile = Record<string, OwnerEntry>;

/** Per tract or ZIP: lot and unit totals and the lots with the most recent housing-code activity. */
export interface PlaceLots {
  lots: number;
  units: number;
  /** [bbl, address, units, HPD violations in the last 36 months, all events in the last 36 months] */
  top: [bbl: string, address: string | null, units: number | null, hpd: number, all: number][];
}

/** The lanes a building page draws, in strip order. `group` sets the strip's sections. */
export const BUILDING_LANES = [
  { key: "hpdviol", label: "HPD violations", group: "Housing code", source: "wvxf-dwi5" },
  { key: "hpdcomp", label: "HPD complaints", group: "Housing code", source: "ygpa-z7cr" },
  { key: "litig", label: "Housing court cases", group: "Housing code", source: "59kj-x8nc" },
  { key: "bedbug", label: "Bedbug filings", group: "Pests", source: "wz6d-d3jb" },
  { key: "rodent", label: "Rodent inspections", group: "Pests", source: "p937-wjvj" },
  { key: "dobviol", label: "DOB violations", group: "Buildings", source: "3h2n-5cm9" },
  { key: "ecb", label: "ECB violations", group: "Buildings", source: "6bgk-3dad" },
  { key: "dobcomp", label: "DOB complaints", group: "Buildings", source: "eabe-havv" },
  { key: "permits", label: "Permits issued", group: "Buildings", source: "ipu4-2q9a" },
  { key: "filings", label: "Job filings", group: "Buildings", source: "w9ak-ipjd" },
  { key: "sales", label: "Sales", group: "Ownership", source: "w2pb-icbu" },
  { key: "evict", label: "Evictions", group: "Ownership", source: "6z8x-wfk4" },
  { key: "311", label: "311 requests", group: "Street", source: "erm2-nwe9" },
] as const;
export type LaneKey = (typeof BUILDING_LANES)[number]["key"];

/**
 * Measures packed beside a lane's count, keyed "<lane>.<measure>".
 * - hpdviol.open: violations issued that month that were still open when the source was pulled
 *   (with hpdviol.open:A, :B, :C by class). A snapshot: every pull rewrites every month.
 * - sales.usd: recorded sale prices that month, in dollars. A sale of several lots records the
 *   whole price on each lot.
 * - bedbug.units: units reported infested in that month's annual filings.
 * Rodent inspections (initial and compliance; not baiting or cleanups) are categorized by their result,
 * upper case: rodent:PASSED, rodent:FAILED FOR RAT ACTIVITY, ...
 */
export const LANE_MEASURES = [
  { key: "hpdviol.open", lane: "hpdviol", label: "Open HPD violations", unit: "violations" },
  { key: "sales.usd", lane: "sales", label: "Sale prices", unit: "usd" },
  { key: "bedbug.units", lane: "bedbug", label: "Units with bedbugs", unit: "units" },
] as const;
export type MeasureKey = (typeof LANE_MEASURES)[number]["key"];

/** The rodent results that mean rats were seen (drawn brighter, like HPD class C). */
export const RODENT_ACTIVE = ["rodent:FAILED FOR RAT ACTIVITY", "rodent:FAILED FOR RAT ACTIVITY AND OTHER REASON"] as const;

/** A packed lane as a Map of period -> value. */
export function unpack(packed: number[] | undefined) {
  const m = new Map<number, number>();
  if (packed) for (let i = 0; i < packed.length; i += 2) m.set(packed[i]!, packed[i + 1]!);
  return m;
}

/** 10-digit BBL: borough 1-5, block 5 digits, lot 4 digits. */
export const isBbl = (s: string) => /^[1-5]\d{9}$/.test(s) && s.slice(1, 6) !== "00000";
/** The block file a lot lives in. */
export const blockOf = (bbl: string) => bbl.slice(0, 6);
export const formatBbl = (bbl: string) => `${bbl[0]}-${bbl.slice(1, 6)}-${bbl.slice(6)}`;
/** Accepts "1-00835-0041", "1/835/41", "1008350041". */
export function parseBbl(s: string): string | null {
  const d = s.trim();
  if (/^\d{10}$/.test(d)) return isBbl(d) ? d : null;
  const m = /^([1-5])\D+(\d{1,5})\D+(\d{1,4})$/.exec(d);
  if (!m) return null;
  const b = `${m[1]}${m[2]!.padStart(5, "0")}${m[3]!.padStart(4, "0")}`;
  return isBbl(b) ? b : null;
}

/** Owner names are compared as upper case, letters and digits only, single spaces. */
export const ownerKey = (name: string) =>
  name.toUpperCase().replace(/&/g, " AND ").replace(/[^A-Z0-9]+/g, " ").trim().replace(/\s+/g, " ");

/** The owner shard a key lives in: 3 hex digits of a small stable hash (FNV-1a). */
export function ownerShard(key: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h >>> 20).toString(16).padStart(3, "0");
}

/** Sums of a packed lane between two month indexes, inclusive. */
export function laneSum(packed: number[] | undefined, from = 0, to = Number.MAX_SAFE_INTEGER) {
  let n = 0;
  if (!packed) return 0;
  for (let i = 0; i < packed.length; i += 2) if (packed[i]! >= from && packed[i]! <= to) n += packed[i + 1]!;
  return n;
}
