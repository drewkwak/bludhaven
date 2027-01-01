// Turning a tap on a question into household facts. Pure, so the checkup screen stays a thin view
// and each answer can be tested. A "no" is written to every person, so the rules read the fact as
// answered; a "yes" is written to the person answering, the head of household.
import type { Fact, Household, Person, Rel, Urgent } from "./facts";

export type YesNoFact = "pregnant" | "disability" | "medicaid" | "unemployed" | "married" | "onLease" | "veteran";

const KEY = { pregnant: "pregnant", disability: "disabled", medicaid: "medicaid", unemployed: "unemployed", veteran: "veteran" } as const;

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

/** The urgent needs a person picked; none of them is an answer too. */
export function answerUrgent(h: Household, picked: readonly Urgent[]): Household {
  return { ...h, urgent: [...picked] };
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
  const has = (f: (p: Person) => unknown) => h.people.some((p) => f(p) !== undefined);
  const set = (v: unknown) => v !== undefined;
  const checks: [Fact, boolean][] = [
    ["household", h.people.length > 0],
    ["ages", h.people.length > 0 && h.people.every((p) => p.age !== undefined)],
    ["income", set(h.totalMonthly) || has((p) => p.incomes)],
    ["earned", set(h.totalIsEarned)],
    ["housing", set(h.housing)],
    ["rentKind", set(h.rentKind)],
    ["onLease", set(h.onLease)],
    ["careCost", set(h.careCost)],
    ["pregnant", has((p) => p.pregnant)],
    ["disability", has((p) => p.disabled)],
    ["medicaid", has((p) => p.medicaid)],
    ["unemployed", has((p) => p.unemployed)],
    ["urgent", set(h.urgent)],
    ["veteran", has((p) => p.veteran)],
  ];
  return checks.filter(([, yes]) => yes).map(([f]) => f);
}
