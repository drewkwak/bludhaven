// The life of the building (home report): one dated line per thing that happened to the lot, oldest
// first, from the sets the page already loads plus ACRIS deeds and loans (lotdeeds). Server only, so
// the page ships finished sentences. Deed wording follows the deeds set: a price is "a deed recorded
// for", never "sold for" (big deeds are sometimes lender or restructuring transfers), a price at or
// under the nominal amount is a transfer with no real price, and a price on several lots covers them all.

import { count } from "@bludhaven/schema/format";
import { m } from "../../paraglide/messages.js";
import { getLocale, intlLocale } from "../../lib/i18n";
import { stabilized } from "./card";
import { usdWanWords } from "./format";
import type { Lot } from "@bludhaven/schema/building";
import type { LotStatus } from "./headlines";

/** One lot's deeds and loans (lotdeeds/<hash>/lots/<block>.json). */
export interface LotDeeds {
  /** [date, price, lots on the deed, percent conveyed or null], newest first. */
  sales?: [string, number, number, number | null][];
  n_sales?: number;
  /** [date, amount, mortgage | agreement, lots on the document], newest first, over the nominal amount only. */
  debt?: [string, number, "mortgage" | "agreement", number][];
  n_debt?: number;
  /** A condo building: unit deeds since 2003, the latest, and the two-year median (null under 3 sales). */
  units?: { sold?: number; last?: string | null; median_2y?: number | null; n_2y?: number };
}

export interface LifeEvent {
  /** Year, and month when known (1–12). */
  y: number;
  m?: number;
  text: string;
  tone?: "worse" | "better";
  /** Not happened yet (a tax break's last year). */
  ahead?: boolean;
}

export interface Life {
  events: LifeEvent[];
  /** The deeds set's own lag: ACRIS records through this day. */
  through: string | null;
  /** Loan papers on record since 2003, when more than the page shows. */
  loans: number | null;
}

/** A price at or under this is a transfer with no real price (the deeds set's "nominal"). */
const NOMINAL = 1000;
/** Loans shown: the newest few, since a refinance history of dozens reads as noise. */
const MAX_DEBT = 4;

/** Loan papers on record, when more than the page shows (the timeline keeps the newest few). */
export const moreLoans = (d: LotDeeds | null | undefined) => {
  const n = d?.n_debt ?? d?.debt?.length ?? 0;
  return n > MAX_DEBT ? n : null;
};

/** $3.15 billion, $31 million, $660,000. */
export function bigUsd(v: number) {
  const r = (x: number) => {
    const n = Number(x.toPrecision(3));
    return getLocale() === "en" ? String(n) : n.toLocaleString(intlLocale());
  };
  const wan = usdWanWords(v);
  if (wan !== null) return wan;
  if (v >= 1e9) return m.bld_hl_usd_billion({ n: r(v / 1e9) });
  if (v >= 1e6) return m.bld_hl_usd_million({ n: r(v / 1e6) });
  return `$${count(v)}`;
}

const ym = (d: string): Pick<LifeEvent, "y" | "m"> => ({
  y: Number(d.slice(0, 4)),
  m: Number(d.slice(5, 7)) || undefined,
});
// Plain words (QA-185): a deed or loan on several tax lots covers neighbouring properties too, so each
// sentence has a form that says "together with N other properties".
const others = (lots: number) => ({ count: Math.max(0, lots - 1), n: count(Math.max(0, lots - 1)) });

/** A tax break by name: what it is for when the page has words for it, else the roll's own label. */
const TAX_BREAK_NAME: Record<string, () => string> = { "J-51": m.bld_life_tb_j51, "421-a": m.bld_life_tb_421a };
const taxBreakName = (prog: string, label: string) =>
  TAX_BREAK_NAME[prog]?.() ?? (label ? m.bld_life_tb_label({ label }) : m.bld_life_tb_a());

export function lifeOf(
  lot: Lot,
  status: LotStatus | null | undefined,
  deeds: LotDeeds | null | undefined,
  sandy: boolean | "part" | null | undefined,
  now: number,
): LifeEvent[] {
  const out: LifeEvent[] = [];
  const homes = lot.u ?? 0;
  const lm = status?.landmark;
  if (lot.y && lot.y > 1700) {
    out.push({ y: lot.y, text: lm?.style ? m.bld_life_built_style({ style: lm.style }) : m.bld_life_built() });
  }
  if (sandy)
    out.push({ y: 2012, m: 10, text: sandy === "part" ? m.bld_life_sandy_part() : m.bld_life_sandy(), tone: "worse" });

  // Deeds: newest first in the file; the page sorts.
  for (const [d, price, lots, pct] of deeds?.sales ?? []) {
    if (price <= NOMINAL) {
      out.push({ ...ym(d), text: m.bld_life_deed_nominal() });
      continue;
    }
    const part = pct != null && pct < 100;
    // Under $20,000 a home on a big lot is too low for the whole building (card.ts partialSale).
    const low = !part && lots === 1 && homes >= 10 && price / homes < 20_000;
    const many = lots > 1;
    const say = { usd: bigUsd(price), pct: Math.round(pct ?? 100), ...others(lots) };
    const text = part
      ? pct === 50
        ? (many ? m.bld_life_deed_half_others : m.bld_life_deed_half)(say)
        : (many ? m.bld_life_deed_pct_others : m.bld_life_deed_pct)(say)
      : low
        ? m.bld_life_deed_low(say)
        : (many ? m.bld_life_deed_others : m.bld_life_deed)(say);
    out.push({ ...ym(d), text });
  }

  // Loans: an agreement is the total owed after it, so on its day it stands for the mortgages filed with
  // it; mortgages on one day are one borrowing, summed; repeated papers (same day, same amount) once.
  const days = new Map<string, { amt: number; kind: "mortgage" | "agreement"; lots: number; seen: Set<number> }>();
  for (const [d, amt, kind, lots] of deeds?.debt ?? []) {
    const k = days.get(d);
    if (!k) days.set(d, { amt, kind, lots, seen: new Set([amt]) });
    else if (kind === "agreement" && k.kind === "mortgage") days.set(d, { amt, kind, lots, seen: new Set([amt]) });
    else if (kind === k.kind && !k.seen.has(amt)) {
      k.seen.add(amt);
      // Two agreements the same day: the bigger total stands; mortgages add up.
      k.amt = kind === "agreement" ? Math.max(k.amt, amt) : k.amt + amt;
    }
  }
  for (const [d, { amt, kind, lots }] of [...days].slice(0, MAX_DEBT)) {
    out.push({
      ...ym(d),
      text: (kind === "agreement"
        ? lots > 1
          ? m.bld_life_refi_others
          : m.bld_life_refi
        : lots > 1
          ? m.bld_life_loan_others
          : m.bld_life_loan)({ usd: bigUsd(amt), ...others(lots) }),
    });
  }

  const u = deeds?.units;
  if (u?.sold && u.last) {
    const sold = { count: u.sold, n: count(u.sold) };
    // Dated by the latest sale, so it says so: "Oct 2026 · 3,635 apartments sold" read as all in October.
    out.push({
      ...ym(u.last),
      text: u.median_2y != null ? m.bld_life_unit_sales_typical({ ...sold, usd: bigUsd(u.median_2y) }) : m.bld_life_unit_sales(sold),
    });
  }

  // Rent-stabilized homes on the tax bill: the first bill on file, and a big fall from the peak.
  const st = stabilized(lot);
  if (st && st.peak.units >= 3) {
    out.push({
      y: st.first.year,
      text: m.bld_life_stab_first({ count: Math.min(st.first.units, homes || st.first.units), n: count(Math.min(st.first.units, homes || st.first.units)) }),
    });
    const lost = st.peak.units - st.last.units;
    if (lost >= 3 && st.last.units <= st.peak.units * 0.7) {
      out.push({
        y: st.last.year,
        text: st.last.units
          ? m.bld_life_stab_down({ count: st.last.units, n: count(st.last.units), peak: count(Math.min(st.peak.units, homes || st.peak.units)), year: st.peak.year })
          : m.bld_life_stab_none({ peak: count(st.peak.units), year: st.peak.year }),
        tone: "worse",
      });
    }
  }

  // Tax breaks: when each began, and when it ends (ahead when still running).
  for (const [prog, , label, first, last, units] of status?.taxbreak?.programs ?? []) {
    // "421-a tax break (for building new apartments)", not the roll's code label "421A 10 YR NO CAP".
    const name = taxBreakName(prog, label);
    if (first)
      out.push({ y: first, text: units ? m.bld_life_tb_began_homes({ name, count: units, n: count(units) }) : m.bld_life_tb_began({ name }) });
    if (last)
      out.push({
        y: last,
        text: (last > now ? m.bld_life_tb_ends : m.bld_life_tb_ended)({ name }),
        ahead: last > now,
        tone: last >= now - 1 ? "worse" : undefined,
      });
  }

  // The city's programs and orders, dated.
  if (status?.aep?.start)
    out.push({
      ...ym(status.aep.start),
      text: m.bld_life_aep_in(),
      tone: "worse",
    });
  // Let out again: without this line the timeline reads as if it were still in (Park Hill, 2024).
  if (status?.aep?.start && status.aep.end) out.push({ ...ym(status.aep.end), text: m.bld_life_aep_out() });
  if (status?.heat?.start)
    out.push({ ...ym(status.heat.start), text: m.bld_life_sensors(), tone: "worse" });
  if (status?.ucp?.issued)
    out.push({
      ...ym(status.ucp.issued),
      text: m.bld_life_ucp(),
      tone: "worse",
    });
  if (status?.conh?.added)
    out.push({
      ...ym(status.conh.added),
      text: m.bld_life_conh(),
      tone: "worse",
    });
  // In a big complex one apartment's vacate order is someone else's story (headlines.ts says the same).
  for (const o of homes >= 200 ? [] : (status?.vacate?.orders ?? []).slice(0, 2)) {
    if (!o[0]) continue;
    out.push({
      ...ym(o[0]),
      text: (o[2] ? (o[4] ? m.bld_life_vacate_why_lifted : m.bld_life_vacate_why) : o[4] ? m.bld_life_vacate_lifted : m.bld_life_vacate)({
        reason: (o[2] ?? "").toLowerCase(),
      }),
      tone: "worse",
    });
  }
  if (status?.shed?.since && now - Number(status.shed.since.slice(0, 4)) >= 1) {
    out.push({ ...ym(status.shed.since), text: m.bld_life_shed() });
  }

  return out.sort((a, b) => a.y - b.y || (a.m ?? 0) - (b.m ?? 0));
}
