// Area statistics for the dossier, computed in the browser from the series cube: the typical tract
// (median of tract medians) for a place, its borough and the city, the spread of its tracts, and
// its rank among neighborhoods. "Typical tract" is said everywhere it is shown, because a median of
// medians is not the area's own median.
import { NO_VALUE, type Cube } from "@bludhaven/schema";
import type { Places } from "./data";
import type { Frame, Resolved } from "./view";

export const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
export const quantile = (xs: number[], p: number) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return s[lo]! + (s[Math.min(lo + 1, s.length - 1)]! - s[lo]!) * (i - lo);
};

export type FocusKind = "nta" | "borough";
export interface Focus {
  kind: FocusKind;
  /** One id, or several joined by "+" for a neighborhood split across NTAs. */
  id: string;
  ids: string[];
  name: string;
  borough: string;
  boroughId: string;
  bbox?: [number, number, number, number];
}

const BORO_FIPS: Record<string, string> = {
  Manhattan: "36061",
  Bronx: "36005",
  Brooklyn: "36047",
  Queens: "36081",
  "Staten Island": "36085",
};

export function parseFocus(
  f: string | undefined,
  places: Places | undefined,
): Focus | undefined {
  if (!f || !places) return undefined;
  const [kind, id] = f.split(":") as [string, string];
  const ids = id.split("+");
  const boxes =
    (
      places as Places & {
        bbox?: Record<string, [number, number, number, number]>;
      }
    ).bbox ?? {};
  const bs = ids
    .map((i) => boxes[`${kind}:${i}`])
    .filter((b): b is [number, number, number, number] => !!b);
  const bbox = bs.length
    ? ([
        Math.min(...bs.map((b) => b[0])),
        Math.min(...bs.map((b) => b[1])),
        Math.max(...bs.map((b) => b[2])),
        Math.max(...bs.map((b) => b[3])),
      ] as [number, number, number, number])
    : undefined;
  if (kind === "nta" && ids.every((i) => places.nta[i])) {
    const names = ids.map((i) => places.nta[i]![0]);
    const name =
      names.length > 1 ? names[0]!.replace(/\s*\(.*\)$/, "") : names[0]!;
    const borough = places.nta[ids[0]!]![1];
    return {
      kind,
      id,
      ids,
      name,
      borough,
      boroughId: BORO_FIPS[borough] ?? "",
      bbox,
    };
  }
  if (kind === "borough" && places.borough[id])
    return {
      kind,
      id,
      ids,
      name: places.borough[id]![0],
      borough: places.borough[id]![0],
      boroughId: id,
      bbox,
    };
  return undefined;
}

/** Tract ids inside a focus. */
export function tractsIn(
  focus: { kind: FocusKind; id: string },
  places: Places,
): Set<string> {
  const out = new Set<string>();
  const ids = new Set(focus.id.split("+"));
  for (const [tid, t] of Object.entries(places.tract)) {
    if (focus.kind === "nta" ? ids.has(t[1]) : BORO_FIPS[t[2]] === focus.id)
      out.add(tid);
  }
  return out;
}

export interface Trend {
  years: number[];
  area: (number | null)[];
  borough: (number | null)[];
  city: (number | null)[];
  /** The area's 25th and 75th percentile tract, for the band. */
  lo: (number | null)[];
  hi: (number | null)[];
}

/** The typical tract's rent each year for the area, its borough and the city. */
export function trend(
  series: Cube,
  ids: string[],
  area: Set<string>,
  boroughId: string,
): Trend {
  const years = series.years.map((y) => y.year);
  const out: Trend = { years, area: [], borough: [], city: [], lo: [], hi: [] };
  for (const y of series.years) {
    const a: number[] = [],
      b: number[] = [],
      c: number[] = [];
    for (let i = 0; i < ids.length; i++) {
      const v = y.value[i]!;
      if (v === NO_VALUE) continue;
      const id = ids[i]!;
      c.push(v);
      if (id.startsWith(boroughId)) b.push(v);
      if (area.has(id)) a.push(v);
    }
    out.area.push(median(a));
    out.borough.push(median(b));
    out.city.push(median(c));
    out.lo.push(a.length >= 4 ? quantile(a, 0.25) : null);
    out.hi.push(a.length >= 4 ? quantile(a, 0.75) : null);
  }
  return out;
}

/** The metric the lens shows, per tract, from the current frame. */
export const metricOf = (r: Resolved, fr: Frame, i: number) =>
  r.lens === "change" ? fr.areas[i]!.change : fr.areas[i]!.value;

export interface Rank {
  rank: number;
  of: number;
  rows: { id: string; name: string; v: number; n: number }[];
}

/** Neighborhoods ranked by their typical tract on the current lens (3 or more tracts with values). */
export function rankNtas(
  r: Resolved,
  fr: Frame,
  places: Places,
  focusId: string | undefined,
): Rank | undefined {
  const by = new Map<string, number[]>();
  fr.ids.forEach((id, i) => {
    const v = metricOf(r, fr, i);
    const nta = places.tract[id]?.[1];
    if (v == null || !nta) return;
    (by.get(nta) ?? by.set(nta, []).get(nta)!).push(v);
  });
  const rows = [...by.entries()]
    .filter(([, vs]) => vs.length >= 3)
    .map(([id, vs]) => ({
      id,
      name: places.nta[id]?.[0] ?? id,
      v: median(vs)!,
      n: vs.length,
    }));
  rows.sort((a, b) => b.v - a.v);
  const rank = focusId ? rows.findIndex((x) => x.id === focusId) + 1 : 0;
  return { rank, of: rows.length, rows };
}
