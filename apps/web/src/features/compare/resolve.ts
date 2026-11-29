// The arithmetic behind a compare view, kept pure so it is tested without data: counts become rates
// per 1,000 homes, each value is placed among every area of its grain, and two values are called
// different only when the gap is larger than chance would give.
import type { MeasureMeta } from "@bludhaven/schema";
import type { AreaGrain as Grain } from "./grammar";

type Polarity = MeasureMeta["polarity"];
/** What a rate is per: homes (housing units) or residents. */
export type Denom = "homes" | "residents";

/** One measure for one entity, as the page draws it. */
export interface Cell {
  /** The count in the window, or null when the source has nothing for this entity. */
  v: number | null;
  /** Per 1,000 of `denom`, when the denominator is known. */
  per: number | null;
  /** The denominator's count: the lot's homes, or the area's homes or residents. */
  base: number | null;
  denom: Denom | null;
  grain: Grain;
  /** True when the value is a coarser area's (the tract a building sits in). */
  via: boolean;
  /** The area the value belongs to, for the label and the drill-down. */
  area: { kind: Grain; id: string; name: string };
  /** "12 months to Oct 2026", "2025". */
  window: string;
  /** The median area of the same grain, as a count in the same window. */
  typical: number | null;
  /** Share of areas of the same grain below this one, 0..100 (ties count half). */
  pctile: number | null;
  /** Where the named records behind the count are. */
  href: string | null;
}

/** Rate per 1,000, or null without a denominator. */
export const perThousand = (v: number | null, base: number | null) => (v == null || !base || base <= 0 ? null : (v / base) * 1000);

export type Verdict =
  | { kind: "same-area" }
  | { kind: "none" }
  | { kind: "few"; n: number }
  | { kind: "even" }
  | { kind: "apart"; hi: number; lo: number; times: number };

/**
 * Two counts over two exposures (homes, or equal when unknown). Under "no difference" the n events
 * split in proportion to exposure, so the share in A is binomial; the gap is "apart" when it is more
 * than 1.96 standard errors from that split. Under 10 events in all, it is too few to tell.
 */
export function compareCounts(a: number, ea: number | null, b: number, eb: number | null): Verdict {
  const n = a + b;
  if (n === 0) return { kind: "none" };
  if (n < 10) return { kind: "few", n };
  const xa = ea && eb ? ea : 1, xb = ea && eb ? eb : 1;
  const p = xa / (xa + xb);
  const z = (a - n * p) / Math.sqrt(n * p * (1 - p));
  if (Math.abs(z) < 1.96) return { kind: "even" };
  const ra = a / xa, rb = b / xb;
  const [hi, lo] = ra > rb ? [0, 1] : [1, 0];
  const big = Math.max(ra, rb), small = Math.min(ra, rb);
  return { kind: "apart", hi, lo, times: small > 0 ? big / small : Infinity };
}

/** Which entity reads better on this measure, given its polarity; null when it can't be said. */
export function better(v: Verdict, polarity: Polarity): number | null {
  if (v.kind !== "apart" || polarity === "neutral") return null;
  return polarity === "worse" ? v.lo : v.hi;
}

/**
 * The verdict for a row of cells. Cells from the same area say nothing about the homes, and a lot's
 * count can't be weighed against a tract's, so those rows get no verdict.
 */
export function rowVerdict(cells: readonly (Cell | null)[]): Verdict | null {
  const [a, b] = cells;
  if (cells.length !== 2 || !a || !b || a.v == null || b.v == null) return null;
  if (a.area.kind === b.area.kind && a.area.id === b.area.id) return { kind: "same-area" };
  if (a.grain !== b.grain) return null;
  return compareCounts(a.v, a.denom === b.denom ? a.base : null, b.v, a.denom === b.denom ? b.base : null);
}

/** "2.3 times", "40% more": how far apart two rates are, in words a person reads at a glance. */
export function timesText(times: number) {
  if (!Number.isFinite(times)) return "only one has any";
  if (times >= 1.95) return `${times >= 10 ? Math.round(times) : times.toFixed(1).replace(/\.0$/, "")} times as many`;
  return `${Math.round((times - 1) * 100)}% more`;
}
