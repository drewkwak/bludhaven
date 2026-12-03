// Air and heat by place (usefulness Q42, Q43), from the environment set: the NYC Community Air
// Survey's annual means by community district, and DOHMH's Heat Vulnerability Index by ZIP. Pure.

import type { PaintInput } from "./answerMap";
import { m as msg } from "../paraglide/messages.js";

export interface EnvSet {
  measures: Record<string, readonly [name: string, kind: string, unit: string]>;
  air: Record<string, { cd?: Record<string, [number, number][]>; city?: Record<string, [number, number][]> }>;
  cd_names: Record<string, string>;
  nta_cd: Record<string, string>;
  hvi: Record<string, number>;
}
export interface AirRow { cd: string; name: string; v: number; ntas: string[] }

const last = (xs: readonly [number, number][] | undefined) => (xs?.length ? xs.reduce((a, b) => (b[0] > a[0] ? b : a)) : undefined);

/** Community districts by a pollutant's latest annual value, highest first, with their neighborhoods. */
export function airRank(set: EnvSet, key: string): { year: number; city: number | null; rows: AirRow[] } | null {
  const s = set.air[key];
  if (!s?.cd) return null;
  const byCd = new Map<string, string[]>();
  for (const [nta, cd] of Object.entries(set.nta_cd)) (byCd.get(cd) ?? byCd.set(cd, []).get(cd)!).push(nta);
  const rows: AirRow[] = [];
  let year = 0;
  for (const [cd, xs] of Object.entries(s.cd)) {
    const l = last(xs);
    if (!l) continue;
    year = Math.max(year, l[0]);
    rows.push({ cd, name: set.cd_names[cd] ?? `District ${cd}`, v: l[1], ntas: (byCd.get(cd) ?? []).sort() });
  }
  const city = last(Object.values(s.city ?? {})[0])?.[1] ?? null;
  return { year, city, rows: rows.filter((r) => r.v != null).sort((a, b) => b.v - a.v) };
}

const BORO_OF_ZIP: [RegExp, string][] = [[/^10[0-2]/, "Manhattan"], [/^103/, "Staten Island"], [/^104/, "Bronx"], [/^112/, "Brooklyn"], [/^11[0-6]/, "Queens"]];
export const boroughOfZip = (z: string) => BORO_OF_ZIP.find(([re]) => re.test(z))?.[1] ?? "NYC";

/** ZIPs at each Heat Vulnerability level (5 is most vulnerable), grouped by borough. */
export function heatGroups(set: EnvSet): { level: number; boroughs: [string, string[]][] }[] {
  const out = new Map<number, Map<string, string[]>>();
  for (const [z, h] of Object.entries(set.hvi)) {
    const b = boroughOfZip(z), m = out.get(h) ?? out.set(h, new Map()).get(h)!;
    (m.get(b) ?? m.set(b, []).get(b)!).push(z);
  }
  return [...out].sort((a, b) => b[0] - a[0]).map(([level, m]) => ({ level, boroughs: [...m].sort((a, b) => b[1].length - a[1].length).map(([b, zs]) => [b, zs.sort()] as [string, string[]]) }));
}

/** The map's reading of an environment answer (lib/answerPaint): heat risk by ZIP, or a pollutant's district value on each of its neighborhoods. */
export function envPaint(set: EnvSet, cat: string): PaintInput | null {
  if (cat === "hvi") {
    return Object.keys(set.hvi).length
      ? { kind: "areas", level: "zip", values: { ...set.hvi }, title: msg.app_env_hvi_title(), unit: msg.app_env_hvi_unit(), high: msg.app_env_hvi_high(), low: msg.app_env_hvi_low() }
      : null;
  }
  const key = set.air[cat] ? cat : "pm25";
  const r = airRank(set, key);
  if (!r?.rows.length) return null;
  const [name, , unit] = set.measures[key] ?? [key, "", ""];
  const values: Record<string, number> = {};
  for (const x of r.rows) for (const n of x.ntas) values[n] = x.v;
  return { kind: "areas", level: "nta", values, title: name.split(" (")[0]!, unit: msg.app_env_air_unit({ unit, year: String(r.year) }), high: msg.app_env_air_high(), low: msg.app_env_air_low(), digits: 1 };
}
