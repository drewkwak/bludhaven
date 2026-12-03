// Words for a finding's own page and its chart: the counts behind the ratio, the chart's notes and
// long dates. Kept apart from words.ts, which the route head uses, so the first view does not carry them.
import type { Finding } from "@bludhaven/schema";
import { intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
const at = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 15));
const fmt = (o: Intl.DateTimeFormatOptions) => (ym: string) => new Intl.DateTimeFormat(intlLocale(), { timeZone: "UTC", ...o }).format(at(ym));
/** "2025-03" -> "March 2025" ("marzo de 2025"). */
export const longMonth = fmt({ month: "long", year: "numeric" });
/** "2025-03" -> "March". */
const monthName = fmt({ month: "long" });
const n = (v: number) => Math.round(v).toLocaleString(intlLocale());

/** The sentence under the headline: the counts behind the ratio, in words. */
export function lede(f: Pick<Finding, "kind" | "observed" | "expected" | "from" | "to" | "place" | "label">) {
  const observed = n(f.observed), expected = n(f.expected);
  if (f.kind === "network") return m.side_find_lede_network({ observed, expected, year: f.from.slice(0, 4) });
  if (f.kind === "data_change") return m.side_find_lede_data({ observed, expected, month: longMonth(f.from) });
  const usual = f.kind === "anomaly";
  if (f.from === f.to) return (usual ? m.side_find_lede_usual_in : m.side_find_lede_earlier_in)({ observed, expected, place: f.place, month: longMonth(f.from) });
  // Within one year the year is said once: "from March to May 2025".
  const from = f.from.slice(0, 4) === f.to.slice(0, 4) ? monthName(f.from) : longMonth(f.from);
  return (usual ? m.side_find_lede_usual_months : m.side_find_lede_earlier_months)({ observed, expected, place: f.place, from, to: longMonth(f.to) });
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
export const longDate = (d: string) =>
  new Intl.DateTimeFormat(intlLocale(), { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })
    .format(new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))));
