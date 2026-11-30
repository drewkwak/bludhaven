// Flood risk for a lot in words, from lotfacts: FEMA's flood zone at the lot's point and the city's
// stormwater flood maps (DEP), four rainfall scenarios from mildest to worst. Pure, so it is tested.

export interface Flood {
  fema: string | null;
  /** DEP's category per scenario (0 = dry); null when none floods it. A null entry is a scenario this build couldn't read. */
  storm: (number | null)[] | null;
  /** Hurricane Sandy's 2012 surge reached the lot; null when this build doesn't know. */
  /** "part": the surge reached some of a many-building lot's buildings, not its point (lotfacts 2). */
  sandy?: boolean | "part" | null;
}

const SANDY_ALL = "Hurricane Sandy's storm surge reached this lot in 2012";
const SANDY_PART = "Hurricane Sandy's storm surge reached some of its buildings in 2012";
type Sandy = Flood["sandy"];
const sandyLine = (s: Sandy) => (s === "part" ? SANDY_PART : SANDY_ALL);

/** FEMA zones by risk tier, worst first: coastal 1% (V*), 1% (A*), 0.2%, then outside (3). Zones in one tier are alike. */
export const femaRank = (z: string | null) =>
  z == null ? 3 : z === "0.2%" ? 2 : z.startsWith("V") ? 0 : 1;

export function femaText(z: string | null, sandy?: Sandy): { head: string; sub: string } {
  // A lot the surge reached isn't "minimal hazard", whatever the map's line says (QA-207).
  if (z == null)
    return {
      head: "Outside FEMA's flood zones",
      sub: sandy ? `Minimal hazard on FEMA's map, but ${sandyLine(sandy)}` : "Minimal flood hazard on FEMA's map",
    };
  if (z === "0.2%")
    return {
      head: "500-year floodplain",
      sub: `0.2% chance of flooding in any year; no flood insurance requirement${sandy ? `. ${sandyLine(sandy)}` : ""}`,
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
 * The mildest known scenario that floods the lot, 0..3, or 4 when none does. Lower is worse. DEP's
 * scenarios nest (rain that floods a street in a milder storm floods it in a worse one), so a map
 * this build couldn't read is skipped: a flood in a worse scenario is still a flood, and a lot dry in
 * the worst known one is dry in the milder ones. Null when the worst scenario after the last dry one
 * is unread, or none was read: the answer isn't known.
 */
export const stormRank = (st: (number | null)[] | null): number | null => {
  if (!st) return STORMS.length;
  for (let i = 0; i < st.length; i++) if (st[i] != null && st[i]! > 0) return i;
  return st.length && st[st.length - 1] != null ? STORMS.length : null;
};

export function stormText(st: (number | null)[] | null, sandy?: Sandy): { head: string; sub: string } {
  const i = stormRank(st);
  if (i == null)
    return {
      head: "Not known",
      sub: "Part of the city's stormwater flood maps couldn't be read in this build, so this is left blank rather than called dry",
    };
  const unread = (st ?? []).some((c) => c == null);
  // Rain maps only: never "stays dry", which a lot Sandy's surge flooded (Stuy Town) is not (QA-207).
  if (i >= STORMS.length)
    return {
      head: "No rain flooding on the city's maps",
      sub: `${unread ? "In every rainfall scenario the city's maps cover here" : "In all four of the city's rainfall scenarios"}, up to an extreme downpour with 2080 sea levels. ${sandy ? `These maps leave out the sea: ${sandyLine(sandy)}.` : "These maps leave out flooding from the sea."}`,
    };
  const worst = Math.max(...st!.map((c) => c ?? 0));
  const milder = st!.slice(0, i).some((c) => c == null);
  return {
    head: `Floods in ${STORMS[i]}`,
    sub: `Up to ${DEPTH[worst] ?? "flooding"} in the worst scenario${milder ? `; the map for ${STORMS[0]} couldn't be read, so it may flood in milder rain too` : ""}`,
  };
}

/**
 * The answer's first line: Sandy first when the surge reached the lot, since neither map shows it and
 * it is what a renter most needs to know (Karen round 28, Stuy Town), then each map's verdict.
 */
export function floodLede(f: Flood): string {
  return [f.sandy ? sandyLine(f.sandy) : null, femaText(f.fema, f.sandy).head, stormText(f.storm, f.sandy).head].filter(Boolean).join(". ") + ".";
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
