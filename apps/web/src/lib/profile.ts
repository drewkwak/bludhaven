// The profile operation (ADR 0015, "Profile"): everything published about one tract, neighborhood or
// ZIP, led by what is unusual there. Every dataset in the Around index takes part with no
// per-dataset code: the pipeline ranks each count, and each rate per 1,000 homes, among every area
// of the same kind (packages/pipeline/src/indexes/around.ts), and this file only sorts and words it.
import {
  count,
  type EntityRef,
  type Query,
  type ViewSearch,
} from "@bludhaven/schema";
import { profileQuery, type ProfileLevel } from "./profileRef";
export { profileQuery, profiled, type ProfileLevel } from "./profileRef";

/** The Around row: dataset -> [year, count, the year before, 1 when summed from tracts]. */
export type AroundRow = Record<
  string,
  [year: number, n: number, prev: number | null, approx?: 1]
>;
/** dataset -> [pct of count, pct of rate, typical count, typical rate, -1 | 0 | 1 clear]. */
export type RankCell = [
  pc: number,
  pr: number | null,
  mc: number,
  mr: number | null,
  clear: -1 | 0 | 1,
];
export interface RankFile {
  level: ProfileLevel;
  areas: number;
  homes: number | null;
  ds: Record<string, RankCell>;
}

/** Top or bottom this share of areas, and clear of chance, makes a standout. */
export const STANDOUT_PCT = 5;
export const MAX_STANDOUTS = 6;

export interface ProfileItem {
  ds: string;
  name: string;
  domain: string;
  year: number | null;
  n: number;
  prev: number | null;
  approx: boolean;
  /** The percentile that counts: of the rate when the area has enough homes, else of the count. */
  pct: number | null;
  byRate: boolean;
  typical: number | null;
  clear: -1 | 0 | 1;
  /** Common enough that "the typical area" has some: otherwise a count only says "it is here". */
  common: boolean;
}

export interface Profile {
  standouts: ProfileItem[];
  groups: { domain: string; name: string; items: ProfileItem[] }[];
  homes: number | null;
  areas: number;
}

export interface ProfileCatalog {
  name: (ds: string) => string | undefined;
  domain: (ds: string) => string;
  domains: readonly { domain: string; name: string }[];
  /**
   * How much a dataset may lead: 2 for the hand-configured event datasets people ask about, 1 for
   * the generated ones (lists of facilities and properties as often as events), 0 for archived
   * sources. Generated datasets lead only after the core ones, at most two.
   */
  weight?: (ds: string) => 0 | 1 | 2;
}

/** At most this many generated datasets among the standouts. */
export const MAX_TIER2_STANDOUTS = 2;

const extremity = (x: ProfileItem) => Math.abs((x.pct ?? 50) - 50);

export function buildProfile(
  row: AroundRow,
  rank: RankFile | null,
  cat: ProfileCatalog,
): Profile {
  const ids = new Set([...Object.keys(row), ...Object.keys(rank?.ds ?? {})]);
  const items: ProfileItem[] = [];
  for (const ds of ids) {
    const name = cat.name(ds);
    if (!name) continue;
    const r = row[ds],
      k = rank?.ds[ds];
    const byRate = k?.[1] != null;
    items.push({
      ds,
      name,
      domain: cat.domain(ds),
      year: r?.[0] ?? null,
      n: r?.[1] ?? 0,
      prev: r?.[2] ?? null,
      approx: r?.[3] === 1,
      pct: k ? (byRate ? k[1]! : k[0]) : null,
      byRate,
      typical: k ? (byRate ? k[3] : k[2]) : null,
      clear: k?.[4] ?? 0,
      common: !!k && k[2] >= 1,
    });
  }
  // A count from a source that stopped years ago is history, not news about the place.
  const latest = Math.max(0, ...items.map((x) => x.year ?? 0));
  const w = (x: ProfileItem) => cat.weight?.(x.ds) ?? 2;
  const isStandout = (x: ProfileItem) =>
    x.common &&
    x.pct !== null &&
    w(x) > 0 &&
    (x.year ?? 0) >= latest - 2 &&
    ((x.clear === 1 && x.pct >= 100 - STANDOUT_PCT) ||
      (x.clear === -1 && x.pct <= STANDOUT_PCT));
  const ranked = items
    .filter(isStandout)
    .sort((a, b) => w(b) - w(a) || extremity(b) - extremity(a) || b.n - a.n);
  const standouts = [
    ...ranked.filter((x) => w(x) === 2),
    ...ranked.filter((x) => w(x) === 1).slice(0, MAX_TIER2_STANDOUTS),
  ].slice(0, MAX_STANDOUTS);
  const lead = new Set(standouts.map((x) => x.ds));
  const groups = cat.domains
    .map((d) => ({
      ...d,
      items: items
        .filter((x) => x.domain === d.domain && !lead.has(x.ds) && x.n > 0)
        .sort((a, b) => b.n - a.n),
    }))
    .filter((g) => g.items.length);
  const known = new Set(cat.domains.map((d) => d.domain));
  const other = items
    .filter((x) => !known.has(x.domain) && !lead.has(x.ds) && x.n > 0)
    .sort((a, b) => b.n - a.n);
  if (other.length)
    groups.push({ domain: "reference", name: "Everything else", items: other });
  return {
    standouts,
    groups,
    homes: rank?.homes ?? null,
    areas: rank?.areas ?? 0,
  };
}

const WORD: Record<ProfileLevel, [string, string]> = {
  tract: ["tract", "tracts"],
  nta: ["neighborhood", "neighborhoods"],
  zip: ["ZIP", "ZIPs"],
};
const pctWord = (p: number) =>
  p >= 99.5 ? "more than any other" : p <= 0.5 ? "fewer than any other" : null;

/** "More than 97% of tracts, per home" / "Fewer than 96% of tracts". */
export function standingWords(x: ProfileItem, level: ProfileLevel): string {
  if (x.pct === null) return "";
  const [one, many] = WORD[level];
  const per = x.byRate ? ", for its homes" : "";
  const edge = pctWord(x.pct);
  if (edge)
    return `${edge.replace(/^\w/, (c) => c.toUpperCase())} ${one}${per}`;
  return x.pct >= 50
    ? `More than ${Math.floor(x.pct)}% of ${many}${per}`
    : `Fewer than ${Math.floor(100 - x.pct)}% of ${many}${per}`;
}

/** "Typical tract: 12" or "Typical tract: 8.4 per 1,000 homes". */
export function typicalWords(x: ProfileItem, level: ProfileLevel): string {
  if (x.typical === null) return "";
  const v = x.byRate
    ? `${x.typical >= 10 ? count(Math.round(x.typical)) : x.typical.toFixed(1)} per 1,000 homes`
    : count(Math.round(x.typical));
  return `Typical ${WORD[level][0]}: ${v}`;
}

const PROFILE_Q =
  /\b(everything|all you (?:know|have)|tell me about|what(?:'s| is) (?:here|going on|unusual|notable|special)|profile|stand ?out)\b/i;
const THIS_Q = /\b(this|here|that|the selected|selected|my)\b/i;

/** A profile entity from the view: the selected area, else the focused one. */
export function profileEntity(
  s: Pick<ViewSearch, "sel" | "focus">,
): EntityRef | undefined {
  const pick = (v: string | undefined) => {
    const m = v && /^(tract|nta|zip):([A-Za-z0-9]{1,16})$/.exec(v);
    return m
      ? ({ kind: m[1] as ProfileLevel, id: m[2]! } satisfies EntityRef)
      : undefined;
  };
  return s.sel.length === 1
    ? pick(s.sel[0])
    : !s.sel.length
      ? pick(s.focus)
      : undefined;
}

/**
 * "Tell me everything about this tract": the profile query for the place on screen, answered with
 * no model call. Undefined when the question names no "this" or nothing suitable is selected.
 */
export function profileQuestion(
  q: string,
  s: Pick<ViewSearch, "sel" | "focus">,
): Query | undefined {
  if (!PROFILE_Q.test(q) || !THIS_Q.test(q)) return undefined;
  const e = profileEntity(s);
  return e ? profileQuery(e) : undefined;
}
