// The one number formatter (UI plan, "Number formatting"). Every number in the dossier, legend,
// lanes, table and exports goes through here.
const MINUS = "−";
const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** $1,530. When the margin is over 10% of the value, round to the nearest $10. */
export function usd(v: number, moe?: number | null): string {
  const r = moe != null && moe > 0.1 * Math.abs(v) ? Math.round(v / 10) * 10 : Math.round(v);
  return (r < 0 ? MINUS : "") + "$" + nf.format(Math.abs(r));
}

/** ± $208, rounded to the value's precision. */
export function moeUsd(moe: number, v?: number): string {
  const coarse = v != null && moe > 0.1 * Math.abs(v);
  return "± $" + nf.format(coarse ? Math.round(moe / 10) * 10 : Math.round(moe));
}

/** +28.5%, −2.0%, 0.0%. One decimal, always signed, true minus. */
export function pct(v: number, digits = 1): string {
  const r = Number(Math.abs(v).toFixed(digits));
  const sign = r === 0 ? "" : v > 0 ? "+" : MINUS;
  return sign + r.toFixed(digits) + "%";
}

/** 1,240; in tight lanes over 100,000 becomes 148k. */
export function count(v: number, tight = false): string {
  if (tight && Math.abs(v) >= 100_000) return nf.format(Math.round(v / 1000)) + "k";
  return nf.format(Math.round(v));
}

/** ACS 5-year spans print as 2020–24; single years as 2024. */
export function span(year: number, years = 5): string {
  if (years <= 1) return String(year);
  const start = year - years + 1;
  return `${start}–${String(year).slice(2)}`;
}

export const signed = (v: number) => (v > 0 ? "+" : v < 0 ? MINUS : "") + nf.format(Math.abs(Math.round(v)));
