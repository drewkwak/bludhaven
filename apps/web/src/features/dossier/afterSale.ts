// Post-sale watch on rent-stabilized buildings (studies/building-sales-and-construction).
import { laneSum, unpack, type Lot } from "@bludhaven/schema/building";
import { partialSale } from "./card";

const UNIT_SALES = 3;
export const SALE_ODDS = { notSold: 0.094, none: 0.156, some: 0.297 } as const;

export interface SaleWatch {
  sold: number; ago: number; construction: number | null; complaints: number;
  before: { year: number; units: number } | null; latest: { year: number; units: number }; odds: number;
}

export function saleWatch(lot: Lot, end: number, window = 24): SaleWatch | null {
  const price = unpack(lot.e["sales.usd"]);
  const all = [...unpack(lot.e.sales)].filter(([m, n]) => n > 0 && m <= end && end - m < window);
  if (all.reduce((a, [, n]) => a + n, 0) > UNIT_SALES) return null;
  const sales = all.filter(([m]) => !partialSale(price.get(m) ?? null, lot.u)).map(([m]) => m);
  if (!sales.length) return null;
  const sold = Math.max(...sales);
  const rs = [...unpack(lot.rs)].map(([year, units]) => ({ year, units }));
  const saleYear = 2000 + Math.floor(sold / 12);
  const before = rs.filter((r) => r.year < saleYear).pop() ?? null;
  const latest = rs.at(-1);
  if (!latest || Math.max(before?.units ?? 0, latest.units) <= 0) return null;
  const complaints = laneSum(lot.e.dobcomp, sold, end);
  const keys = Object.keys(lot.e).filter((k) => k.startsWith("dobcomp:"));
  const construction = keys.length || complaints === 0 ? keys.reduce((a, k) => a + laneSum(lot.e[k], sold, end), 0) : null;
  return { sold, ago: end - sold, construction, complaints, before, latest, odds: construction ? SALE_ODDS.some : SALE_ODDS.none };
}
