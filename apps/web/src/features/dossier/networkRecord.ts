// The landlord network's housing-code record in one plain sentence, for the building page: what a
// first-time visitor wants to know about who owns the building (ADR 0015's landlords index).
import { count } from "@bludhaven/schema/format";
import { monthShort } from "./format";
import type { NetworkRecord } from "./types";

const per = (v: number) => (v >= 10 ? Math.round(v).toString() : String(Number(v.toFixed(1))));

/** "Across this building and its 41 others, HPD issued 3,210 housing-code violations from Dec 2023 to Nov 2026: 26 for every 100 homes, a higher rate than 81% of landlords with 50 or more homes." */
export function networkRecordText(r: NetworkRecord): string {
  const others = r.lots - 1;
  const where =
    others > 0
      ? `Across this building and its ${count(others)} ${others === 1 ? "other" : "others"}`
      : "In this building";
  const when = `from ${monthShort(r.from)} to ${monthShort(r.to)}`;
  if (r.violations === 0) return `${where}, HPD issued no housing-code violations ${when}.`;
  const rate = r.homes > 0 ? `: ${per(r.per100)} for every 100 homes` : "";
  const vs =
    !r.ranked || r.pct == null || !rate
      ? ""
      : r.pct >= 50
        ? `, a higher rate than ${r.pct}% of landlords with ${count(r.minHomes)} or more homes`
        : `, a lower rate than ${100 - r.pct}% of landlords with ${count(r.minHomes)} or more homes`;
  return `${where}, HPD issued ${count(r.violations)} housing-code ${r.violations === 1 ? "violation" : "violations"} ${when}${rate}${vs}.`;
}

/** The network's size and worst building, for the report card's "Who's the landlord?" row. People's names are never shown. */
export function landlordSub(net: { n: number; units: number; orgs: number; record?: NetworkRecord | null }, bbl: string, address: (a: string | null) => string): string {
  const r = net.record;
  // Answer "is this landlord bad?" first, in one line, when the landlord is big enough to rank.
  const verdict = r && r.ranked && r.pct != null && r.homes > 0 && r.violations > 0
    ? `${portfolioVerdict(r, net.n).head}: ${per(r.per100)} housing-code violations for every 100 homes in 3 years. `
    : r && r.violations === 0 ? "No housing-code violations in 3 years. " : "";
  const size = `${verdict}${count(net.n)} ${net.n === 1 ? "building" : "buildings"} and ${count(net.units)} homes${net.orgs > 1 ? ` under ${count(net.orgs)} owner names` : ""}.`;
  const w = net.record?.worst;
  if (!w) return size;
  const what = `${count(w.violations)} HPD ${w.violations === 1 ? "violation" : "violations"} in 3 years for ${count(w.homes)} ${w.homes === 1 ? "home" : "homes"}`;
  return w.bbl === bbl ? `${size} This is its worst building: ${what}.` : `${size} Its worst: ${address(w.address)}, ${what}.`;
}

/**
 * A landlord's record, answer first, for its own page (/o/{id}): a verdict a first-timer can read
 * on a phone, then the numbers behind it. Ranked only against landlords of a comparable size.
 */
export function portfolioVerdict(r: NetworkRecord, buildings: number): { head: string; body: string; bad: boolean | null } {
  const when = `from ${monthShort(r.from)} to ${monthShort(r.to)}`;
  const across = buildings > 1 ? ` across its ${count(buildings)} buildings` : "";
  if (r.violations === 0)
    return { head: "No housing-code violations", body: `HPD issued no housing-code violations${across} ${when}.`, bad: false };
  const rate = r.homes > 0 ? `: ${per(r.per100)} for every 100 homes` : "";
  const body = `HPD issued ${count(r.violations)} housing-code ${r.violations === 1 ? "violation" : "violations"}${across} ${when}${rate}.`;
  if (!r.ranked || r.pct == null || !rate) return { head: "Its housing-code record", body, bad: null };
  const size = `landlords with ${count(r.minHomes)} or more homes`;
  if (r.pct >= 75) return { head: "Worse than most landlords", body: `${body} That rate is higher than ${r.pct}% of ${size}.`, bad: true };
  if (r.pct >= 50) return { head: "A little worse than average", body: `${body} That rate is higher than ${r.pct}% of ${size}.`, bad: null };
  if (r.pct > 25) return { head: "A little better than average", body: `${body} That rate is lower than ${100 - r.pct}% of ${size}.`, bad: null };
  return { head: "Better than most landlords", body: `${body} That rate is lower than ${100 - r.pct}% of ${size}.`, bad: false };
}

/**
 * One building of a landlord's, in a line: its HPD violations over the record's three years and how
 * its rate compares with the typical landlord's (the index's median rate per 100 homes).
 */
export function buildingLine(n: number, homes: number, median: number | null): { text: string; tone: "bad" | "good" | null; rate: number | null } {
  if (n === 0) return { text: "No violations in 3 years", tone: "good", rate: homes >= 3 ? 0 : null };
  const what = `${count(n)} ${n === 1 ? "violation" : "violations"} in 3 years`;
  if (homes < 3) return { text: what, tone: null, rate: null };
  const rate = (n / homes) * 100;
  if (median == null || median <= 0) return { text: `${what} · ${per(rate)} per 100 homes`, tone: null, rate };
  const x = rate / median;
  const vs = x >= 1.5 ? `${x >= 10 ? Math.round(x) : Number(x.toFixed(1))}× the typical rate` : x >= 0.67 ? "about the typical rate" : "below the typical rate";
  return { text: `${what} · ${vs}`, tone: x >= 3 ? "bad" : x < 0.67 ? "good" : null, rate };
}
