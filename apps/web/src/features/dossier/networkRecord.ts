// The landlord network's housing-code record in one plain sentence, for the building page: what a
// first-time visitor wants to know about who owns the building (ADR 0015's landlords index).
import { count } from "@bludhaven/schema/format";
import { monthShort } from "./format";
import type { NetworkRecord } from "./types";
import { m } from "../../paraglide/messages.js";

const per = (v: number) => (v >= 10 ? count(Math.round(v)) : String(Number(v.toFixed(1))));

/** "Higher than 100% of landlords" reads oddly: at either end, say it is the highest or the lowest. */
function extreme(pct: number, min: string): string | null {
  if (pct >= 100) return m.bld_pv_highest({ min });
  if (pct <= 0) return m.bld_pv_lowest({ min });
  return null;
}

/** "Across this building and its 41 others" / "In this building": where the count is from, opening the sentence. */
const whereWords = (lots: number) =>
  lots > 1 ? m.bld_nr_where_others({ count: lots - 1, n: count(lots - 1) }) : m.bld_nr_where_here();

/** "Across this building and its 41 others, HPD issued 3,210 housing-code violations from Dec 2023 to Nov 2026: 26 for every 100 homes, a higher rate than 81% of landlords with 50 or more homes." */
export function networkRecordText(r: NetworkRecord): string {
  const say = { where: whereWords(r.lots), from: monthShort(r.from), to: monthShort(r.to) };
  if (r.violations === 0) return m.bld_nr_zero(say);
  const all = { ...say, count: r.violations, n: count(r.violations), rate: per(r.per100), min: count(r.minHomes) };
  if (!(r.homes > 0)) return m.bld_nr_base(all);
  if (!r.ranked || r.pct == null) return m.bld_nr_rate(all);
  const ends = extreme(r.pct, all.min);
  if (ends) return `${m.bld_nr_rate(all)} ${ends}`;
  return r.pct >= 50 ? m.bld_nr_higher({ ...all, pct: r.pct }) : m.bld_nr_lower({ ...all, pct: 100 - r.pct });
}

/** The network's size and worst building, for the report card's "Who's the landlord?" row. People's names are never shown. */
export function landlordSub(
  net: { n: number; units: number; orgs: number; record?: NetworkRecord | null },
  bbl: string,
  address: (a: string | null) => string,
  /** This building's HPD violations over the record's months, and its homes: said beside the landlord's worst building. */
  here?: { violations: number; homes: number },
): string {
  const r = net.record;
  // Answer "is this landlord bad?" first, in one line, when the landlord is big enough to rank.
  const verdict = r && r.ranked && r.pct != null && r.homes > 0 && r.violations > 0
    ? m.bld_nr_verdict({ head: portfolioVerdict(r, net.n).head, rate: per(r.per100) })
    : r && r.violations === 0 ? m.bld_nr_verdict_none() : null;
  const sized = { count: net.n, n: count(net.n), homes: count(net.units), names: count(net.orgs) };
  const size = net.orgs > 1 ? m.bld_nr_size_names(sized) : m.bld_nr_size(sized);
  const w = net.record?.worst;
  const worst = !w
    ? null
    : (w.bbl === bbl ? m.bld_nr_worst_here : m.bld_nr_worst_at)({
        count: w.violations,
        n: count(w.violations),
        homes: m.bld_nr_homes({ count: w.homes, n: count(w.homes) }),
        address: w.bbl === bbl ? "" : address(w.address),
      });
  return [verdict, size, worst, thisOne(w?.bbl, bbl, here)].filter(Boolean).join(" ");
}

/**
 * Beside the landlord's worst building (by violations per home over 3 years), this building over the
 * same months, so "worst: 5" doesn't read against this page's open count, which goes back decades.
 */
function thisOne(worstBbl: string | undefined, bbl: string, here: { violations: number; homes: number } | undefined) {
  if (worstBbl == null || worstBbl === bbl || here == null || here.homes <= 0) return null;
  return m.bld_nr_this_one({ count: here.violations, n: count(here.violations), homes: m.bld_nr_homes({ count: here.homes, n: count(here.homes) }) });
}

/**
 * A landlord's record, answer first, for its own page (/o/{id}): a verdict a first-timer can read
 * on a phone, then the numbers behind it. Ranked only against landlords of a comparable size.
 */
export function portfolioVerdict(r: NetworkRecord, buildings: number): { head: string; body: string; bad: boolean | null } {
  const across = buildings > 1;
  const say = { from: monthShort(r.from), to: monthShort(r.to), b: count(buildings) };
  if (r.violations === 0)
    return { head: m.bld_pv_none_head(), body: (across ? m.bld_pv_zero_across : m.bld_pv_zero)(say), bad: false };
  const rated = r.homes > 0;
  const all = { ...say, count: r.violations, n: count(r.violations), rate: per(r.per100) };
  const body = (rated ? (across ? m.bld_pv_body_across_rate : m.bld_pv_body_rate) : across ? m.bld_pv_body_across : m.bld_pv_body)(all);
  if (!r.ranked || r.pct == null || !rated) return { head: m.bld_pv_record_head(), body, bad: null };
  const vs = { min: count(r.minHomes) };
  const ends = extreme(r.pct, vs.min);
  const higher = `${body} ${ends ?? m.bld_pv_higher({ ...vs, pct: r.pct })}`;
  const lower = `${body} ${ends ?? m.bld_pv_lower({ ...vs, pct: 100 - r.pct })}`;
  if (r.pct >= 75) return { head: m.bld_pv_worse_head(), body: higher, bad: true };
  if (r.pct >= 50) return { head: m.bld_pv_bit_worse_head(), body: higher, bad: null };
  if (r.pct > 25) return { head: m.bld_pv_bit_better_head(), body: lower, bad: null };
  return { head: m.bld_pv_better_head(), body: lower, bad: false };
}

/**
 * One building of a landlord's, in a line: its HPD violations over the record's three years and how
 * its rate compares with the typical landlord's (the index's median rate per 100 homes).
 */
export function buildingLine(n: number, homes: number, median: number | null): { text: string; tone: "bad" | "good" | null; rate: number | null } {
  if (n === 0) return { text: m.bld_bl_none(), tone: "good", rate: homes >= 3 ? 0 : null };
  const what = m.bld_bl_count({ count: n, n: count(n) });
  if (homes < 3) return { text: what, tone: null, rate: null };
  const rate = (n / homes) * 100;
  if (median == null || median <= 0) return { text: m.bld_bl_per100({ what, rate: per(rate) }), tone: null, rate };
  const x = rate / median;
  const text = x >= 1.5 ? m.bld_bl_times({ what, x: String(x >= 10 ? Math.round(x) : Number(x.toFixed(1))) })
    : x >= 0.67 ? m.bld_bl_typical({ what }) : m.bld_bl_below({ what });
  return { text, tone: x >= 3 ? "bad" : x < 0.67 ? "good" : null, rate };
}
