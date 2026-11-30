// C13: how a measure is drawn (ADR 0019, 0031). The mark follows from what the measure is, never from
// which dataset it is: few enough events with a location are drawn where they happened, one dot
// each; more fall into equal hexagons; survey estimates fade by
// their margin, two measures over the same places share one two-variable color, and everything
// else colors its areas by class. One pure function, read by the map, the legend, the poster and
// Ask, so they always agree on what is on screen.

export const ENCODINGS = ["areas", "hex", "fade", "bivariate", "dots"] as const;
export type Encoding = (typeof ENCODINGS)[number];

export interface EncodingInput {
  /** C11 unit, or a cube unit such as "usd_month". */
  unit: string;
  uncertainty: "moe" | "poisson" | "none";
  /** The dataset publishes hex bins (manifest `files` has a `hex.*` entry). */
  hex: boolean;
  /** The dataset publishes its located events one by one (manifest `files` has a `dots.*` entry,
   *  written only when there are few enough to draw: DOTS_MAX). Absent reads as false. */
  dots?: boolean;
  /** The view colors change since a baseline instead of a level. */
  change: boolean;
  /** A second measure joined over the same places ("vs" in a where step, or relate). */
  joined: boolean;
  /** The URL's `enc`, when someone picked a mark by hand. Ignored when the measure can't take it. */
  asked?: Encoding;
}

/** Which marks a measure can take, best first. "areas" is always last and always allowed. */
export function encodingsFor(i: Omit<EncodingInput, "asked">): Encoding[] {
  const out: Encoding[] = [];
  if (i.joined) out.push("bivariate");
  // Where each one happened beats any bin, when there are few enough to see one by one (ADR 0031).
  if (i.dots && i.unit === "count" && !i.change && !i.joined) out.push("dots");
  // Change in a count is a ratio of two cells' counts; small cells swing wildly, so change stays on areas.
  if (i.hex && i.unit === "count" && !i.change && !i.joined) out.push("hex");
  // A level with a margin fades by it. Change has its own test (clear or within the margin).
  if (i.uncertainty === "moe" && !i.change && !i.joined) out.push("fade");
  out.push("areas");
  return out;
}

export function encodingOf(i: EncodingInput): Encoding {
  const ok = encodingsFor(i);
  return i.asked && ok.includes(i.asked) ? i.asked : ok[0]!;
}

/** Uncertainty when a manifest has no MeasureMeta yet: a margin in the cube means a survey estimate. */
export const uncertaintyOf = (unit: string, hasMoe: boolean): EncodingInput["uncertainty"] =>
  hasMoe ? "moe" : unit === "count" ? "poisson" : "none";

/**
 * How sure an estimate is, 0 (sure) to 3 (rough), from its coefficient of variation: the standard
 * error (a 90% margin over 1.645) over the value. Census guidance calls a CV under 12% reliable and
 * over 40% unreliable; the steps between are ours.
 */
export const FADE_CV = [0.12, 0.2, 0.3] as const;
export function fadeOf(value: number | null, moe: number | null): 0 | 1 | 2 | 3 {
  if (value == null || moe == null || value <= 0) return 0;
  const cv = moe / 1.645 / value;
  return cv < FADE_CV[0] ? 0 : cv < FADE_CV[1] ? 1 : cv < FADE_CV[2] ? 2 : 3;
}
/** How much of the class color survives at each fade step; the rest is the neutral color. */
export const FADE_MIX = [1, 0.62, 0.34, 0.12] as const;
export const FADE_LABELS = ["Reliable", "Fair", "Loose", "Rough"] as const;
