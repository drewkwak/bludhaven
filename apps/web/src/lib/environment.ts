// Air and heat by place (usefulness Q42, Q43), from the environment set: the NYC Community Air
// Survey's annual means by community district, and DOHMH's Heat Vulnerability Index by ZIP. Pure.

export interface EnvSet {
  measures: Record<string, readonly [name: string, kind: string, unit: string]>;
  air: Record<
    string,
    {
      cd?: Record<string, [number, number][]>;
      city?: Record<string, [number, number][]>;
    }
  >;
  cd_names: Record<string, string>;
  nta_cd: Record<string, string>;
  hvi: Record<string, number>;
}
export interface AirRow {
  cd: string;
  name: string;
  v: number;
  ntas: string[];
}

const last = (xs: readonly [number, number][] | undefined) =>
  xs?.length ? xs.reduce((a, b) => (b[0] > a[0] ? b : a)) : undefined;

/** Community districts by a pollutant's latest annual value, highest first, with their neighborhoods. */
export function airRank(
  set: EnvSet,
  key: string,
): { year: number; city: number | null; rows: AirRow[] } | null {
  const s = set.air[key];
  if (!s?.cd) return null;
  const byCd = new Map<string, string[]>();
  for (const [nta, cd] of Object.entries(set.nta_cd))
    (byCd.get(cd) ?? byCd.set(cd, []).get(cd)!).push(nta);
  const rows: AirRow[] = [];
  let year = 0;
  for (const [cd, xs] of Object.entries(s.cd)) {
    const l = last(xs);
    if (!l) continue;
    year = Math.max(year, l[0]);
    rows.push({
      cd,
      name: set.cd_names[cd] ?? `District ${cd}`,
      v: l[1],
      ntas: (byCd.get(cd) ?? []).sort(),
    });
  }
  const city = last(Object.values(s.city ?? {})[0])?.[1] ?? null;
  return {
    year,
    city,
    rows: rows.filter((r) => r.v != null).sort((a, b) => b.v - a.v),
  };
}

const BORO_OF_ZIP: [RegExp, string][] = [
  [/^10[0-2]/, "Manhattan"],
  [/^103/, "Staten Island"],
  [/^104/, "Bronx"],
  [/^112/, "Brooklyn"],
  [/^11[0-6]/, "Queens"],
];
export const boroughOfZip = (z: string) =>
  BORO_OF_ZIP.find(([re]) => re.test(z))?.[1] ?? "NYC";

/** ZIPs at each Heat Vulnerability level (5 is most vulnerable), grouped by borough. */
export function heatGroups(
  set: EnvSet,
): { level: number; boroughs: [string, string[]][] }[] {
  const out = new Map<number, Map<string, string[]>>();
  for (const [z, h] of Object.entries(set.hvi)) {
    const b = boroughOfZip(z),
      m = out.get(h) ?? out.set(h, new Map()).get(h)!;
    (m.get(b) ?? m.set(b, []).get(b)!).push(z);
  }
  return [...out]
    .sort((a, b) => b[0] - a[0])
    .map(([level, m]) => ({
      level,
      boroughs: [...m]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([b, zs]) => [b, zs.sort()] as [string, string[]]),
    }));
}
