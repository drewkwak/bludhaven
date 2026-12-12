// Percentile, quantile, and standing-sentence math shared by dossier pages and tests.
import { getLocale, intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export interface Stand {
  kind: "amount" | "change" | "count";
  value: number; lo: number; hi: number; pct: number; pctLo: number; pctHi: number;
  of: number; q: number[]; breaks: number[]; top: boolean; clear?: boolean;
}

export function percentileOf(sorted: readonly number[], v: number) {
  if (!sorted.length) return 0;
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid]! < v) lo = mid + 1; else hi = mid; }
  let eq = lo;
  while (eq < sorted.length && sorted[eq] === v) eq++;
  return ((lo + (eq - lo) / 2) / sorted.length) * 100;
}

export function shareText(pct: number, of: number, plural: string, up = "Higher", down = "Lower") {
  const speed = up !== "Higher" || down !== "Lower", at = { n: of.toLocaleString(intlLocale()), ofs: plural };
  if (pct >= 99) return (speed ? m.bld_pl_share_top_speed : m.bld_pl_share_top)(at);
  if (pct < 1) return (speed ? m.bld_pl_share_bottom_speed : m.bld_pl_share_bottom)(at);
  return pct >= 50
    ? (speed ? m.bld_pl_share_faster : m.bld_pl_share_higher)({ ...at, p: Math.round(pct) })
    : (speed ? m.bld_pl_share_slower : m.bld_pl_share_lower)({ ...at, p: Math.round(100 - pct) });
}

export function quantiles(sorted: readonly number[], n = 100) {
  if (!sorted.length) return [];
  return Array.from({ length: n + 1 }, (_, i) => {
    const at = (i / n) * (sorted.length - 1), a = Math.floor(at), b = Math.min(sorted.length - 1, a + 1);
    return sorted[a]! + (sorted[b]! - sorted[a]!) * (at - a);
  });
}

export function stand(kind: Stand["kind"], all: readonly number[], value: number, moe: number | null, breaks: readonly number[], top = false, clear?: boolean): Stand {
  const sorted = [...all].sort((a, b) => a - b), mo = moe ?? 0, lo = value - mo, hi = top ? value : value + mo;
  return {
    kind, value, lo, hi, top,
    pct: percentileOf(sorted, value), pctLo: percentileOf(sorted, lo), pctHi: top ? 100 : percentileOf(sorted, hi),
    of: sorted.length, q: quantiles(sorted).map((x) => Math.round(x * 10) / 10), breaks: [...breaks], ...(clear == null ? {} : { clear }),
  };
}

export function median(xs: readonly (number | null)[]) {
  const v = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const h = v.length >> 1;
  return v.length % 2 ? v[h]! : (v[h - 1]! + v[h]!) / 2;
}

export function ordinal(n: number) {
  const r = Math.round(n), t = r % 100;
  return getLocale() === "es" ? String(r) : r + (t >= 11 && t <= 13 ? "th" : (["th", "st", "nd", "rd"][r % 10] ?? "th"));
}

export function standSentence(s: Stand, of: string) {
  const clamp = (p: number) => Math.min(99, Math.max(1, p));
  const lo = clamp(s.pctLo), hi = clamp(s.pctHi), at = { p: Math.round(clamp(s.pct)), of };
  return s.top ? m.bld_stand_top(at) : hi - lo < 10 ? m.bld_stand(at) : m.bld_stand_range({ ...at, lo: ordinal(lo), hi: ordinal(hi) });
}
