// Pure helpers for compare extras: Worth-knowing selection, district rent, and nearby schools.
import type { Preset } from "@bludhaven/catalog";
import type { DistrictRent } from "../place/pumsRent";
import { STANDOUT_BAR, STANDOUT_SHOWN, type Standout } from "@bludhaven/schema";

export const worthSkip = (preset: Preset): Set<string> =>
  new Set(preset.groups.flatMap((g) => g.measures.flatMap((d) => [
    ...(d.dataset ? [d.cat ? `${d.dataset}.${d.cat}` : d.dataset] : []),
    ...(d.lane ? [d.lane, d.lane.split(":")[0]!] : []),
  ])));

export const isNegative = (s: Pick<Standout, "polarity" | "dir">) =>
  (s.polarity === "worse" && s.dir === 1) || (s.polarity === "better" && s.dir === -1);

const shown = (m: string, skip: ReadonlySet<string>) =>
  skip.has(m) || skip.has(m.split(".")[0]!) || skip.has(m.split(":")[0]!);

export type WorthScope = "building" | "tract" | "nta";
export interface WorthPick { s: Standout; scope: WorthScope }

export function pickWorth(cands: WorthPick[], skip: ReadonlySet<string>, k = STANDOUT_SHOWN): WorthPick[] {
  const ok = cands.filter((c) => c.s.score >= STANDOUT_BAR && !shown(c.s.m, skip)).sort((a, b) => b.s.score - a.s.score);
  const seen = new Set<string>();
  const one = ok.filter((c) => (seen.has(c.s.m) ? false : (seen.add(c.s.m), true)));
  const top = one.slice(0, k);
  const neg = one.find((c) => isNegative(c.s));
  if (neg && !top.includes(neg)) top.splice(top.length - 1, 1, neg);
  return top;
}

export interface District { v: number; m: number | null; recent: boolean; city: number | null; year: number; puma: string }

export function districtOf(d: DistrictRent | null): District | null {
  const c = d ? (d.here.recent ?? d.here.all) : null;
  if (!d || !c || c[0] == null) return null;
  const recent = !!d.here.recent;
  return { v: c[0], m: c[1], recent, city: (recent ? d.city.recent : d.city.all)?.[0] ?? null, year: d.year, puma: d.puma };
}

export const periodYear = (period: string) => Number(period.match(/(\d{4})\D*$/)?.[1] ?? 0) || 9999;

export type SchoolRow = [string, string, number, number | null, number | null, Record<string, [number | null, number | null, number | null]>];

export const ZONE_TYPES: Record<"es" | "ms" | "hs", ReadonlySet<string>> = {
  es: new Set(["EMS", "EC"]), ms: new Set(["EMS"]), hs: new Set(["HS", "HST"]),
};

export function metersApart(a: [number, number], b: [number, number]): number {
  const k = Math.PI / 180;
  const x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k);
  const y = (b[1] - a[1]) * k;
  return Math.round(Math.hypot(x, y) * 6371008.8);
}

export function nearestSchools(
  schools: Record<string, SchoolRow>,
  at: [number, number],
  level: "es" | "ms" | "hs",
  exclude: ReadonlySet<string>,
  k = 3,
  max = 2000,
): { dbn: string; m: number }[] {
  const types = ZONE_TYPES[level], out: { dbn: string; m: number }[] = [];
  for (const [dbn, r] of Object.entries(schools)) {
    if (exclude.has(dbn) || !types.has(r[1]) || r[3] == null || r[4] == null) continue;
    const m = metersApart(at, [r[3], r[4]]);
    if (m <= max) out.push({ dbn, m });
  }
  return out.sort((a, b) => a.m - b.m || (a.dbn < b.dbn ? -1 : 1)).slice(0, k);
}
