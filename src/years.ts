export const FIRST_YEAR = 2010;
export const LAST_YEAR = 2024;
export const YEARS = Array.from(
  { length: LAST_YEAR - FIRST_YEAR + 1 },
  (_, i) => FIRST_YEAR + i,
);

export function clampYear(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n)) return LAST_YEAR;
  return Math.min(LAST_YEAR, Math.max(FIRST_YEAR, n));
}

export function posterSrc(year: number, width: 720 | 1440): string {
  return `/posters/${year}-${width}.avif`;
}
