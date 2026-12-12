// Plain number, rate, percent, currency, and short month-year formatters.
import { intlLocale } from "./i18n";

/** A number formatted in the page's locale. */
export const num = (n: number): string => n.toLocaleString(intlLocale());

/** A rate: one decimal place below 10, whole number at or above 10. */
export const rate = (r: number): string => (r < 10 ? r.toFixed(1) : num(Math.round(r)));

/** A signed whole percent with a true minus sign: "+12%", "−4%". */
export const signedPct = (v: number): string => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;

/** Whole dollars in the reader's locale: "$2,450". */
export const usd = (v: number): string => `$${Math.round(v).toLocaleString(intlLocale())}`;

/** A short month and year ("Nov 2026") for a 1-based month. */
export const monthName = (year: number, month: number, locale = "en-US"): string =>
  new Date(Date.UTC(year, month - 1, 15)).toLocaleString(locale, { month: "short", year: "numeric", timeZone: "UTC" });
