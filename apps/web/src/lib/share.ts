// A share of a category (usefulness Q35, "where are street trees dying?"): for any dataset with
// categories, the part of each place's count that falls in some of them, ranked. Places with fewer
// than `min` in all are left out, since a share of a handful swings on one record.
import { rankTop } from "./rank";

export interface ShareRow {
  id: string;
  share: number;
  n: number;
  total: number;
}

/** Each place's share, highest first (or lowest), ties at the cut kept whole. */
export function shareRows(
  ids: readonly string[],
  total: readonly (number | null)[],
  parts: readonly (readonly (number | null)[])[],
  min: number,
  dir: "top" | "bottom" = "top",
): ShareRow[] {
  const rows: (ShareRow & { v: number })[] = [];
  ids.forEach((id, i) => {
    const t = total[i];
    if (t == null || t < min) return;
    const n = parts.reduce((a, p) => a + (p[i] ?? 0), 0);
    rows.push({ id, share: n / t, n, total: t, v: n / t });
  });
  return rankTop(rows, dir, rows.length).rows.map(
    ({ id, share, n, total }) => ({ id, share, n, total }),
  );
}

/** Words for a share the catalog can't name from its labels alone. Keyed `dataset:cat,cat`. */
export const SHARE_WORDS: Record<
  string,
  { what: string; part: string; note?: string }
> = {
  "trees:poor,unknown": {
    what: "street trees",
    part: "in poor health or dead",
    note: "The 2015 street tree census leaves health blank for dead trees and stumps, so those count as dead here. It is the last full census; trees planted or lost since are not in it.",
  },
  "trees:poor": { what: "street trees", part: "in poor health" },
  "trees:good": {
    what: "street trees",
    part: "in good health",
    note: "The 2015 street tree census is the last full census; trees planted or lost since are not in it.",
  },
};

export const shareKey = (dataset: string, cats: readonly string[]) =>
  `${dataset}:${cats.join(",")}`;
export const pct = (v: number) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
