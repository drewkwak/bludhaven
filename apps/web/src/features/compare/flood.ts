// Flood risk for a lot in words, from lotfacts: FEMA's flood zone at the lot's point and the city's
// stormwater flood maps (DEP), four rainfall scenarios from mildest to worst. Pure, so it is tested.
import { m } from "../../paraglide/messages.js";

export interface Flood {
  fema: string | null;
  /** DEP's category per scenario (0 = dry); null when none floods it. A null entry is a scenario this build couldn't read. */
  storm: (number | null)[] | null;
  /** Hurricane Sandy's 2012 surge reached the lot; null when this build doesn't know. */
  /** "part": the surge reached some of a many-building lot's buildings, not its point (lotfacts 2). */
  sandy?: boolean | "part" | null;
}

type Sandy = Flood["sandy"];
const sandyLine = (s: Sandy) => (s === "part" ? m.side_flood_sandy_part() : m.side_flood_sandy_all());

/** FEMA zones by risk tier, worst first: coastal 1% (V*), 1% (A*), 0.2%, then outside (3). Zones in one tier are alike. */
export const femaRank = (z: string | null) =>
  z == null ? 3 : z === "0.2%" ? 2 : z.startsWith("V") ? 0 : 1;

export function femaText(z: string | null, sandy?: Sandy): { head: string; sub: string } {
  // A lot the surge reached isn't "minimal hazard", whatever the map's line says (QA-207).
  // A campus is read at one point: the surge reaching some of its buildings says the point can miss
  // a zone too (Stuy Town's east side is in FEMA's zones while its center is not), so no "outside".
  if (z == null && sandy === "part")
    return { head: m.side_flood_out_part(), sub: m.side_flood_out_part_sub({ sandy: sandyLine(sandy) }) };
  if (z == null)
    return {
      head: m.side_flood_out(),
      sub: sandy ? m.side_flood_out_sandy({ sandy: sandyLine(sandy) }) : m.side_flood_out_sub(),
    };
  if (z === "0.2%")
    return {
      head: m.side_flood_500(),
      sub: sandy ? m.side_flood_500_sandy({ sandy: sandyLine(sandy) }) : m.side_flood_500_sub(),
    };
  if (z.startsWith("V"))
    return { head: m.side_flood_coastal({ zone: z }), sub: m.side_flood_coastal_sub() };
  return { head: m.side_flood_100({ zone: z }), sub: m.side_flood_100_sub() };
}

/** DEP's rainfall scenarios, mildest first, in words: "a moderate downpour today". */
export const STORMS = [m.side_flood_storm_0, m.side_flood_storm_1, m.side_flood_storm_2, m.side_flood_storm_3];
const DEPTH: Record<number, () => string> = { 1: m.side_flood_depth_1, 2: m.side_flood_depth_2, 3: m.side_flood_depth_3 };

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
    return { head: m.side_flood_unknown(), sub: m.side_flood_unknown_sub() };
  const unread = (st ?? []).some((c) => c == null);
  // Rain maps only: never "stays dry", which a lot Sandy's surge flooded (Stuy Town) is not (QA-207).
  // A campus the surge reached in part (Stuy Town): the rain maps were read at one point, so say so (QA-396).
  if (i >= STORMS.length && sandy === "part") return { head: m.side_flood_dry_center(), sub: m.side_flood_dry_center_sub() };
  if (i >= STORMS.length)
    return {
      head: m.side_flood_dry(),
      sub: `${unread ? m.side_flood_dry_some() : m.side_flood_dry_all()} ${sandy ? m.side_flood_no_sea_sandy({ sandy: sandyLine(sandy) }) : m.side_flood_no_sea()}`,
    };
  const worst = Math.max(...st!.map((c) => c ?? 0));
  const milder = st!.slice(0, i).some((c) => c == null);
  const depth = DEPTH[worst]?.() ?? m.side_flood_depth_any();
  return {
    head: m.side_flood_floods({ storm: STORMS[i]!() }),
    sub: milder ? m.side_flood_worst_milder({ depth, mildest: STORMS[0]!() }) : m.side_flood_worst({ depth }),
  };
}

/**
 * The answer's first line: Sandy first when the surge reached the lot, since neither map shows it and
 * it is what a renter most needs to know (e.g. Stuy Town), then each map's verdict.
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
