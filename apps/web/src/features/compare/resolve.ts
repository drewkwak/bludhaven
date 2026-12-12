// Pure compare arithmetic: rates per 1,000, binomial gap significance, and verdict phrasing.
import type { MeasureMeta } from "@bludhaven/schema";
import { count } from "@bludhaven/schema/format";
import type { AreaGrain as Grain } from "./grammar";

type Polarity = MeasureMeta["polarity"];
export type Denom = "homes" | "residents";

export interface Cell {
  v: number | null;
  per: number | null;
  base: number | null;
  denom: Denom | null;
  grain: Grain;
  via: boolean;
  area: { kind: Grain; id: string; name: string };
  window: string;
  typical: number | null;
  pctile: number | null;
  href: string | null;
  months?: number[];
  busy?: number | null;
}

export const perThousand = (v: number | null, base: number | null) =>
  v == null || !base || base <= 0 ? null : (v / base) * 1000;

export type Verdict =
  | { kind: "same-area" }
  | { kind: "none" }
  | { kind: "few"; n: number }
  | { kind: "even" }
  | { kind: "apart"; hi: number; lo: number; times: number };

export function compareCounts(a: number, ea: number | null, b: number, eb: number | null): Verdict {
  const n = a + b;
  if (n === 0) return { kind: "none" };
  if (n < 10) return { kind: "few", n };
  const xa = ea && eb ? ea : 1, xb = ea && eb ? eb : 1;
  const p = xa / (xa + xb);
  if (Math.abs((a - n * p) / Math.sqrt(n * p * (1 - p))) < 1.96) return { kind: "even" };
  const ra = a / xa, rb = b / xb;
  const [hi, lo] = ra > rb ? [0, 1] : [1, 0];
  const big = Math.max(ra, rb), small = Math.min(ra, rb);
  return { kind: "apart", hi, lo, times: small > 0 ? big / small : Infinity };
}

export function better(v: Verdict, polarity: Polarity): number | null {
  return v.kind !== "apart" || polarity === "neutral" ? null : polarity === "worse" ? v.lo : v.hi;
}

export function rowVerdict(cells: readonly (Cell | null)[]): Verdict | null {
  const [a, b] = cells;
  if (cells.length !== 2 || !a || !b || a.v == null || b.v == null) return null;
  if (a.area.kind === b.area.kind && a.area.id === b.area.id) return { kind: "same-area" };
  if ((a.grain === "lot") !== (b.grain === "lot") || !a.denom || a.denom !== b.denom || !a.base || !b.base) return null;
  return compareCounts(a.v, a.base, b.v, b.base);
}

export function timesText(times: number) {
  if (!Number.isFinite(times)) return "some, against none";
  if (times >= 1.95) return `${times >= 10 ? Math.round(times) : times.toFixed(1).replace(/\.0$/, "")} times as many`;
  return `${Math.round((times - 1) * 100)}% more`;
}

export function gapSentence(
  es: { title: string }[],
  r: { def: { label: string }; cells: (Cell | null)[] },
  vd: Extract<Verdict, { kind: "apart" }>,
) {
  const what = /^[A-Z0-9]{2,}/.test(r.def.label) ? r.def.label : r.def.label.charAt(0).toLowerCase() + r.def.label.slice(1);
  const hi = es[vd.hi]!.title, lo = es[vd.lo]!.title;
  if (!Number.isFinite(vd.times)) return `${hi} has ${count(r.cells[vd.hi]?.v ?? 0)} ${what} and ${lo} has none`;
  const per = r.cells[vd.hi]?.denom ? ` per ${r.cells[vd.hi]!.denom === "homes" ? "home" : "resident"}` : "";
  return `${hi} has ${timesText(vd.times)} ${what}${per}`;
}
