// Reading a household for the rules: sizes, ages, incomes, and the three results a rule can give.
// Shared by rules.ts (the city guide's programs) and more.ts (the rest of the catalog).
import type { Fact, Household, IncomeKind, Rel } from "./facts";
import type { Result, Why } from "./rules";
import { limitFor, type Limits } from "./tables";

// ---- reading the facts ----------------------------------------------------------------------

export const EARNED: IncomeKind[] = ["wages", "selfEmployment", "boarder"];
export const CHILD_RELS: Rel[] = ["child", "stepchild", "fosterchild", "grandchild", "sibling"];

export const size = (h: Household) => h.people.length;
export const head = (h: Household) => h.people.find((p) => p.rel === "self") ?? h.people[0];
export const married = (h: Household) => h.people.some((p) => p.rel === "spouse");
export const anyAge = (h: Household, test: (age: number) => boolean) =>
  h.people.some((p) => p.age !== undefined && test(p.age));
export const agesKnown = (h: Household) => h.people.every((p) => p.age !== undefined);

/** Gross household income per month, or undefined when nobody has said. */
export function monthlyIncome(h: Household, kinds?: IncomeKind[]): number | undefined {
  const per = h.people.filter((p) => p.incomes !== undefined);
  if (per.length === 0) {
    if (h.totalMonthly === undefined) return undefined;
    if (!kinds) return h.totalMonthly;
    const earnedOnly = kinds.every((k) => EARNED.includes(k));
    if (!earnedOnly) return undefined;
    // "Is most of it from a job?" No (or no income at all) reads as no earnings, so the rules that
    // count earnings can still answer; Yes reads the whole total as earned.
    if (h.totalIsEarned === undefined) return h.totalMonthly === 0 ? 0 : undefined;
    return h.totalIsEarned ? h.totalMonthly : 0;
  }
  return per
    .flatMap((p) => p.incomes ?? [])
    .filter((i) => !kinds || kinds.includes(i.kind))
    .reduce((s, i) => s + i.monthly, 0);
}

export const has = (h: Household, kind: IncomeKind) => h.people.some((p) => p.incomes?.some((i) => i.kind === kind));
export const hasEarned = (h: Household): boolean | undefined => {
  if (h.people.some((p) => p.incomes?.some((i) => EARNED.includes(i.kind)))) return true;
  if (h.people.some((p) => p.incomes !== undefined)) return false;
  return h.totalIsEarned;
};
export const flag = (h: Household, key: "disabled" | "blind" | "pregnant" | "medicaid" | "disabilityMedicaid") =>
  h.people.some((p) => p[key] === true);

// ---- building results -----------------------------------------------------------------------

export const ok = (...why: Why[]): Result => ({ chance: "likely", why, needs: [] });
export const no = (...why: Why[]): Result => ({ chance: "unlikely", why, needs: [] });
export const maybe = (needs: Fact[], ...why: Why[]): Result => ({ chance: "maybe", why, needs: [...new Set(needs)] });

/** Compare household income to a table; unknown household or income makes it a "maybe". */
export function incomeTest(h: Household, t: Limits, amount?: number, n = size(h)): Result {
  const needs: Fact[] = [];
  if (n === 0) needs.push("household");
  if (amount === undefined) needs.push("income");
  if (amount === undefined || needs.length) return maybe(needs);
  const a = t.per === "year" ? amount * 12 : amount;
  const limit = limitFor(t, n);
  return a <= limit
    ? ok({ k: "under", amount: Math.round(a), limit, per: t.per, size: n })
    : no({ k: "over", amount: Math.round(a), limit, per: t.per, size: n });
}

/** An age-gated rule (whole years, min and max inclusive): likely when someone is in range, maybe while ages are missing. */
export function ageGate(h: Household, who: "someone" | "child", min?: number, max?: number): Result | undefined {
  if (anyAge(h, (a) => a >= (min ?? 0) && a <= (max ?? Infinity))) return undefined;
  return agesKnown(h) && h.people.length
    ? no({ k: "noone", who: who === "child" ? "child" : "adult" })
    : maybe(["ages", "household"], { k: "age", min, max, who });
}
