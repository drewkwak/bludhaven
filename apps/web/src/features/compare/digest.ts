// Compare view digest: differing rows, section lean, plain highlight sentences, and localized data labels.
import { count } from "@bludhaven/schema/format";
import { m } from "../../paraglide/messages.js";
import { upperFirst } from "../../lib/titleCase";
import { better, rowVerdict, type Cell, type Verdict } from "./resolve";

const MEASURE: Record<string, () => string> = {
  hpdviol: m.side_cmp_m_hpdviol, "hpdviol:C": m.side_cmp_m_hpdviol_c, hpdcomp: m.side_cmp_m_hpdcomp,
  heat: m.side_cmp_m_heat, dobviol: m.side_cmp_m_dobviol, ecb: m.side_cmp_m_ecb, bedbugs: m.side_cmp_m_bedbugs,
  evict: m.side_cmp_m_evict, litig: m.side_cmp_m_litig, sales: m.side_cmp_m_sales, felony: m.side_cmp_m_felony,
  nypd: m.side_cmp_m_nypd, shootings: m.side_cmp_m_shootings, arrests: m.side_cmp_m_arrests, crashes: m.side_cmp_m_crashes,
  peds: m.side_cmp_m_peds, killed: m.side_cmp_m_killed, noise: m.side_cmp_m_noise, rats: m.side_cmp_m_rats,
  restaurants: m.side_cmp_m_restaurants, trees: m.side_cmp_m_trees, childcare: m.side_cmp_m_childcare,
};
const GROUP: Record<string, () => string> = {
  "The building": m.side_cmp_sec_building, Tenancy: m.side_cmp_sec_tenancy, Safety: m.side_cmp_sec_safety,
  Streets: m.side_cmp_sec_streets, "Getting around": m.side_cmp_sec_around, "Flood risk": m.side_cmp_sec_flood,
};
const PRESET: Record<string, () => string> = { home: m.side_cmp_preset_home };

export const measureLabel = (def: { id: string; label: string }) => MEASURE[def.id]?.() ?? def.label;
export const groupTitle = (title: string) => GROUP[title]?.() ?? title;
export const presetTitle = (p: { id: string; title: string }) => PRESET[p.id]?.() ?? p.title;
export const lowerFirst = (x: string) => (/^[A-Z0-9]{2,}/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));

export interface DigestRow { def: { id: string; label: string; polarity: "worse" | "better" | "neutral" }; cells: (Cell | null)[] }
export interface Outcome { vd: Verdict | null; win: number | null; differs: boolean }
export type Mark = { kind: "lean"; who: number; wins: number; of: number } | { kind: "mixed" } | { kind: "even" } | { kind: "none" };
export interface Highlight { tone: "worse" | "better"; text: string; href: string | null; weight: number }

export function outcome(r: DigestRow): Outcome {
  const vd = rowVerdict(r.cells);
  return { vd, win: vd ? better(vd, r.def.polarity) : null, differs: vd?.kind === "apart" };
}

export function sectionMark(rows: DigestRow[], entities: number): Mark {
  if (entities !== 2) return { kind: "none" };
  const wins = [0, 0];
  let judged = 0;
  for (const r of rows) {
    const o = outcome(r);
    if (o.vd && o.vd.kind !== "none" && o.vd.kind !== "same-area") judged++;
    if (o.win != null) wins[o.win]!++;
  }
  if (!judged) return { kind: "none" };
  const [a, b] = wins as [number, number];
  if (!a && !b) return { kind: "even" };
  if (a && b && Math.abs(a - b) <= 1) return { kind: "mixed" };
  return { kind: "lean", who: a > b ? 0 : 1, wins: Math.max(a, b), of: a + b };
}

export const rateText = (v: number) =>
  v >= 100 ? count(v) : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v === 0 ? "0" : v.toFixed(2);
const homesText = (n: number | null) => (n ? m.side_cmp_hl_homes({ n, count: count(n) }) : "");
const timesNum = (times: number) => (times >= 10 ? String(Math.round(times)) : times.toFixed(1).replace(/\.0$/, ""));
const pctMore = (times: number) => Math.round((times - 1) * 100);

export function highlights(rows: DigestRow[], titles: string[], i: number, max = { worse: 3, better: 2 }): Highlight[] {
  if (titles.length !== 2) return [];
  const j = 1 - i, other = titles[j]!, out: Highlight[] = [];
  for (const r of rows) {
    const o = outcome(r);
    if (o.win == null || o.vd?.kind !== "apart") continue;
    const a = r.cells[i], b = r.cells[j];
    if (!a || !b || a.v == null || b.v == null) continue;
    const what = lowerFirst(measureLabel(r.def)), more = o.vd.hi === i, times = o.vd.times;
    let text: string;
    if (a.grain === "lot") {
      const sizes = !!(a.base && b.base && Math.max(a.base, b.base) / Math.min(a.base, b.base) >= 1.5);
      const per = sizes && Number.isFinite(times)
        ? (times >= 1.95 ? m.side_cmp_hl_per_times({ times: timesNum(times) }) : m.side_cmp_hl_per_pct({ pct: pctMore(times) }))
        : "";
      text = m.side_cmp_hl_lot({
        a: a.v ? count(a.v) : m.side_cmp_no_word(), what, homes: a.v ? homesText(sizes ? a.base : null) : "",
        other, b: b.v ? count(b.v) : m.side_cmp_none_word(), homesB: b.v ? homesText(sizes ? b.base : null) : "", per: more ? per : "",
      });
    } else {
      const rates = a.per != null && b.per != null ? { a: rateText(a.per), b: rateText(b.per) } : null;
      const pair = !rates ? "" : a.denom === "homes" ? m.side_cmp_hl_pair_homes(rates) : a.denom === "residents" ? m.side_cmp_hl_pair_residents(rates) : m.side_cmp_hl_pair(rates);
      text = !Number.isFinite(times)
        ? (more ? m.side_cmp_hl_only({ What: upperFirst(what), other }) : m.side_cmp_hl_none({ what, other }))
        : more
          ? (times >= 1.95 ? m.side_cmp_hl_times({ times: timesNum(times), what, other, pair }) : m.side_cmp_hl_pct({ pct: pctMore(times), what, other, pair }))
          : m.side_cmp_hl_fewer({ what, other, pair });
    }
    out.push({ tone: o.win === i ? "better" : "worse", text, href: a.href, weight: Number.isFinite(times) ? times : 100 });
  }
  const pick = (t: Highlight["tone"], n: number) => out.filter((h) => h.tone === t).sort((x, y) => y.weight - x.weight).slice(0, n);
  return [...pick("worse", max.worse), ...pick("better", max.better)];
}

export function tournament(n: number, score: (i: number, j: number) => { a: number; b: number }) {
  const beats: number[][] = Array.from({ length: n }, () => []);
  const pairs: { i: number; j: number; win: number | null; of: number; by: number }[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const { a, b } = score(i, j);
    const win = a === b ? null : a > b ? i : j;
    if (win != null) beats[win]!.push(win === i ? j : i);
    pairs.push({ i, j, win, of: a + b, by: Math.max(a, b) });
  }
  const best = n > 1 ? beats.findIndex((x) => x.length === n - 1) : -1;
  return { pairs, beats, best: best >= 0 ? best : null };
}
