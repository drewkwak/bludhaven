// "Which neighborhoods are gentrifying?" (usefulness Q20): a stated composite, never a black box.
// A neighborhood counts when it started below the city's typical rent and has since outpaced most
// neighborhoods on what the public data can show of the change: real rent rise, new building and
// sale prices. Each part is a percentile among all neighborhoods; the score is their mean, and every
// part stays beside the order. The census's income and education change are not in it yet.

export interface GentrifyIn {
  id: string;
  /** Typical tract's rent at the start (today's dollars) and its real change, percent. */
  start: number;
  rent: number;
  /** New-building jobs filed per 1,000 homes over the window. */
  build: number | null;
  /** Change in the median sale price, percent. */
  price: number | null;
}
export interface GentrifyRow extends GentrifyIn {
  score: number;
  pcts: [rent: number, build: number | null, price: number | null];
}

/** Mid-rank percentile 0..100 of each id's value among all values. */
function pcts(xs: readonly { id: string; v: number }[]): Map<string, number> {
  const s = [...xs].sort((a, b) => a.v - b.v),
    out = new Map<string, number>();
  for (let i = 0; i < s.length;) {
    let j = i;
    while (j + 1 < s.length && s[j + 1]!.v === s[i]!.v) j++;
    for (let k = i; k <= j; k++)
      out.set(
        s[k]!.id,
        s.length > 1 ? Math.round(((i + j) / 2 / (s.length - 1)) * 100) : 50,
      );
    i = j + 1;
  }
  return out;
}

export const medianOf = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b),
    n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2) : NaN;
};

/**
 * Neighborhoods that started at or below the median starting rent, by the mean percentile of their
 * parts (a missing part is left out of that neighborhood's mean, never counted as zero), highest
 * first. `cityStart` is the median start among all, for the answer to state.
 */
export function gentrifying(xs: readonly GentrifyIn[]) {
  const cityStart = medianOf(xs.map((x) => x.start));
  const pr = pcts(xs.map((x) => ({ id: x.id, v: x.rent })));
  const pb = pcts(
    xs.flatMap((x) => (x.build == null ? [] : [{ id: x.id, v: x.build }])),
  );
  const pp = pcts(
    xs.flatMap((x) => (x.price == null ? [] : [{ id: x.id, v: x.price }])),
  );
  const rows: GentrifyRow[] = xs
    .filter((x) => x.start <= cityStart)
    .map((x) => {
      const p: GentrifyRow["pcts"] = [
        pr.get(x.id)!,
        pb.get(x.id) ?? null,
        pp.get(x.id) ?? null,
      ];
      const have = p.filter((v): v is number => v != null);
      return {
        ...x,
        pcts: p,
        score: Math.round(have.reduce((a, b) => a + b, 0) / have.length),
      };
    });
  return {
    rows: rows.sort(
      (a, b) =>
        b.score - a.score || b.rent - a.rent || a.id.localeCompare(b.id),
    ),
    cityStart,
    considered: xs.length,
  };
}

/** Each neighborhood's typical tract: the median of its tracts' values. */
export function typicalBy(
  tracts: readonly { nta: string; v: number }[],
): Map<string, number> {
  const g = new Map<string, number[]>();
  for (const t of tracts)
    (g.get(t.nta) ?? g.set(t.nta, []).get(t.nta)!).push(t.v);
  return new Map([...g].map(([k, v]) => [k, medianOf(v)]));
}
