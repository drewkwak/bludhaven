// "Is there construction planned next door?" (usefulness Q13): the lots on a building's tax block
// with DOB job filings (work planned) or permits issued (work cleared to start) in recent months, by
// how far each lot sits from the building. Pure: the panel loads the block file.
import { monthOf, type Lot } from "@bludhaven/schema/building";
import { monthName as fmtMonth } from "./format";
import { metres as distM } from "./geo";

export interface WorkRow { bbl: string; a: string | null; u: number | null; m: number | null; filings: number; permits: number; last: number }
export interface BlockWork { here?: WorkRow; rows: WorkRow[]; lots: number; from: number; to: number }

const sumFrom = (packed: number[] | undefined, from: number, to: number) => {
  let n = 0, last = -1;
  if (packed) for (let i = 0; i < packed.length; i += 2) if (packed[i]! >= from && packed[i]! <= to && packed[i + 1]! > 0) { n += packed[i + 1]!; last = Math.max(last, packed[i]!); }
  return { n, last };
};

/** Metres between two lot centres (equirectangular; a block is small enough). */
export function metres(a: Pick<Lot, "lon" | "lat">, b: Pick<Lot, "lon" | "lat">): number | null {
  if (a.lon == null || a.lat == null || b.lon == null || b.lat == null) return null;
  return distM(a.lat, a.lon, b.lat, b.lon);
}

/** Filings and permits in months from..to on every lot of the block, the building's own first, then nearest first. */
export function blockWork(lots: Record<string, Lot>, bbl: string, from: number, to: number): BlockWork {
  const me = lots[bbl];
  const row = (k: string, l: Lot): WorkRow => {
    const f = sumFrom(l.e.filings, from, to), p = sumFrom(l.e.permits, from, to);
    return { bbl: k, a: l.a, u: l.u, m: me ? metres(me, l) : null, filings: f.n, permits: p.n, last: Math.max(f.last, p.last) };
  };
  const rows = Object.entries(lots).filter(([k]) => k !== bbl).map(([k, l]) => row(k, l)).filter((r) => r.filings + r.permits > 0)
    .sort((x, y) => (x.m ?? Infinity) - (y.m ?? Infinity) || y.last - x.last);
  const here = me ? row(bbl, me) : undefined;
  return { here, rows, lots: Object.keys(lots).length, from, to };
}

export const monthName = (m: number) => { const { year, month } = monthOf(m); return fmtMonth(year, month); };
