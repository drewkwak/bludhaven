// After a sale (studies/building-sales-and-construction): a rent-stabilized building that sold in the
// last two years, the construction complaints since, and how often buildings like it lost stabilized
// apartments within two years. Read from the lot's own lanes; nothing is predicted about this building.
import type { Lot } from "@bludhaven/schema/building";
import { laneSum, unpack } from "@bludhaven/schema/building";
import { partialSale } from "./card";

/** Sales in two years past which a lot is sold an apartment at a time (a co-op's shares, a condo's units), not as a building. */
const UNIT_SALES = 3;

/**
 * Share of rent-stabilized buildings that lost some stabilized apartments within two years of a sale (sales 2019 to
 * 2022), leaving out buildings whose stabilized count is ever above their apartment count. With any construction
 * complaint the share is about 3 in 10; the bands by number of complaints (26 to 34%) are too small to tell apart.
 */
export const SALE_ODDS = { notSold: 0.094, none: 0.156, some: 0.297 } as const;

export interface SaleWatch {
  /** Month index of the latest sale. */
  sold: number;
  /** Months from the sale to the end of the data. */
  ago: number;
  /** Complaints in the construction categories since the sale; null when this build does not split them. */
  construction: number | null;
  /** All DOB complaints since the sale. */
  complaints: number;
  /** Stabilized units on the last bill before the sale year, and on the latest bill. */
  before: { year: number; units: number } | null;
  latest: { year: number; units: number };
  /** The share of similar buildings that lost stabilized apartments, for this building's complaint count. */
  odds: number;
}

export function saleWatch(lot: Lot, end: number, window = 24): SaleWatch | null {
  // A price far too low for the whole building is one apartment's share or a part interest, not a new
  // owner (2 Fifth Ave and Fordham Hill, co-ops, read "sold last month" from a share sale).
  const price = unpack(lot.e["sales.usd"]);
  const all = [...unpack(lot.e.sales)].filter(([m, n]) => n > 0 && m <= end && end - m < window);
  if (all.reduce((a, [, n]) => a + n, 0) > UNIT_SALES) return null;
  const sales = all.filter(([m]) => !partialSale(price.get(m) ?? null, lot.u)).map(([m]) => m);
  const sold = sales.length ? Math.max(...sales) : null;
  if (sold == null) return null;
  const rs = [...unpack(lot.rs)].map(([year, units]) => ({ year, units }));
  const saleYear = 2000 + Math.floor(sold / 12);
  const before = rs.filter((r) => r.year < saleYear).pop() ?? null;
  const latest = rs[rs.length - 1];
  if (!latest || Math.max(before?.units ?? 0, latest.units) <= 0) return null;
  const complaints = laneSum(lot.e.dobcomp, sold, end);
  const keys = Object.keys(lot.e).filter((k) => k.startsWith("dobcomp:"));
  // A build without the category split shows complaints but no categories; zero complaints is zero either way.
  const construction =
    keys.length || complaints === 0 ? keys.reduce((a, k) => a + laneSum(lot.e[k], sold, end), 0) : null;
  const odds = construction ? SALE_ODDS.some : SALE_ODDS.none;
  return { sold, ago: end - sold, construction, complaints, before, latest, odds };
}
