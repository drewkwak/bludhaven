// What the catalog says about a dataset's age: the city's own last update, then our refresh. Only
// our refresh date was shown, so a directory the city stopped updating in 2017 read as fresh
// (freshness check, Nov 30: 243 sources untouched on the portal for over 30 days).
import { m } from "../paraglide/messages.js";
import { getLocale, intlLocale } from "./i18n";

const DAY = 864e5;
// macOS ICU formats es-US month+day as "nov 22" (month first), whereas Spanish prose expects
// day-first ("el 30 nov") as on Linux ICU. Using es-ES for short dates keeps both platforms identical.
const fmt = (t: number, withYear: boolean) =>
  new Date(t).toLocaleDateString(getLocale() === "es" ? "es-ES" : intlLocale(), {
    month: "short",
    ...(withYear ? { year: "numeric" } : { day: "numeric" }),
    timeZone: "America/New_York",
  });

export function freshText(refreshedAt: string, sourceAt: string | undefined, now = Date.now()) {
  const ours = m.app_fresh_ours({ date: fmt(Date.parse(refreshedAt), false) });
  const t = sourceAt ? Date.parse(sourceAt) : NaN;
  if (!Number.isFinite(t)) return { text: ours, old: false };
  const age = (now - t) / DAY;
  if (age > 365) return { text: m.app_fresh_stale({ date: fmt(t, true), ours }), old: true };
  return { text: m.app_fresh_city({ date: fmt(t, age > 30), ours }), old: false };
}

/** The newest parseable source date. Dates only ("2026-11-10") count as that day. */
export function sourceAt(src: Readonly<Record<string, string>>): { source_at?: string } {
  const t = Object.values(src)
    .map((v) => Date.parse(v))
    .filter((x) => Number.isFinite(x));
  return t.length ? { source_at: new Date(Math.max(...t)).toISOString() } : {};
}

/** A dataset's licence line in the page's language; one with no wording of its own stays as published. */
export function licenceText(licence: string): string {
  const k = licence.match(/^(NYC?) Open Data, attribution requested$/);
  if (k) return m.app_licence_open({ portal: `${k[1]} Open Data` });
  return licence === "Public domain" ? m.app_licence_public() : licence;
}

/** When the app's data last changed: the newest publish of any dataset. One dataset's date (rent,
 * rebuilt monthly) read as the whole app's and stayed days behind the daily refresh. */
export function latestRefresh(datasets: Readonly<Record<string, { refreshed_at: string }>>): string | undefined {
  const t = Object.values(datasets)
    .map((d) => Date.parse(d.refreshed_at))
    .filter((x) => Number.isFinite(x));
  return t.length ? new Date(Math.max(...t)).toISOString() : undefined;
}

/** A refresh date as a short New York day, e.g. "Dec 2". */
export const refreshDay = (iso: string) => fmt(Date.parse(iso), false);
