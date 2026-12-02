// Turning a tap on a question into household facts. Pure, so the checkup screen stays a thin view
// and each answer can be tested. A "no" is written to every person, so the rules read the fact as
// answered; a "yes" is written to the person answering, the head of household.
import type { Fact, Household, Person, Rel } from "./facts";

export type YesNoFact = "pregnant" | "disability" | "medicaid" | "unemployed" | "married" | "onLease";

const KEY = { pregnant: "pregnant", disability: "disabled", medicaid: "medicaid", unemployed: "unemployed" } as const;

export function answerYesNo(h: Household, fact: YesNoFact, yes: boolean): Household {
  if (fact === "onLease") return { ...h, onLease: yes };
  if (fact === "married") {
    // Marriage changes who counts for Medicaid: a partner becomes a spouse, or a spouse a partner.
    const from: Rel = yes ? "partner" : "spouse";
    const to: Rel = yes ? "spouse" : "partner";
    return { ...h, people: h.people.map((p) => (p.rel === from ? { ...p, rel: to } : p)) };
  }
  const key = KEY[fact];
  const people = h.people.length ? h.people : [{ rel: "self" as const }];
  const head = people.findIndex((p) => p.rel === "self");
  return { ...h, people: people.map((p, i) => ({ ...p, [key]: yes && i === Math.max(head, 0) })) };
}

/** A typed amount: digits only, so "$1,900" and "1900" read the same; empty is unanswered. */
export function readAmount(text: string): number | undefined {
  const digits = text.replace(/[^\d.]/g, "");
  if (!digits) return undefined;
  const n = Math.round(Number(digits));
  return Number.isFinite(n) ? n : undefined;
}

/** A typed age, 0 to 120; anything else is unanswered. */
export function readAge(text: string): number | undefined {
  const n = readAmount(text);
  return n !== undefined && n <= 120 ? n : undefined;
}

/** Facts this household already answers, so a question is never asked twice. */
export function answered(h: Household): Fact[] {
  const out: Fact[] = [];
  const has = (f: (p: Person) => unknown) => h.people.some((p) => f(p) !== undefined);
  if (h.people.length) out.push("household");
  if (h.people.length && h.people.every((p) => p.age !== undefined)) out.push("ages");
  if (h.totalMonthly !== undefined || has((p) => p.incomes)) out.push("income");
  if (h.totalIsEarned !== undefined) out.push("earned");
  if (h.housing !== undefined) out.push("housing");
  if (h.rentKind !== undefined) out.push("rentKind");
  if (h.onLease !== undefined) out.push("onLease");
  if (h.careCost !== undefined) out.push("careCost");
  if (has((p) => p.pregnant)) out.push("pregnant");
  if (has((p) => p.disabled)) out.push("disability");
  if (has((p) => p.medicaid)) out.push("medicaid");
  if (has((p) => p.unemployed)) out.push("unemployed");
  return out;
}
