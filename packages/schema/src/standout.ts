// C12: standouts, the "Worth knowing" layer (ADR 0018). Each night, every place is measured on every
// count the cubes publish, against its borough and the city; what is both extreme and reliable is
// kept, scored for how much it matters, and shown beside whatever the person asked, even when it cuts
// against the headline. Precomputed and static: no model reads or writes these. Free of Effect.

export const STANDOUTS_SCHEMA_VERSION = 1;

export const STANDOUT_LEVELS = ["tract", "nta", "zip"] as const;
export type StandoutLevel = (typeof STANDOUT_LEVELS)[number];

/** One measure where a place stands apart. Rates are per 1,000 homes. */
export interface Standout {
  /** The measure as cubes name it: dataset, or dataset.cat. */
  m: string;
  /** What is counted, in plain words ("Rodent inspections: active rat signs"). */
  label: string;
  /** 1: far above its peers; -1: far below (only for measures where fewer is the problem). */
  dir: 1 | -1;
  /** "worse" when more is bad, "better" when more is good, else "neutral": wording, never color. */
  polarity: "worse" | "better" | "neutral";
  year: number;
  /** Records here that year, and the rate per 1,000 homes. */
  n: number;
  rate: number;
  /** The borough's pooled rate, and this rate ÷ it. */
  peer_rate: number;
  ratio: number;
  /** Rank by rate among the borough's places of this kind (1 = highest when dir is 1, lowest when -1). */
  rank: number;
  of: number;
  borough: string;
  /** Percentile of the rate among every place of this kind in the city, 0..100. */
  pct: number;
  /** Robust z of the log rate against the borough (median and MAD), this year and the year before. */
  z: number;
  z_prev: number | null;
  /** Benjamini–Hochberg q of the count against the borough's rate, across every test at this level. */
  q: number;
  /** Extremeness × reliability × relevance, 0..1; the panel shows what clears STANDOUT_BAR. */
  score: number;
}

/** A published discovery finding at this place (C10), carried by id and sentence only. */
export interface StandoutBreak { id: string; text: string }

/** One place's file: profiles/standouts/<version>/<level>/<id>.json. */
export interface StandoutArea {
  level: StandoutLevel;
  id: string;
  /** Strongest first, at most one per dataset. */
  items: Standout[];
  breaks: StandoutBreak[];
}

/** The score a standout needs to be shown at all; nothing shows when nothing clears it. */
export const STANDOUT_BAR = 0.35;
/** How many a view shows after the asked-for content. */
export const STANDOUT_SHOWN = 3;

/** True when a value read from a file is a StandoutArea (a light check: the file is ours). */
export const isStandoutArea = (v: unknown): v is StandoutArea =>
  !!v && typeof v === "object" && Array.isArray((v as StandoutArea).items) && Array.isArray((v as StandoutArea).breaks);
