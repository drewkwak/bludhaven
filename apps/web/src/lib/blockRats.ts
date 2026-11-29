// "Are there rats on this street?" (usefulness Q12): the Health Department's rodent inspections on
// every lot of a building's tax block, how many found rats, and when, nearest first. Pure: the panel
// loads the block file.
import { RODENT_ACTIVE, type Lot } from "@bludhaven/schema/building";
import { metres } from "./blockWork";

export interface RatRow { bbl: string; a: string | null; m: number | null; inspections: number; rats: number; lastRats: number; last: number }
export interface BlockRats { here?: RatRow; rows: RatRow[]; lots: number; inspected: number; withRats: number; from: number; to: number }

const within = (packed: number[] | undefined, from: number, to: number) => {
  let n = 0, last = -1;
  if (packed) for (let i = 0; i < packed.length; i += 2) if (packed[i]! >= from && packed[i]! <= to && packed[i + 1]! > 0) { n += packed[i + 1]!; last = Math.max(last, packed[i]!); }
  return { n, last };
};

/**
 * Rodent inspections (the "rodent" lane) and those that found rats (RODENT_ACTIVE results) in months
 * from..to on every lot of the block. Rows are the other inspected lots: those with rats first,
 * nearest first within each.
 */
export function blockRats(lots: Record<string, Lot>, bbl: string, from: number, to: number): BlockRats {
  const me = lots[bbl];
  const row = (k: string, l: Lot): RatRow => {
    const all = within(l.e.rodent, from, to);
    const active = RODENT_ACTIVE.map((key) => within(l.e[key], from, to));
    return { bbl: k, a: l.a, m: me && k !== bbl ? metres(me, l) : null, inspections: all.n, rats: active.reduce((s, x) => s + x.n, 0), lastRats: Math.max(-1, ...active.map((x) => x.last)), last: all.last };
  };
  const every = Object.entries(lots).map(([k, l]) => row(k, l)).filter((r) => r.inspections > 0 || r.rats > 0);
  const rows = every.filter((r) => r.bbl !== bbl).sort((x, y) => Number(y.rats > 0) - Number(x.rats > 0) || (x.m ?? Infinity) - (y.m ?? Infinity) || y.lastRats - x.lastRats);
  return { here: me ? row(bbl, me) : undefined, rows, lots: Object.keys(lots).length, inspected: every.length, withRats: every.filter((r) => r.rats > 0).length, from, to };
}
