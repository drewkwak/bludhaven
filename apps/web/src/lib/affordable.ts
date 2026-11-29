// "Cheapest neighborhoods near Midtown with low crime" (usefulness Q17): neighborhoods by median
// rent, kept to those within reach of a named place and with felonies per resident below the
// city's typical neighborhood. Pure: the panel loads the rent cube, the crime counts and the ACS.

export interface AffordIn { id: string; rent: number; capped: boolean; x: number; y: number; borough: string }
export interface AffordRow extends AffordIn { crime: number; crimePct: number; km: number | null; min: number | null }

/** Great-circle distance in km between two [lon, lat] points. */
export function km([x1, y1]: readonly [number, number], [x2, y2]: readonly [number, number]) {
  const r = Math.PI / 180, dLat = (y2 - y1) * r, dLon = (x2 - x1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** "within 3 miles", "within 5 km", else undefined. */
export function radiusKm(q: string): number | undefined {
  const m = /\bwithin (\d+(?:\.\d+)?)\s*(mi(?:les?)?|km|kilometers?)\b/i.exec(q);
  return m ? Number(m[1]) * (m[2]!.toLowerCase().startsWith("mi") ? 1.609 : 1) : undefined;
}

/** Median of a list (the middle value, or the mean of the two middle ones). */
export const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b), n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2) : NaN;
};

/**
 * Cheapest first among places with both numbers, within `radius` km of `near` when given (or, when
 * `minutes` holds each place's travel time, within `within` minutes of it instead), in
 * `borough` when given, and with crime per resident at or below the median of all places when `safe`.
 * Rent capped at the survey's top code is never "cheap", so capped places sort last.
 */
export function affordable(rent: readonly AffordIn[], crime: ReadonlyMap<string, number>, o: { near?: [number, number]; radius?: number; minutes?: ReadonlyMap<string, number>; within?: number; borough?: string; safe?: boolean }) {
  const all = rent.filter((r) => crime.has(r.id));
  const crimes = all.map((r) => crime.get(r.id)!).sort((a, b) => a - b);
  const mid = median(crimes);
  const pctOf = (v: number) => Math.round((crimes.filter((c) => c < v).length + crimes.filter((c) => c === v).length / 2) / crimes.length * 100);
  const rows: AffordRow[] = all.map((r) => ({ ...r, crime: crime.get(r.id)!, crimePct: pctOf(crime.get(r.id)!), km: o.near ? km(o.near, [r.x, r.y]) : null, min: o.minutes?.get(r.id) ?? null }))
    .filter((r) => (o.minutes && o.within != null ? r.min != null && r.min <= o.within : o.near && o.radius ? r.km! <= o.radius : true) && (o.borough ? r.borough === o.borough : true) && (o.safe ? r.crime <= mid : true));
  return { rows: rows.sort((a, b) => Number(a.capped) - Number(b.capped) || a.rent - b.rent || a.id.localeCompare(b.id)), cityCrime: mid, considered: all.length };
}
