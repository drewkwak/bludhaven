// Flood risk for a lot in words, from lotfacts: FEMA's flood zone at the lot's point and the city's
// stormwater flood maps (DEP), four rainfall scenarios from mildest to worst. Pure, so it is tested.

export interface Flood {
  fema: string | null;
  /** One value per scenario; null where that scenario's map couldn't be read (unknown, not dry). */
  storm: (number | null)[] | null;
}

/** FEMA zones by risk tier, worst first: coastal 1% (V*), 1% (A*), 0.2%, then outside (3). Zones in one tier are alike. */
export const femaRank = (z: string | null) =>
  z == null ? 3 : z === "0.2%" ? 2 : z.startsWith("V") ? 0 : 1;

export function femaText(z: string | null): { head: string; sub: string } {
  if (z == null)
    return {
      head: "Outside FEMA's flood zones",
      sub: "Minimal flood hazard on FEMA's map",
    };
  if (z === "0.2%")
    return {
      head: "500-year floodplain",
      sub: "0.2% chance of flooding in any year; no flood insurance requirement",
    };
  if (z.startsWith("V"))
    return {
      head: `Coastal high-hazard zone (${z})`,
      sub: "1% chance of flooding in any year, with storm waves; insurance required with a federally backed mortgage",
    };
  return {
    head: `100-year floodplain (${z})`,
    sub: "1% chance of flooding in any year; insurance required with a federally backed mortgage",
  };
}

export const STORMS = [
  "a limited downpour today",
  "a moderate downpour today",
  "a moderate downpour with 2050 sea levels",
  "an extreme downpour with 2080 sea levels",
];
const DEPTH: Record<number, string> = {
  1: "4 in to 1 ft of water",
  2: "more than 1 ft of water",
  3: "high-tide flooding",
};

/**
 * The mildest scenario that floods the lot, 0..3, or 4 when none does. Lower is worse.
 * null when a scenario the answer depends on couldn't be read: a missing map is not "dry".
 */
export const stormRank = (st: (number | null)[] | null): number | null => {
  const i = st ? st.findIndex((c) => c != null && c > 0) : -1;
  const end = i < 0 ? (st?.length ?? 0) : i;
  if (st?.slice(0, end).some((c) => c == null)) return null;
  return i < 0 ? STORMS.length : i;
};

export function stormText(st: (number | null)[] | null): {
  head: string;
  sub: string;
} {
  const i = stormRank(st);
  if (i == null)
    return {
      head: "Not known",
      sub: "The city's stormwater flood maps couldn't be read in this update, so this isn't a sign it stays dry",
    };
  if (i >= STORMS.length)
    return {
      head: "Stays dry",
      sub: "in all four of the city's rainfall scenarios, up to an extreme downpour with 2080 sea levels",
    };
  const worst = Math.max(...st!.map((c) => c ?? 0));
  return {
    head: `Floods in ${STORMS[i]}`,
    sub: `Up to ${DEPTH[worst] ?? "flooding"} in the worst scenario`,
  };
}

/** The lot's storm values with unread scenarios as null, so a missing map reads as unknown, not dry. */
export function stormRow(
  scenarios: readonly (readonly [string, string])[] | undefined,
  missingKeys: readonly string[] | undefined,
  v: unknown,
): (number | null)[] | null {
  const missing = new Set(missingKeys ?? []);
  const keys = scenarios?.map((s) => s[0]) ?? [];
  if (!missing.size) return Array.isArray(v) ? (v as number[]) : null;
  const base = Array.isArray(v) ? (v as number[]) : keys.map(() => 0);
  return keys.length
    ? keys.map((k, i) => (missing.has(k) ? null : (base[i] ?? 0)))
    : null;
}

/** Which of two lots is safer on a ranking (higher rank is safer); null when equal or unknown. */
export function safer(
  a: Flood | null,
  b: Flood | null,
  rank: (f: Flood) => number | null,
): number | null {
  if (!a || !b) return null;
  const x = rank(a),
    y = rank(b);
  if (x == null || y == null) return null;
  return x === y ? null : x > y ? 0 : 1;
}
export const femaOf = (f: Flood) => femaRank(f.fema);
export const stormOf = (f: Flood) => stormRank(f.storm);
