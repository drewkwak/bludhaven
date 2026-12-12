// Building life timeline from deeds, loans, stabilized counts, tax breaks, and city programs.
import { count } from "@bludhaven/schema/format";
import type { Lot } from "@bludhaven/schema/building";
import { m } from "../../paraglide/messages.js";
import { getLocale, intlLocale } from "../../lib/i18n";
import { stabilized } from "./card";
import type { LotStatus } from "./headlines";

export interface LotDeeds {
  sales?: [string, number, number, number | null][];
  n_sales?: number;
  debt?: [string, number, "mortgage" | "agreement", number][];
  n_debt?: number;
  units?: { sold?: number; last?: string | null; median_2y?: number | null; n_2y?: number };
}
export interface LifeEvent { y: number; m?: number; text: string; tone?: "worse" | "better"; ahead?: boolean }
export interface Life { events: LifeEvent[]; through: string | null; loans: number | null }

const NOMINAL = 1000, MAX_DEBT = 4;
export const moreLoans = (d: LotDeeds | null | undefined) => { const n = d?.n_debt ?? d?.debt?.length ?? 0; return n > MAX_DEBT ? n : null; };

export function bigUsd(v: number) {
  const r = (x: number) => { const n = Number(x.toPrecision(3)); return getLocale() === "en" ? String(n) : n.toLocaleString(intlLocale()); };
  return v >= 1e9 ? m.bld_hl_usd_billion({ n: r(v / 1e9) }) : v >= 1e6 ? m.bld_hl_usd_million({ n: r(v / 1e6) }) : `$${count(v)}`;
}

const ym = (d: string): Pick<LifeEvent, "y" | "m"> => ({ y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)) || undefined });
const others = (lots: number) => ({ count: Math.max(0, lots - 1), n: count(Math.max(0, lots - 1)) });
const TAX_BREAK_NAME: Record<string, () => string> = { "J-51": m.bld_life_tb_j51, "421-a": m.bld_life_tb_421a };
const taxBreakName = (prog: string, label: string) => TAX_BREAK_NAME[prog]?.() ?? (label ? m.bld_life_tb_label({ label }) : m.bld_life_tb_a());

export function lifeOf(lot: Lot, status: LotStatus | null | undefined, deeds: LotDeeds | null | undefined, sandy: boolean | "part" | null | undefined, now: number): LifeEvent[] {
  const out: LifeEvent[] = [], homes = lot.u ?? 0;
  if (lot.y && lot.y > 1700) out.push({ y: lot.y, text: status?.landmark?.style ? m.bld_life_built_style({ style: status.landmark.style }) : m.bld_life_built() });
  if (sandy) out.push({ y: 2012, m: 10, text: sandy === "part" ? m.bld_life_sandy_part() : m.bld_life_sandy(), tone: "worse" });

  for (const [d, price, lots, pct] of deeds?.sales ?? []) {
    if (price <= NOMINAL) { out.push({ ...ym(d), text: m.bld_life_deed_nominal() }); continue; }
    const part = pct != null && pct < 100, low = !part && lots === 1 && homes >= 10 && price / homes < 20_000, many = lots > 1;
    const say = { usd: bigUsd(price), pct: Math.round(pct ?? 100), ...others(lots) };
    const text = part ? (pct === 50 ? (many ? m.bld_life_deed_half_others : m.bld_life_deed_half) : (many ? m.bld_life_deed_pct_others : m.bld_life_deed_pct))(say)
      : low ? m.bld_life_deed_low(say) : (many ? m.bld_life_deed_others : m.bld_life_deed)(say);
    out.push({ ...ym(d), text });
  }

  const days = new Map<string, { amt: number; kind: "mortgage" | "agreement"; lots: number; seen: Set<number> }>();
  for (const [d, amt, kind, lots] of deeds?.debt ?? []) {
    const k = days.get(d);
    if (!k || (kind === "agreement" && k.kind === "mortgage")) days.set(d, { amt, kind, lots, seen: new Set([amt]) });
    else if (kind === k.kind && !k.seen.has(amt)) { k.seen.add(amt); k.amt = kind === "agreement" ? Math.max(k.amt, amt) : k.amt + amt; }
  }
  for (const [d, { amt, kind, lots }] of [...days].slice(0, MAX_DEBT))
    out.push({ ...ym(d), text: (kind === "agreement" ? (lots > 1 ? m.bld_life_refi_others : m.bld_life_refi) : lots > 1 ? m.bld_life_loan_others : m.bld_life_loan)({ usd: bigUsd(amt), ...others(lots) }) });

  const u = deeds?.units;
  if (u?.sold && u.last) {
    const sold = { count: u.sold, n: count(u.sold) };
    out.push({ ...ym(u.last), text: u.median_2y != null ? m.bld_life_unit_sales_typical({ ...sold, usd: bigUsd(u.median_2y) }) : m.bld_life_unit_sales(sold) });
  }

  const st = stabilized(lot);
  if (st && st.peak.units >= 3) {
    const firstShown = Math.min(st.first.units, homes || st.first.units);
    out.push({ y: st.first.year, text: m.bld_life_stab_first({ count: firstShown, n: count(firstShown) }) });
    if (st.peak.units - st.last.units >= 3 && st.last.units <= st.peak.units * 0.7)
      out.push({ y: st.last.year, tone: "worse", text: st.last.units ? m.bld_life_stab_down({ count: st.last.units, n: count(st.last.units), peak: count(Math.min(st.peak.units, homes || st.peak.units)), year: st.peak.year }) : m.bld_life_stab_none({ peak: count(st.peak.units), year: st.peak.year }) });
  }

  for (const [prog, , label, first, last, units] of status?.taxbreak?.programs ?? []) {
    const name = taxBreakName(prog, label);
    if (first) out.push({ y: first, text: units ? m.bld_life_tb_began_homes({ name, count: units, n: count(units) }) : m.bld_life_tb_began({ name }) });
    if (last) out.push({ y: last, text: (last > now ? m.bld_life_tb_ends : m.bld_life_tb_ended)({ name }), ahead: last > now, tone: last >= now - 1 ? "worse" : undefined });
  }

  if (status?.aep?.start) out.push({ ...ym(status.aep.start), text: m.bld_life_aep_in(), tone: "worse" });
  if (status?.aep?.start && status.aep.end) out.push({ ...ym(status.aep.end), text: m.bld_life_aep_out() });
  if (status?.heat?.start) out.push({ ...ym(status.heat.start), text: m.bld_life_sensors(), tone: "worse" });
  if (status?.ucp?.issued) out.push({ ...ym(status.ucp.issued), text: m.bld_life_ucp(), tone: "worse" });
  if (status?.conh?.added) out.push({ ...ym(status.conh.added), text: m.bld_life_conh(), tone: "worse" });
  for (const o of homes >= 200 ? [] : (status?.vacate?.orders ?? []).slice(0, 2))
    if (o[0]) out.push({ ...ym(o[0]), tone: "worse", text: (o[2] ? (o[4] ? m.bld_life_vacate_why_lifted : m.bld_life_vacate_why) : o[4] ? m.bld_life_vacate_lifted : m.bld_life_vacate)({ reason: (o[2] ?? "").toLowerCase() }) });
  if (status?.shed?.since && now - Number(status.shed.since.slice(0, 4)) >= 1) out.push({ ...ym(status.shed.since), text: m.bld_life_shed() });

  return out.sort((a, b) => a.y - b.y || (a.m ?? 0) - (b.m ?? 0));
}
