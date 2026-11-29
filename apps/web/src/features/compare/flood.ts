// Flood risk for a lot in words, from lotfacts: FEMA's flood zone at the lot's point and the city's
// stormwater flood maps (DEP), four rainfall scenarios from mildest to worst. Pure, so it is tested.

export interface Flood {
  fema: string | null;
  /** DEP's category per scenario (0 = dry); null when none floods it. A null entry is a scenario this build couldn't read. */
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
 * The mildest scenario that floods the lot, 0..3, or 4 when none does. Lower is worse. Null when a
 * scenario milder than the first known flooding one couldn't be read: the answer isn't known.
 */
export const stormRank = (st: (number | null)[] | null): number | null => {
  if (!st) return STORMS.length;
  for (let i = 0; i < st.length; i++) {
    if (st[i] == null) return null;
    if (st[i]! > 0) return i;
  }
  return STORMS.length;
};

export function stormText(st: (number | null)[] | null): { head: string; sub: string } {
  const i = stormRank(st);
  if (i == null)
    return {
      head: "Not known",
      sub: "The city's stormwater flood maps couldn't be read in this build, so this is left blank rather than called dry",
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

/** Which of two lots is safer on a ranking (higher rank is safer); null when equal or unknown. */
export function safer(
  a: Flood | null,
  b: Flood | null,
  rank: (f: Flood) => number | null,
): number | null {
  if (!a || !b) return null;
  const x = rank(a),
    y = rank(b);
  return x == null || y == null || x === y ? null : x > y ? 0 : 1;
}
export const femaOf = (f: Flood) => femaRank(f.fema);
export const stormOf = (f: Flood) => stormRank(f.storm);
