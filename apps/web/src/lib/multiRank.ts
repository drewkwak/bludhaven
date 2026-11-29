// A rank over several measures (ADR 0015, `rank` with 2 to 4 measures): each place's rate per 1,000
// becomes a percentile among the places that have every measure, and places are ordered by the mean
// of those percentiles. Each measure stays visible beside the order, so one bad number can't hide.

export interface Series {
  key: string;
  rows: readonly { id: string; v: number }[];
}
export interface MultiRow {
  id: string;
  score: number;
  vals: number[];
  pcts: number[];
}

/** Mid-rank percentiles 0..100 of each value among `all` (ties share their middle rank). */
function pctMap(
  rows: readonly { id: string; v: number }[],
  keep: Set<string>,
): Map<string, number> {
  const xs = rows.filter((r) => keep.has(r.id)).sort((a, b) => a.v - b.v);
  const out = new Map<string, number>();
  for (let i = 0; i < xs.length;) {
    let j = i;
    while (j + 1 < xs.length && xs[j + 1]!.v === xs[i]!.v) j++;
    const p = xs.length > 1 ? ((i + j) / 2 / (xs.length - 1)) * 100 : 50;
    for (let k = i; k <= j; k++) out.set(xs[k]!.id, p);
    i = j + 1;
  }
  return out;
}

/**
 * Places with every measure, ordered by mean percentile: lowest first for "safest" (`dir: "low"`),
 * highest first for "most dangerous". Scores and percentiles are rounded to whole points.
 */
export function multiRank(
  series: readonly Series[],
  dir: "low" | "high",
): MultiRow[] {
  if (!series.length) return [];
  const has = series.map((s) => new Map(s.rows.map((r) => [r.id, r.v])));
  const keep = new Set(
    [...has[0]!.keys()].filter((id) => has.every((m) => m.has(id))),
  );
  const pcts = series.map((s) => pctMap(s.rows, keep));
  const rows = [...keep].map((id): MultiRow => {
    const ps = pcts.map((m) => m.get(id)!);
    return {
      id,
      score: Math.round(ps.reduce((a, b) => a + b, 0) / ps.length),
      vals: has.map((m) => m.get(id)!),
      pcts: ps.map(Math.round),
    };
  });
  return rows.sort(
    (a, b) =>
      (dir === "low" ? a.score - b.score : b.score - a.score) ||
      a.id.localeCompare(b.id),
  );
}
