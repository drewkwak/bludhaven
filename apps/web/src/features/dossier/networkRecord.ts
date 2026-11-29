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
