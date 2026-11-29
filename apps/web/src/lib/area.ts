// Land and park area per place (the `area` set): [land km², park km², park share 0–1], water left
// out. Densities per km² read from it ("most walkable": storefronts, subway entrances, trees per km²).

export interface AreaSet { v: number; fields: string[]; areas: Partial<Record<"tract" | "nta" | "zip" | "borough", Record<string, [number, number, number]>>> }

/** Below this a place is mostly park, airport or water's edge, and a density swings on a few records. */
export const MIN_KM2 = 0.25;

/** Each row's value per km² of land; places under MIN_KM2 or without an area drop out. */
export function perKm2(rows: readonly { id: string; v: number }[], areas: Record<string, [number, number, number]> | undefined) {
  const out: { id: string; v: number }[] = [];
  for (const r of rows) { const a = areas?.[r.id]; if (a && a[0] >= MIN_KM2) out.push({ id: r.id, v: r.v / a[0] }); }
  return out;
}
