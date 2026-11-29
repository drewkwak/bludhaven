// Words for a finding's own page and its chart: the counts behind the ratio, the chart's notes and
// long dates. Kept apart from words.ts, which the route head uses, so the first view does not carry them.
import type { Finding } from "@bludhaven/schema";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2025-03" -> "March 2025". */
export const longMonth = (ym: string) => `${LONG[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const n = (v: number) => Math.round(v).toLocaleString("en-US");

/** The sentence under the headline: the counts behind the ratio, in words. */
export function lede(f: Pick<Finding, "kind" | "observed" | "expected" | "from" | "to" | "place" | "label">) {
  const span = f.from === f.to ? `in ${longMonth(f.from)}` : f.from.slice(0, 4) === f.to.slice(0, 4) ? `from ${longMonth(f.from).split(" ")[0]} to ${longMonth(f.to)}` : `from ${longMonth(f.from)} to ${longMonth(f.to)}`;
  if (f.kind === "network") return `${n(f.observed)} recorded on its buildings in ${f.from.slice(0, 4)}, where buildings like them would have had about ${n(f.expected)}.`;
  if (f.kind === "data_change") return `${n(f.observed)} in the six months from ${longMonth(f.from)}, against ${n(f.expected)} in the six months before, across the whole city.`;
  return `${n(f.observed)} recorded ${span}, where ${f.place}'s ${f.kind === "anomaly" ? "usual" : "earlier"} share of the city's total would give about ${n(f.expected)}.`;
}

/** The chart's notes: where the claim starts, the usual monthly level before it, and the claim's peak month. */
export function marks(f: Pick<Finding, "months" | "since" | "from">) {
  const start = f.since ?? f.from;
  const at = f.months.findIndex((m) => m[0] >= start);
  const before = (at > 0 ? f.months.slice(0, at) : f.months).map((m) => m[2]).sort((a, b) => a - b);
  const usual = before.length ? before[Math.floor(before.length / 2)]! : 0;
  const after = at >= 0 ? f.months.slice(at) : [];
  const top = after.reduce<[string, number, number] | undefined>((a, m) => (!a || m[1] > a[1] ? m : a), undefined);
  return { at, usual, peak: top ? { ym: top[0], value: top[1], index: at + after.indexOf(top) } : undefined };
}

/** "2026-11-29" -> "Nov 29, 2026". */
export const longDate = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
