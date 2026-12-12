// The benefits rules: one function per program, read from the city's screening guide (NYC
// Benefits Screening Guide 1.47.0, Sept 2026). A rule never guesses: when a fact it needs is
// unanswered it returns "maybe" and names the facts that would settle it, so the next question
// can be the one that matters most.
import type { Fact, Household, IncomeKind, Person, Rel } from "./facts";
import { REGULATED } from "./facts";

// ---- income limits & thresholds (formerly tables.ts) ----------------------------------------

export interface Source {
  /** Rule id in the city's guide (S2_R007 is SNAP). */
  rule: string;
  /** When the city last changed this rule's numbers, as the guide states it. */
  updated: string;
  guide: "1.47.0";
}

/** Limits for household sizes 1 to 8, index 0 = 1 person. Monthly unless `per` says year. */
export interface Limits {
  per: "month" | "year";
  sizes: readonly number[];
  src: Source;
}

const G = "1.47.0" as const;
const lim = (per: Limits["per"], rule: string, updated: string, sizes: number[]): Limits => ({
  per, sizes, src: { rule, updated, guide: G },
});

/** Look up a household size; sizes past 8 grow by the last step, as the federal tables do. */
export function limitFor(t: Limits, size: number): number {
  const s = t.sizes;
  if (size <= s.length) return s[Math.max(0, size - 1)]!;
  const step = s[s.length - 1]! - s[s.length - 2]!;
  return s[s.length - 1]! + step * (size - s.length);
}

export const SNAP_200 = lim("month", "S2_R007", "2026-09", [2660, 3607, 4553, 5500, 6447, 7393, 8340, 9287]);
export const SNAP_150 = lim("month", "S2_R007", "2026-09", [1995, 2705, 3415, 4125, 4835, 5545, 6255, 6965]);
export const SNAP_130 = lim("month", "S2_R007", "2026-09", [1729, 2345, 2960, 3575, 4191, 4806, 5421, 6037]);
export const HEAP = lim("month", "S2_R019", "2026-02-20", [3473, 4542, 5611, 6680, 7749, 8818, 9018, 9218]);
export const WIC = lim("year", "S2_R022", "2025-07-03", [29526, 40034, 50542, 61050, 71558, 82066, 92574, 103082]);
export const FAIR_FARES = lim("year", "S2_R034", "2026-09-30", [23940, 32460, 40980, 49500, 58020, 66540, 75060, 83580]);
export const MEDICAID_PREGNANT_INFANT = lim("year", "S2_R038", "2026-04-23", [35591, 48258, 60924, 73590, 86257, 98923, 111590, 124256]);
export const MEDICAID_19_20 = lim("year", "S2_R038", "2026-04-23", [24738, 33542, 42346, 51150, 59954, 68758, 77562, 86366]);
export const MEDICAID_CHILD = lim("year", "S2_R038", "2026-04-23", [24579, 33326, 42073, 50820, 59568, 68315, 77062, 85809]);
export const MEDICAID_ADULT = lim("year", "S2_R038", "2026-04-23", [22025, 29864, 37702, 45540, 53379, 61217, 69056, 76894]);
export const ESSENTIAL_PLAN = lim("year", "S2_R058", "2026-06-18", [31920, 43280, 54640, 66000, 77360, 88720, 100080, 111440]);
export const LIFELINE = lim("year", "S2_R043", "2025-05-05", [21128, 28553, 35978, 43403, 50828, 58253, 65678, 73103]);
export const SUMMER_EBT = lim("month", "S2_R062", "2026-07", [2413, 3261, 4109, 4957, 5805, 6653, 7501, 8349]);
export const CHILD_CARE_VOUCHER = lim("month", "S2_R040", "2026-06", [6435, 6435, 7949.74, 9463.97, 10978.2, 12492.44, 12776.36, 13060.28]);
export const CASH_NEED_FAMILY = lim("month", "S2_R010", "2023-08", [460.1, 574.5, 789, 951.7, 1119.7, 1238.2, 1357.7, 1455.2]);
export const CASH_NEED_ADULTS = lim("month", "S2_R010", "2023-08", [398.1, 541.5, 675, 813.7, 955.7, 1063.2, 1214.7, 1330.2]);
const CASH_WORK_DISREGARD = 150;
const EITC = { married: [26214, 57554, 64430, 68675], single: [19104, 50434, 57310, 61555], investment: 11950, src: { rule: "S2_R006", updated: "2026-03", guide: G } as Source };
const CTC = { minIncome: 2500, maxSingle: 200000, maxMarried: 400000, src: { rule: "S2_R004", updated: "2023-03", guide: G } as Source };
const FREE_TAX_PREP = { limit: 68000, withDependents: 97000, src: { rule: "S2_R039", updated: "2026-03", guide: G } as Source };
const RENT_FREEZE = { limit: 50000, seniorAge: 62, src: { rule: "S2_R015", updated: "2022-02", guide: G } as Source };
const T = {
  SNAP_200, SNAP_150, SNAP_130, HEAP, WIC, FAIR_FARES, MEDICAID_PREGNANT_INFANT, MEDICAID_19_20,
  MEDICAID_CHILD, MEDICAID_ADULT, ESSENTIAL_PLAN, LIFELINE, SUMMER_EBT, CHILD_CARE_VOUCHER,
  CASH_NEED_FAMILY, CASH_NEED_ADULTS, CASH_WORK_DISREGARD, EITC, CTC, FREE_TAX_PREP, RENT_FREEZE,
};

export type Chance = "likely" | "maybe" | "unlikely";

/** Why a rule decided as it did, as data: the UI words it in the reader's language. */
export type Why =
  | { k: "under"; amount: number; limit: number; per: "month" | "year"; size: number; of?: "kids" }
  | { k: "over"; amount: number; limit: number; per: "month" | "year"; size: number; of?: "kids" }
  | { k: "gets"; what: "cashAssistance" | "ssi" | "medicaid" | "nycha" }
  | { k: "age"; min?: number; max?: number; who: "someone" | "child" | "you" }
  | { k: "pregnant" }
  | { k: "regulated" }
  | { k: "notRegulated" }
  /** The rent type is unknown: a rent history from DHCR, or the building's stabilized count, settles it. */
  | { k: "checkRent" }
  /** SCRIE and DRIE go to the tenant named on the lease or rent order, or one with succession rights. */
  | { k: "notOnLease" }
  | { k: "noone"; who: "child" | "adult" | "senior" | "earner" | "pregnantOrChild" | "disabled" };

export interface Result {
  chance: Chance;
  why: Why[];
  /** Facts still unanswered that could change the chance; empty when settled. */
  needs: Fact[];
}

export interface Program {
  id: ProgramId;
  /** Code in the city's Benefits and Programs dataset (kvhd-5fmu) and screening API. */
  code: string;
  src: Source;
  /** Whether immigration status matters, per the CSS Benefits Plus immigrant chart (Feb 2026). */
  status: "open" | "depends";
  rule: (h: Household) => Result;
}

export type ProgramId =
  | "snap" | "cashAssistance" | "heap" | "wic" | "summerEbt" | "medicaid" | "childHealthPlus" | "essentialPlan"
  | "eitc" | "childTaxCredit" | "careTaxCredit" | "freeTaxPrep" | "threeK" | "preK" | "childCareVoucher"
  | "fairFares" | "mtaReducedFare" | "lifeline" | "scrie" | "drie" | "idnyc";

// ---- reading the facts ----------------------------------------------------------------------

const EARNED: IncomeKind[] = ["wages", "selfEmployment", "boarder"];
const CHILD_RELS: Rel[] = ["child", "stepchild", "fosterchild", "grandchild", "sibling"];

const size = (h: Household) => h.people.length;
const head = (h: Household) => h.people.find((p) => p.rel === "self") ?? h.people[0];
const married = (h: Household) => h.people.some((p) => p.rel === "spouse");
const anyAge = (h: Household, test: (age: number) => boolean) =>
  h.people.some((p) => p.age !== undefined && test(p.age));
const agesKnown = (h: Household) => h.people.every((p) => p.age !== undefined);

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
    .flatMap((p) => p.incomes!)
    .filter((i) => !kinds || kinds.includes(i.kind))
    .reduce((s, i) => s + i.monthly, 0);
}

const has = (h: Household, kind: IncomeKind) => h.people.some((p) => p.incomes?.some((i) => i.kind === kind));
const hasEarned = (h: Household): boolean | undefined => {
  if (h.people.some((p) => p.incomes?.some((i) => EARNED.includes(i.kind)))) return true;
  if (h.people.some((p) => p.incomes !== undefined)) return false;
  return h.totalIsEarned;
};
const flag = (h: Household, key: "disabled" | "blind" | "pregnant" | "medicaid" | "disabilityMedicaid") =>
  h.people.some((p) => p[key] === true);

// ---- building results -----------------------------------------------------------------------

const ok = (...why: Why[]): Result => ({ chance: "likely", why, needs: [] });
const no = (...why: Why[]): Result => ({ chance: "unlikely", why, needs: [] });
const maybe = (needs: Fact[], ...why: Why[]): Result => ({ chance: "maybe", why, needs: [...new Set(needs)] });

/** Compare household income to a table; unknown household or income makes it a "maybe". */
function incomeTest(h: Household, t: Limits, amount?: number, n = size(h)): Result {
  const needs: Fact[] = [];
  if (n === 0) needs.push("household");
  if (amount === undefined) needs.push("income");
  if (needs.length) return maybe(needs);
  const a = t.per === "year" ? amount! * 12 : amount!;
  const limit = limitFor(t, n);
  return a <= limit
    ? ok({ k: "under", amount: Math.round(a), limit, per: t.per, size: n })
    : no({ k: "over", amount: Math.round(a), limit, per: t.per, size: n });
}

/** An age-gated rule: likely when someone is in range, maybe while ages are missing. */
function ageGate(
  h: Household,
  test: (age: number) => boolean,
  who: "someone" | "child",
  min?: number,
  max?: number,
): Result | undefined {
  if (anyAge(h, test)) return undefined;
  return agesKnown(h) && h.people.length
    ? no({ k: "noone", who: who === "child" ? "child" : "adult" })
    : maybe(["ages", "household"], { k: "age", min, max, who });
}

// ---- the rules ------------------------------------------------------------------------------

function snap(h: Household): Result {
  const all =
    h.people.length > 0 &&
    h.people.every((p) => p.incomes?.length && p.incomes.every((i) => i.kind === "ssi" || i.kind === "cashAssistance"));
  if (all) return ok({ k: "gets", what: "cashAssistance" });
  const gross = monthlyIncome(h);
  const net = gross === undefined ? undefined : gross - (h.childSupportPaid ?? 0);
  const elderOrDisabled = anyAge(h, (a) => a >= 60) || flag(h, "disabled") || flag(h, "blind");
  const care = (h.careCost ?? 0) > 0;
  if (elderOrDisabled || care) return incomeTest(h, T.SNAP_200, net);
  const earned = hasEarned(h);
  if (earned === undefined) {
    // The 200% table is the most generous: above it nothing helps, below 130% everything does.
    const r = incomeTest(h, T.SNAP_200, net);
    if (r.chance !== "likely") return r;
    const low = incomeTest(h, T.SNAP_130, net);
    return low.chance === "likely" ? low : maybe(careAsked(h) ? ["earned", "careCost"] : ["earned"], ...r.why);
  }
  const strict = incomeTest(h, earned ? T.SNAP_150 : T.SNAP_130, net);
  if (strict.chance !== "unlikely") return strict;
  // Over the strict line: still possible with care costs, someone 60+, or a disability.
  const wide = incomeTest(h, T.SNAP_200, net);
  const open: Fact[] = [];
  if (h.careCost === undefined && careAsked(h)) open.push("careCost");
  if (!agesKnown(h)) open.push("ages");
  if (!h.people.some((p) => p.disabled !== undefined)) open.push("disability");
  return wide.chance === "likely" && open.length ? maybe(open, ...strict.why) : strict;
}

function cashAssistance(h: Household): Result {
  const kids = anyAge(h, (a) => a <= 18) || flag(h, "pregnant");
  const need = kids ? T.CASH_NEED_FAMILY : T.CASH_NEED_ADULTS;
  const earned = monthlyIncome(h, ["wages", "selfEmployment", "boarder"]);
  const total = monthlyIncome(h);
  if (total === undefined || earned === undefined) return maybe(["income", "earned", "household"]);
  const workers =
    h.people.filter((p) => p.incomes?.some((i) => EARNED.includes(i.kind))).length || (earned > 0 ? 1 : 0);
  const counted = Math.max(0, earned - T.CASH_WORK_DISREGARD * workers) + (total - earned);
  const limit = limitFor(need, size(h));
  const why: Why = { k: counted < limit ? "under" : "over", amount: Math.round(counted), limit, per: "month", size: size(h) };
  return counted < limit ? ok(why) : no(why);
}

function heap(h: Household): Result {
  if (has(h, "cashAssistance")) return ok({ k: "gets", what: "cashAssistance" });
  if (size(h) === 1 && has(h, "ssi")) return ok({ k: "gets", what: "ssi" });
  return incomeTest(h, T.HEAP, monthlyIncome(h));
}

function wic(h: Household): Result {
  const eligiblePerson = flag(h, "pregnant") || anyAge(h, (a) => a < 5);
  if (!eligiblePerson) {
    if (agesKnown(h) && h.people.length && h.people.some((p) => p.pregnant !== undefined))
      return no({ k: "noone", who: "pregnantOrChild" });
    return maybe(["ages", "pregnant"], { k: "noone", who: "pregnantOrChild" });
  }
  if (flag(h, "medicaid") || flag(h, "disabilityMedicaid")) return ok({ k: "gets", what: "medicaid" });
  if (has(h, "cashAssistance")) return ok({ k: "gets", what: "cashAssistance" });
  return incomeTest(h, T.WIC, monthlyIncome(h));
}

function summerEbt(h: Household): Result {
  const gate = ageGate(h, (a) => a >= 6 && a <= 16, "child", 6, 16);
  if (gate) return gate;
  if (has(h, "cashAssistance")) return ok({ k: "gets", what: "cashAssistance" });
  if (flag(h, "medicaid") || flag(h, "disabilityMedicaid")) return ok({ k: "gets", what: "medicaid" });
  return incomeTest(h, T.SUMMER_EBT, monthlyIncome(h));
}

/** Medicaid counts the head, a spouse, and children 20 or under (the city's "household for Medicaid"). */
function medicaidSize(h: Household): number {
  return h.people.filter(
    (p) =>
      p.rel === "self" || p.rel === "spouse" || (CHILD_RELS.includes(p.rel) && (p.age === undefined || p.age <= 20)),
  ).length;
}

function medicaid(h: Household): Result {
  const n = medicaidSize(h);
  const annual = monthlyIncome(h);
  const parentPregnant = h.people.some((p) => (p.rel === "self" || p.rel === "spouse") && p.pregnant);
  if (parentPregnant) return incomeTest(h, T.MEDICAID_PREGNANT_INFANT, annual, n + 1);
  if (anyAge(h, (a) => a < 1)) return incomeTest(h, T.MEDICAID_PREGNANT_INFANT, annual, n);
  if (h.people.some((p) => CHILD_RELS.includes(p.rel) && p.age !== undefined && p.age >= 19 && p.age <= 20))
    return incomeTest(h, T.MEDICAID_19_20, annual, n);
  if (anyAge(h, (a) => a >= 1 && a <= 18)) return incomeTest(h, T.MEDICAID_CHILD, annual, n);
  const r = incomeTest(h, T.MEDICAID_ADULT, annual, n);
  if (r.chance === "unlikely" && !agesKnown(h)) return maybe(["ages", "pregnant"], ...r.why);
  return r;
}

/**
 * Medicaid counts only the head, a spouse and the children, but the income asked for is the whole
 * home's. With anyone else living there (a parent, a partner, another adult), the home's total can be
 * over the line while the family's own is under, so an "unlikely" there is only a "maybe".
 */
function medicaidShared(h: Household): Result {
  const r = medicaid(h);
  const outside = h.people.length > medicaidSize(h) && h.people.every((p) => p.incomes === undefined);
  return r.chance === "unlikely" && outside ? maybe(["income"], ...r.why) : r;
}

/** Child Health Plus covers every child under 19; below the Medicaid line the child gets Medicaid instead. */
function childHealthPlus(h: Household): Result {
  const gate = ageGate(h, (a) => a <= 18, "child", 0, 18);
  return gate ?? ok({ k: "age", max: 18, who: "child" });
}

function essentialPlan(h: Household): Result {
  const adults = h.people.filter(
    (p) => p.age !== undefined && p.age >= 19 && p.age <= 64 && !p.medicaid && !p.disabilityMedicaid,
  );
  if (!adults.length)
    return agesKnown(h) && h.people.length
      ? no({ k: "noone", who: "adult" })
      : maybe(["ages"], { k: "age", min: 19, max: 64, who: "someone" });
  return incomeTest(h, T.ESSENTIAL_PLAN, monthlyIncome(h));
}

function qualifyingChildren(h: Household): number {
  const hd = head(h);
  return h.people.filter((p) => {
    if (!CHILD_RELS.includes(p.rel) || p.age === undefined) return false;
    const younger = hd?.age === undefined || p.age < hd.age;
    return (
      (p.age <= 18 && younger) ||
      (p.fullTimeStudent === true && p.age <= 23 && younger) ||
      p.disabled === true ||
      p.blind === true
    );
  }).length;
}

function eitc(h: Household): Result {
  const earnedMonthly = monthlyIncome(h, EARNED);
  if (earnedMonthly === undefined) return maybe(["income", "earned"]);
  // "Most of it isn't from a job" can still leave some earnings, which is all the credit needs.
  const someEarned = h.totalIsEarned === false && (h.totalMonthly ?? 0) > 0 && h.people.every((p) => p.incomes === undefined);
  if (earnedMonthly <= 0) return someEarned ? maybe(["earned"]) : no({ k: "noone", who: "earner" });
  const kids = Math.min(qualifyingChildren(h), 3);
  const hd = head(h);
  if (kids === 0) {
    const ages = h.people.filter((p) => p.rel === "self" || p.rel === "spouse").map((p) => p.age);
    if (ages.some((a) => a === undefined)) return maybe(["ages"]);
    if (!ages.some((a) => a! >= 25 && a! < 65)) return no({ k: "age", min: 25, max: 64, who: "you" });
  }
  const table = married(h) ? T.EITC.married : T.EITC.single;
  const limit = table[kids]!;
  const annual = earnedMonthly * 12;
  const invest = (monthlyIncome(h, ["investment", "rental"]) ?? 0) * 12;
  const why: Why = { k: annual <= limit ? "under" : "over", amount: Math.round(annual), limit, per: "year", size: kids, of: "kids" };
  if (annual <= limit && invest <= T.EITC.investment)
    return hd && !agesKnown(h) && kids === 0 ? maybe(["ages"], why) : ok(why);
  return no(why);
}

function childTaxCredit(h: Household): Result {
  const gate = ageGate(h, (a) => a < 17, "child", 0, 16);
  if (gate) return gate;
  const m = monthlyIncome(h);
  if (m === undefined) return maybe(["income"]);
  const annual = m * 12;
  const max = married(h) ? T.CTC.maxMarried : T.CTC.maxSingle;
  if (annual < T.CTC.minIncome)
    return no({ k: "under", amount: Math.round(annual), limit: T.CTC.minIncome, per: "year", size: size(h) });
  return annual <= max
    ? ok({ k: "under", amount: Math.round(annual), limit: max, per: "year", size: size(h) })
    : no({ k: "over", amount: Math.round(annual), limit: max, per: "year", size: size(h) });
}

/** Someone whose care costs count: a child under 13, or another member with a disability. */
const careDependent = (h: Household) => anyAge(h, (a) => a < 13) || h.people.some((p) => p.rel !== "self" && (p.disabled || p.blind));
/** Care costs are worth asking only where someone could need care: not of one adult, or of adults whose ages are known. */
const careAsked = (h: Household) => careDependent(h) || (!agesKnown(h) && h.people.length > 1);

function careTaxCredit(h: Household): Result {
  const dependent = careDependent(h);
  if (!dependent) return agesKnown(h) && h.people.length ? no({ k: "noone", who: "child" }) : maybe(["ages"]);
  if (h.careCost === undefined) return maybe(["careCost"]);
  if (h.careCost <= 0) return no({ k: "noone", who: "child" });
  const earned = hasEarned(h);
  return earned === undefined ? maybe(["earned"]) : earned ? ok() : no({ k: "noone", who: "earner" });
}

function freeTaxPrep(h: Household): Result {
  const m = monthlyIncome(h);
  if (m === undefined) return maybe(["income"]);
  const annual = m * 12;
  const deps = h.people.some((p) => p.rel === "child" || p.rel === "stepchild" || p.rel === "fosterchild");
  const limit = deps ? T.FREE_TAX_PREP.withDependents : T.FREE_TAX_PREP.limit;
  const why: Why = { k: annual <= limit ? "under" : "over", amount: Math.round(annual), limit, per: "year", size: size(h) };
  return annual <= limit ? ok(why) : no(why);
}

const threeK = (h: Household): Result =>
  ageGate(h, (a) => a === 3, "child", 3, 3) ?? ok({ k: "age", min: 3, max: 3, who: "child" });
const preK = (h: Household): Result =>
  ageGate(h, (a) => a === 4, "child", 4, 4) ?? ok({ k: "age", min: 4, max: 4, who: "child" });

function childCareVoucher(h: Household): Result {
  const child =
    anyAge(h, (a) => a <= 13) || h.people.some((p) => (p.disabled || p.blind) && p.age !== undefined && p.age <= 19);
  if (!child) return agesKnown(h) && h.people.length ? no({ k: "noone", who: "child" }) : maybe(["ages"]);
  if (has(h, "cashAssistance")) return ok({ k: "gets", what: "cashAssistance" });
  return incomeTest(h, T.CHILD_CARE_VOUCHER, monthlyIncome(h));
}

function fairFares(h: Household): Result {
  const gate = ageGate(h, (a) => a >= 18 && a <= 64, "someone", 18, 64);
  return gate ?? incomeTest(h, T.FAIR_FARES, monthlyIncome(h));
}

function mtaReducedFare(h: Household): Result {
  if (anyAge(h, (a) => a >= 65)) return ok({ k: "age", min: 65, who: "someone" });
  if (flag(h, "disabled") || flag(h, "blind") || flag(h, "disabilityMedicaid") || has(h, "ssi")) return ok();
  const open: Fact[] = [];
  if (!agesKnown(h)) open.push("ages");
  if (!h.people.some((p) => p.disabled !== undefined)) open.push("disability");
  return open.length ? maybe(open) : no({ k: "noone", who: "senior" });
}

function lifeline(h: Household): Result {
  if (flag(h, "medicaid") || flag(h, "disabilityMedicaid")) return ok({ k: "gets", what: "medicaid" });
  if (has(h, "ssi") || has(h, "veteran") || has(h, "ssSurvivor")) return ok({ k: "gets", what: "ssi" });
  if (h.housing === "nycha" || h.rentKind === "nycha") return ok({ k: "gets", what: "nycha" });
  return incomeTest(h, T.LIFELINE, monthlyIncome(h));
}

/**
 * SCRIE (62+) and DRIE (disability income) share the regulated-rental, lease and $50,000 tests
 * (guide S2_R015 and S2_R005). The applicant must be named on the lease or rent order, or hold
 * succession rights, so a roommate, subtenant or relative living with the leaseholder is asked
 * about the lease only once the apartment could qualify. SCRIE leaves gifts out of income; DRIE
 * counts everything, and its list of apartment types has no rent-regulated hotel units.
 */
function rentFreeze(
  h: Household,
  who: (p: Person) => boolean | undefined,
  need: Fact,
  kinds: readonly string[],
  skip: IncomeKind[],
): Result {
  const hd = head(h);
  const qualifies = hd ? who(hd) : undefined;
  if (qualifies === false) return no({ k: "noone", who: need === "ages" ? "senior" : "disabled" });
  const open: Fact[] = [];
  if (qualifies === undefined) open.push(need);
  if (h.housing === undefined) open.push("housing");
  else if (h.housing !== "rent") return no({ k: "notRegulated" });
  const unsure = h.rentKind === "unsure";
  if (h.rentKind === undefined) open.push("rentKind");
  else if (!unsure && !kinds.includes(h.rentKind)) return no({ k: "notRegulated" });
  if (h.rentKind !== undefined) {
    if (h.onLease === false) return no({ k: "notOnLease" });
    if (h.onLease === undefined) open.push("onLease");
  }
  const m = monthlyIncome(h, undefined);
  const left = skip.length ? (monthlyIncome(h, skip) ?? 0) : 0;
  if (m === undefined) open.push("income");
  if (open.length) return maybe(open, ...(unsure ? [{ k: "checkRent" } as const] : []));
  const annual = (m! - left) * 12;
  const why: Why = { k: annual <= T.RENT_FREEZE.limit ? "under" : "over", amount: Math.round(annual), limit: T.RENT_FREEZE.limit, per: "year", size: size(h) };
  if (annual > T.RENT_FREEZE.limit) return no(why);
  return unsure ? maybe([], { k: "checkRent" }, why) : ok({ k: "regulated" }, why);
}

/** DRIE's apartment types (guide S2_R005): SCRIE's without rent-regulated hotel units. */
const DRIE_KINDS = REGULATED.filter((k) => k !== "regulatedHotel");

const DISABILITY_INCOME: IncomeKind[] = ["ssi", "ssDisability", "veteran"];
const scrie = (h: Household) =>
  rentFreeze(h, (p) => (p.age === undefined ? undefined : p.age >= T.RENT_FREEZE.seniorAge), "ages", REGULATED, ["gifts"]);
const drie = (h: Household) =>
  rentFreeze(
    h,
    (p) =>
      p.incomes === undefined && p.disabilityMedicaid === undefined
        ? undefined
        : (p.incomes ?? []).some((i) => DISABILITY_INCOME.includes(i.kind)) || p.disabilityMedicaid === true,
    "disability",
    DRIE_KINDS,
    [],
  );

const idnyc = (h: Household): Result =>
  anyAge(h, (a) => a >= 10) || h.people.some((p) => p.rel === "self")
    ? ok({ k: "age", min: 10, who: "someone" })
    : maybe(["ages"]);

// ---- the catalog ----------------------------------------------------------------------------

const src = (rule: string, updated: string): Source => ({ rule, updated, guide: "1.47.0" });

/** Programs in the order a list shows them when nothing else ranks them. */
export const PROGRAMS: readonly Program[] = [
  { id: "snap", code: "S2R007", src: T.SNAP_150.src, status: "depends", rule: snap },
  { id: "eitc", code: "S2R006", src: T.EITC.src, status: "depends", rule: eitc },
  { id: "childTaxCredit", code: "S2R004", src: T.CTC.src, status: "depends", rule: childTaxCredit },
  { id: "careTaxCredit", code: "S2R001", src: src("S2_R001", "2023-03"), status: "depends", rule: careTaxCredit },
  { id: "freeTaxPrep", code: "S2R039", src: T.FREE_TAX_PREP.src, status: "open", rule: freeTaxPrep },
  { id: "medicaid", code: "S2R038", src: T.MEDICAID_ADULT.src, status: "depends", rule: medicaidShared },
  { id: "childHealthPlus", code: "S2R057", src: src("S2_R057", "2024-10-21"), status: "open", rule: childHealthPlus },
  { id: "essentialPlan", code: "S2R058", src: T.ESSENTIAL_PLAN.src, status: "depends", rule: essentialPlan },
  { id: "wic", code: "S2R022", src: T.WIC.src, status: "open", rule: wic },
  { id: "summerEbt", code: "S2R062", src: T.SUMMER_EBT.src, status: "open", rule: summerEbt },
  { id: "heap", code: "S2R019", src: T.HEAP.src, status: "depends", rule: heap },
  { id: "fairFares", code: "S2R034", src: T.FAIR_FARES.src, status: "open", rule: fairFares },
  { id: "mtaReducedFare", code: "S2R061", src: src("S2_R061", "2026-05"), status: "open", rule: mtaReducedFare },
  { id: "lifeline", code: "S2R043", src: T.LIFELINE.src, status: "depends", rule: lifeline },
  { id: "threeK", code: "S2R085", src: src("S2_R085", "2021-07"), status: "open", rule: threeK },
  { id: "preK", code: "S2R016", src: src("S2_R016", "2019-03"), status: "open", rule: preK },
  { id: "childCareVoucher", code: "S2R040", src: T.CHILD_CARE_VOUCHER.src, status: "depends", rule: childCareVoucher },
  { id: "cashAssistance", code: "S2R010", src: T.CASH_NEED_FAMILY.src, status: "depends", rule: cashAssistance },
  { id: "scrie", code: "S2R015", src: T.RENT_FREEZE.src, status: "depends", rule: scrie },
  { id: "drie", code: "S2R005", src: src("S2_R005", "2022-02"), status: "depends", rule: drie },
  { id: "idnyc", code: "S2R032", src: src("S2_R032", "2019-03"), status: "open", rule: idnyc },
];
