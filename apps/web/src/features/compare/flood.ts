// Flood risk for a lot in words: FEMA zone, DEP stormwater scenarios, and Hurricane Sandy surge.
import { m } from "../../paraglide/messages.js";

export interface Flood {
  fema: string | null;
  storm: (number | null)[] | null;
  sandy?: boolean | "part" | null;
}

type Sandy = Flood["sandy"];
const sandyLine = (s: Sandy) => (s === "part" ? m.side_flood_sandy_part() : m.side_flood_sandy_all());

export const femaRank = (z: string | null) => (z == null ? 3 : z === "0.2%" ? 2 : z.startsWith("V") ? 0 : 1);

export function femaText(z: string | null, sandy?: Sandy): { head: string; sub: string } {
  if (z == null && sandy === "part") return { head: m.side_flood_out_part(), sub: m.side_flood_out_part_sub({ sandy: sandyLine(sandy) }) };
  if (z == null) return { head: m.side_flood_out(), sub: sandy ? m.side_flood_out_sandy({ sandy: sandyLine(sandy) }) : m.side_flood_out_sub() };
  if (z === "0.2%") return { head: m.side_flood_500(), sub: sandy ? m.side_flood_500_sandy({ sandy: sandyLine(sandy) }) : m.side_flood_500_sub() };
  if (z.startsWith("V")) return { head: m.side_flood_coastal({ zone: z }), sub: m.side_flood_coastal_sub() };
  return { head: m.side_flood_100({ zone: z }), sub: m.side_flood_100_sub() };
}

export const STORMS = [m.side_flood_storm_0, m.side_flood_storm_1, m.side_flood_storm_2, m.side_flood_storm_3];
const DEPTH: Record<number, () => string> = { 1: m.side_flood_depth_1, 2: m.side_flood_depth_2, 3: m.side_flood_depth_3 };

export const stormRank = (st: (number | null)[] | null): number | null => {
  if (!st) return STORMS.length;
  for (let i = 0; i < st.length; i++) if (st[i] != null && st[i]! > 0) return i;
  return st.length && st[st.length - 1] != null ? STORMS.length : null;
};

export function stormText(st: (number | null)[] | null, sandy?: Sandy): { head: string; sub: string } {
  const i = stormRank(st);
  if (i == null) return { head: m.side_flood_unknown(), sub: m.side_flood_unknown_sub() };
  const unread = (st ?? []).some((c) => c == null);
  if (i >= STORMS.length && sandy === "part") return { head: m.side_flood_dry_center(), sub: m.side_flood_dry_center_sub() };
  if (i >= STORMS.length) {
    return {
      head: m.side_flood_dry(),
      sub: `${unread ? m.side_flood_dry_some() : m.side_flood_dry_all()} ${sandy ? m.side_flood_no_sea_sandy({ sandy: sandyLine(sandy) }) : m.side_flood_no_sea()}`,
    };
  }
  const worst = Math.max(...st!.map((c) => c ?? 0));
  const milder = st!.slice(0, i).some((c) => c == null);
  const depth = DEPTH[worst]?.() ?? m.side_flood_depth_any();
  return {
    head: m.side_flood_floods({ storm: STORMS[i]!() }),
    sub: milder ? m.side_flood_worst_milder({ depth, mildest: STORMS[0]!() }) : m.side_flood_worst({ depth }),
  };
}

export function floodLede(f: Flood): string {
  return [f.sandy ? sandyLine(f.sandy) : null, femaText(f.fema, f.sandy).head, stormText(f.storm, f.sandy).head].filter(Boolean).join(". ") + ".";
}

export function safer(a: Flood | null, b: Flood | null, rank: (f: Flood) => number | null): number | null {
  if (!a || !b) return null;
  const x = rank(a), y = rank(b);
  return x == null || y == null || x === y ? null : x > y ? 0 : 1;
}
export const femaOf = (f: Flood) => femaRank(f.fema);
export const stormOf = (f: Flood) => stormRank(f.storm);
