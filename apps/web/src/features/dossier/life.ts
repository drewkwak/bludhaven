// The life of the building (home report): one dated line per thing that happened to the lot, oldest
// first, from the sets the page already loads plus ACRIS deeds and loans (lotdeeds). Server only, so
// the page ships finished sentences. Deed wording follows the deeds set: a price is "a deed recorded
// for", never "sold for" (big deeds are sometimes lender or restructuring transfers), a price at or
// under the nominal amount is a transfer with no real price, and a price on several lots covers them all.

import { TAX_BREAK_FOR } from "./plain";
import { count } from "@bludhaven/schema/format";
import { stabilized } from "./card";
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
  const r = (x: number) => String(Number(x.toPrecision(3)));
  if (v >= 1e9) return `$${r(v / 1e9)} billion`;
  if (v >= 1e6) return `$${r(v / 1e6)} million`;
  return `$${count(v)}`;
}

const ym = (d: string): Pick<LifeEvent, "y" | "m"> => ({
  y: Number(d.slice(0, 4)),
  m: Number(d.slice(5, 7)) || undefined,
});
// Plain words (QA-185): a deed or loan on several tax lots covers neighbouring properties too.
const others = (n: number) =>
  n > 1 ? `, together with ${n === 2 ? "1 other property" : `${count(n - 1)} other properties`}` : "";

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
    const style = lm?.style ? `, in the ${lm.style} style` : "";
    out.push({ y: lot.y, text: `Built${style}.` });
  }
  if (sandy)
    out.push({
      y: 2012,
      m: 10,
      text:
        sandy === "part"
          ? "Hurricane Sandy's storm surge reached some of the buildings here."
          : "Hurricane Sandy's storm surge reached this lot.",
      tone: "worse",
    });

  // Deeds: newest first in the file; the page sorts.
  for (const [d, price, lots, pct] of deeds?.sales ?? []) {
    if (price <= NOMINAL) {
      out.push({ ...ym(d), text: "A deed changed hands with no real price, a transfer rather than a sale." });
      continue;
    }
    const part = pct != null && pct < 100 ? ` for ${pct === 50 ? "half" : `${Math.round(pct)}%`} of the property` : "";
    // Under $20,000 a home on a big lot is too low for the whole building (card.ts partialSale).
    const low =
      !part && lots === 1 && homes >= 10 && price / homes < 20_000 ? ", too little for the whole building" : "";
    out.push({ ...ym(d), text: `A deed was recorded for ${bigUsd(price)}${part}${others(lots)}${low}.` });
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
      text:
        kind === "agreement"
          ? `The owner refinanced${others(lots)}, leaving ${bigUsd(amt)} owed.`
          : `The owner borrowed ${bigUsd(amt)} against the building${others(lots)}.`,
    });
  }

  const u = deeds?.units;
  if (u?.sold && u.last) {
    const med = u.median_2y != null ? `, a typical one for ${bigUsd(u.median_2y)} in the last two years` : "";
    // Dated by the latest sale, so it says so: "Oct 2026 · 3,635 apartments sold" read as all in October.
    out.push({ ...ym(u.last), text: `The latest of ${count(u.sold)} apartment sales here since 2003${med}.` });
  }

  // Rent-stabilized homes on the tax bill: the first bill on file, and a big fall from the peak.
  const st = stabilized(lot);
  if (st && st.peak.units >= 3) {
    out.push({
      y: st.first.year,
      text: `${count(Math.min(st.first.units, homes || st.first.units))} rent-stabilized homes on the first tax bill on file.`,
    });
    const lost = st.peak.units - st.last.units;
    if (lost >= 3 && st.last.units <= st.peak.units * 0.7) {
      out.push({
        y: st.last.year,
        text: st.last.units
          ? `Down to ${count(st.last.units)} rent-stabilized homes, from ${count(Math.min(st.peak.units, homes || st.peak.units))} in ${st.peak.year}.`
          : `No rent-stabilized homes left on the tax bill, from ${count(st.peak.units)} in ${st.peak.year}.`,
        tone: "worse",
      });
    }
  }

  // Tax breaks: when each began, and when it ends (ahead when still running).
  for (const [prog, , label, first, last, units] of status?.taxbreak?.programs ?? []) {
    // "421-a tax break (for building new apartments)", not the roll's code label "421A 10 YR NO CAP".
    const name = TAX_BREAK_FOR[prog]
      ? `${prog} tax break (${TAX_BREAK_FOR[prog]!.replace(/^a city property tax cut /, "")})`
      : `${label || "A"} tax break`;
    if (first)
      out.push({
        y: first,
        text: `${name} began${units ? `, tied to ${count(units)} ${units === 1 ? "home" : "homes"}` : ""}.`,
      });
    if (last)
      out.push({
        y: last,
        text: `${name} ${last > now ? "ends" : "ended"}.`,
        ahead: last > now,
        tone: last >= now - 1 ? "worse" : undefined,
      });
  }

  // The city's programs and orders, dated.
  if (status?.aep?.start)
    out.push({
      ...ym(status.aep.start),
      text: "Put in the city's program for the worst-kept buildings.",
      tone: "worse",
    });
  // Let out again: without this line the timeline reads as if it were still in (Park Hill, 2024).
  if (status?.aep?.start && status.aep.end)
    out.push({ ...ym(status.aep.end), text: "Let out of the worst-buildings program after repairs." });
  if (status?.heat?.start)
    out.push({ ...ym(status.heat.start), text: "The owner had to put heat sensors in apartments.", tone: "worse" });
  if (status?.ucp?.issued)
    out.push({
      ...ym(status.ucp.issued),
      text: "The city ordered the owner to fix the cause of leaks or mold.",
      tone: "worse",
    });
  if (status?.conh?.added)
    out.push({
      ...ym(status.conh.added),
      text: "Put on the city's harassment watch list: the owner needs a clean record to get permits to rebuild.",
      tone: "worse",
    });
  // In a big complex one apartment's vacate order is someone else's story (headlines.ts says the same).
  for (const o of homes >= 200 ? [] : (status?.vacate?.orders ?? []).slice(0, 2)) {
    if (!o[0]) continue;
    out.push({
      ...ym(o[0]),
      text: `An order to vacate${o[2] ? ` after ${o[2].toLowerCase()}` : ""}${o[4] ? ", since lifted" : ""}.`,
      tone: "worse",
    });
  }
  if (status?.shed?.since && now - Number(status.shed.since.slice(0, 4)) >= 1) {
    out.push({ ...ym(status.shed.since), text: "A sidewalk shed went up; it's still there." });
  }

  return out.sort((a, b) => a.y - b.y || (a.m ?? 0) - (b.m ?? 0));
}
