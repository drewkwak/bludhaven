// Where one place stands among every place of its kind: its percentile, and the range of
// percentiles its 90% margin of error allows. Pure, so the server computes it once and the tests
// can check it without data. The page gets a 101-point quantile summary, not every value.
import { getLocale, intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export interface Stand {
  /** "amount": dollars a month. "change": percent after inflation. "count": records in a year. */
  kind: "amount" | "change" | "count";
  value: number;
  /** The 90% interval around the value (the same as value when there is no margin). */
  lo: number;
  hi: number;
  /** Share of places below the value, 0..100, and the shares below lo and hi. */
  pct: number;
  pctLo: number;
  pctHi: number;
  /** How many places have a value. */
  of: number;
  /** Quantiles 0, 1, ..., 100 of every place's value. */
  q: number[];
  /** The map's class breaks for this measure, so the strip reads as the legend. */
  breaks: number[];
  /** Top-coded: the true value is above `value`, so the high end is open. */
  top: boolean;
  /** Change only: larger than its margin. */
  clear?: boolean;
}

/** Share of a sorted array strictly below v, plus half of the ties, as 0..100. */
export function percentileOf(sorted: readonly number[], v: number) {
  if (!sorted.length) return 0;
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m]! < v) lo = m + 1; else hi = m; }
  let eq = lo;
  while (eq < sorted.length && sorted[eq] === v) eq++;
  return ((lo + (eq - lo) / 2) / sorted.length) * 100;
}

/**
 * Where a percentile sits, in words a place can't contradict: never "higher than 100%" (it would be
 * higher than itself) or "higher than 0%" (place audit, cause D). The ends read "among the highest
 * 1%"; below the middle it is said from the other side ("lower than 80%").
 */
export function shareText(pct: number, of: number, plural: string, up = "Higher", down = "Lower") {
  const n = of.toLocaleString(intlLocale());
  // "Faster"/"Slower" is the change in rent; the default is the rent itself.
  const speed = up !== "Higher" || down !== "Lower";
  const at = { n, ofs: plural };
  if (pct >= 99) return (speed ? m.bld_pl_share_top_speed : m.bld_pl_share_top)(at);
  if (pct < 1) return (speed ? m.bld_pl_share_bottom_speed : m.bld_pl_share_bottom)(at);
  // Rounded like standSentence, so "At a glance" and "Where it stands" give the same number.
  if (pct >= 50) return (speed ? m.bld_pl_share_faster : m.bld_pl_share_higher)({ ...at, p: Math.round(pct) });
  return (speed ? m.bld_pl_share_slower : m.bld_pl_share_lower)({ ...at, p: Math.round(100 - pct) });
}

/** Quantiles 0..100 by linear interpolation. */
export function quantiles(sorted: readonly number[], n = 100) {
  if (!sorted.length) return [];
  return Array.from({ length: n + 1 }, (_, i) => {
    const at = (i / n) * (sorted.length - 1);
    const a = Math.floor(at), b = Math.min(sorted.length - 1, a + 1);
    return sorted[a]! + (sorted[b]! - sorted[a]!) * (at - a);
  });
}

export function stand(kind: Stand["kind"], all: readonly number[], value: number, moe: number | null, breaks: readonly number[], top = false, clear?: boolean): Stand {
  const sorted = [...all].sort((a, b) => a - b);
  const m = moe ?? 0;
  const lo = value - m, hi = top ? value : value + m;
  return {
    kind, value, lo, hi, top,
    pct: percentileOf(sorted, value), pctLo: percentileOf(sorted, lo), pctHi: top ? 100 : percentileOf(sorted, hi),
    of: sorted.length, q: quantiles(sorted).map((x) => Math.round(x * 10) / 10), breaks: [...breaks], ...(clear == null ? {} : { clear }),
  };
}

/** The median of the non-null values, or null. */
export function median(xs: readonly (number | null)[]) {
  const v = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const h = v.length >> 1;
  return v.length % 2 ? v[h]! : (v[h - 1]! + v[h]!) / 2;
}

/** "62nd"; in other languages the number alone, as "el percentil 62" and "第62百分位" say it. */
export function ordinal(n: number) {
  const r = Math.round(n), t = r % 100;
  if (getLocale() !== "en") return String(r);
  return r + (t >= 11 && t <= 13 ? "th" : r % 10 === 1 ? "st" : r % 10 === 2 ? "nd" : r % 10 === 3 ? "rd" : "th");
}

/**
 * The sentence under a strip: where the place sits, and how far the margin lets it move. Percentiles
 * are clamped to 1..99 so the page never claims a place is the very top or bottom on an estimate.
 */
export function standSentence(s: Stand, of: string) {
  const c = (p: number) => Math.min(99, Math.max(1, p));
  const p = c(s.pct);
  const lo = c(s.pctLo), hi = c(s.pctHi);
  const at = { p: Math.round(p), of };
  if (s.top) return m.bld_stand_top(at);
  if (hi - lo < 10) return m.bld_stand(at);
  return m.bld_stand_range({ ...at, lo: ordinal(lo), hi: ordinal(hi) });
}
