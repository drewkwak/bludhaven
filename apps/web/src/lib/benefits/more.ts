// The wider catalog: programs past the city guide's core 21, from the rest of the guide (rule ids
// S2_R0xx), the city's Benefits and Programs dataset (kvhd-5fmu) and state and federal agencies.
// Same contract as rules.ts: a rule never guesses. Where the remaining test is something the checkup
// doesn't ask (a work history, a diagnosis, a closed waiting list), the result is a "maybe" with the
// program's own criteria; services open to everyone, or whose test we never ask about, are "other".
import type { Fact, Household, Urgent } from "./facts";
import {
  ageGate,
  agesKnown,
  anyAge,
  flag,
  has,
  hasEarned,
  incomeTest,
  married,
  maybe,
  monthlyIncome,
  no,
  ok,
  size,
} from "./read";
import type { Program, Result, Why } from "./rules";
import * as T from "./tables";
import type { Source } from "./tables";

export type MoreId =
  | "schoolFood"
  | "summerMeals"
  | "csfp"
  | "foodPantries"
  | "nycCare"
  | "fpbp"
  | "nurseFamily"
  | "homeCare"
  | "epic"
  | "medicareSavings"
  | "nyc988"
  | "hasa"
  | "star"
  | "sche"
  | "dhe"
  | "vetExemption"
  | "unemployment"
  | "oneShotDeal"
  | "financialCounseling"
  | "childSupport"
  | "paidFamilyLeave"
  | "prenatalLeave"
  | "headStart"
  | "infantToddler"
  | "compass"
  | "faceCenters"
  | "lyfe"
  | "workforce1"
  | "syep"
  | "learnEarn"
  | "trainEarn"
  | "olderWorkers"
  | "rees"
  | "text2work"
  | "weSpeakNyc"
  | "accessARide"
  | "section8"
  | "publicHousing"
  | "housingConnect"
  | "mitchellLama"
  | "homeFirst"
  | "cnycn"
  | "floodInsurance"
  | "homebase"
  | "fheps"
  | "shelter"
  | "hudVash"
  | "cooling"
  | "bigAppleConnect"
  | "rightToCounsel"
  | "familyJustice"
  | "immigrationLegal"
  | "aps"
  | "nyConnects";

// ---- reading the wider facts ------------------------------------------------------------------

const CRIT: Why = { k: "criteria" };
/** Open to everyone, or decided by something the checkup never asks: shown with its criteria. */
const other = (): Result => ({ chance: "other", why: [CRIT], needs: [] });
/** Everything we ask is met; the rest is the program's own test. */
const check = (...why: Why[]): Result => maybe([], CRIT, ...why);

/** Whether any of these urgent needs was named; undefined until the question is answered. */
const urgent = (h: Household, ...kinds: Urgent[]): boolean | undefined => {
  const picked = h.urgent;
  return picked === undefined ? undefined : kinds.some((k) => picked.includes(k));
};
const owns = (h: Household): boolean | undefined => (h.housing === undefined ? undefined : h.housing === "own");
const inNycha = (h: Household): boolean | undefined =>
  h.housing === undefined ? undefined : h.housing === "nycha" || h.rentKind === "nycha";
/** Staying with others, in a hotel or shelter, or no steady place, as the shelter rules read it. */
const unstable = (h: Household): boolean | undefined => {
  if (urgent(h, "homeless")) return true;
  if (h.housing === "shelter" || h.housing === "withOthers" || h.housing === "hotel") return true;
  return h.housing === undefined || h.urgent === undefined ? undefined : false;
};
/** A yes on any person, a no when every person answered, otherwise unknown. */
function anyone(h: Household, key: "unemployed" | "veteran" | "disabled" | "pregnant"): boolean | undefined {
  if (h.people.some((p) => p[key] === true)) return true;
  if (key === "disabled" && h.people.some((p) => p.blind)) return true;
  return h.people.length && h.people.some((p) => p[key] !== undefined) ? false : undefined;
}
const disabled = (h: Household) => anyone(h, "disabled") ?? (has(h, "ssi") || has(h, "ssDisability") || undefined);

/** Gate on a yes/no fact: a no rules the program out, an unanswered one asks for it. */
function need(value: boolean | undefined, fact: Fact): Result | undefined {
  if (value === true) return undefined;
  return value === false ? no(CRIT) : maybe([fact], CRIT);
}

/** A yearly income line for the owners (SCHE, DHE, STAR, EPIC): the whole home's income, as asked. */
function underYear(h: Household, limit: number): Result {
  const m = monthlyIncome(h);
  if (m === undefined) return maybe(["income"], CRIT);
  const amount = Math.round(m * 12);
  const why = { amount, limit, per: "year" as const, size: size(h) };
  return amount <= limit ? ok({ k: "under", ...why }) : no({ k: "over", ...why });
}

/** Property tax help: owners only, then the program's own person test, then the income line. */
function homeTax(h: Household, person: Result | undefined, limit: number): Result {
  const own = need(owns(h), "housing");
  if (own) return own;
  if (person) return person;
  return underYear(h, limit);
}

// ---- the rules ------------------------------------------------------------------------------

const schoolFood = (h: Household) => ageGate(h, "child", 3, 21) ?? ok({ k: "age", min: 3, max: 21, who: "child" });
const summerMeals = (h: Household) => ageGate(h, "child", 0, 18) ?? ok({ k: "age", max: 18, who: "child" });
const csfp = (h: Household) => ageGate(h, "someone", 60) ?? incomeTest(h, T.CSFP, monthlyIncome(h));

function fpbp(h: Household): Result {
  if (flag(h, "medicaid") || flag(h, "disabilityMedicaid")) return no({ k: "gets", what: "medicaid" });
  return incomeTest(h, T.FAMILY_PLANNING, monthlyIncome(h));
}

function nurseFamily(h: Household): Result {
  const gate = need(anyone(h, "pregnant"), "pregnant");
  if (gate) return gate;
  if (flag(h, "medicaid") || flag(h, "disabilityMedicaid")) return ok({ k: "gets", what: "medicaid" });
  return incomeTest(h, T.NURSE_FAMILY, monthlyIncome(h));
}

function homeCare(h: Household): Result {
  const senior = anyAge(h, (a) => a >= 65);
  const dis = disabled(h);
  if (!senior && dis !== true) {
    const open: Fact[] = [];
    if (!agesKnown(h) || !h.people.length) open.push("ages");
    if (dis === undefined) open.push("disability");
    return open.length ? maybe(open, CRIT) : no(CRIT);
  }
  if (flag(h, "medicaid") || flag(h, "disabilityMedicaid")) return ok({ k: "gets", what: "medicaid" });
  return incomeTest(h, T.MEDICAID_ADULT, monthlyIncome(h));
}

function epic(h: Household): Result {
  const gate = ageGate(h, "someone", 65);
  return gate ?? underYear(h, married(h) ? T.EPIC.married : T.EPIC.single);
}

/** Medicare Savings counts only the person on Medicare and a spouse. */
function medicareSavings(h: Household): Result {
  const senior = anyAge(h, (a) => a >= 65);
  if (!senior) {
    // Under 65, Medicare comes with two years of disability benefits: possible, not checkable here.
    if (disabled(h) === true) return check();
    const gate = ageGate(h, "someone", 65);
    if (gate) return gate;
  }
  const couple = married(h);
  if (h.people.some((p) => p.rel !== "self" && p.rel !== "spouse")) return check();
  const m = monthlyIncome(h);
  if (m === undefined) return maybe(["income"], CRIT);
  const limit = couple ? T.MEDICARE_SAVINGS.couple : T.MEDICARE_SAVINGS.single;
  const amount = Math.round(Math.max(0, m - T.MEDICARE_SAVINGS.disregard));
  const why = { amount, limit, per: "month" as const, size: size(h) };
  return amount <= limit ? ok({ k: "under", ...why }) : no({ k: "over", ...why });
}

const star = (h: Household) => homeTax(h, undefined, T.STAR.limit);
const sche = (h: Household) => homeTax(h, ageGate(h, "someone", 65), T.HOMEOWNER_EXEMPTION.limit);
const dhe = (h: Household) => homeTax(h, need(disabled(h), "disability"), T.HOMEOWNER_EXEMPTION.limit);
const vetExemption = (h: Household): Result =>
  need(owns(h), "housing") ?? need(anyone(h, "veteran"), "veteran") ?? ok(CRIT);

const unemployment = (h: Household): Result => need(anyone(h, "unemployed"), "unemployed") ?? check();
const oneShotDeal = (h: Household): Result => need(urgent(h, "eviction", "shutoff", "noHeat"), "urgent") ?? check();

function childSupport(h: Household): Result {
  const kid = h.people.some((p) => p.rel !== "self" && p.rel !== "spouse" && p.age !== undefined && p.age < 21);
  if (kid) return other();
  return agesKnown(h) && h.people.length ? no(CRIT) : maybe(["ages"], CRIT);
}

const paidFamilyLeave = (h: Household): Result => need(hasEarned(h), "earned") ?? other();
const prenatalLeave = (h: Household): Result =>
  need(anyone(h, "pregnant"), "pregnant") ?? need(hasEarned(h), "earned") ?? other();

function headStart(h: Household): Result {
  const gate = ageGate(h, "child", 0, 5);
  if (gate) return gate;
  if (has(h, "cashAssistance")) return ok({ k: "gets", what: "cashAssistance" });
  if (has(h, "ssi")) return ok({ k: "gets", what: "ssi" });
  if (unstable(h)) return ok(CRIT);
  const r = incomeTest(h, T.HEAD_START, monthlyIncome(h));
  // Over the line can still qualify: foster care, temporary housing, high housing costs.
  return r.chance === "unlikely" ? check(...r.why) : r;
}

function infantToddler(h: Household): Result {
  const gate = ageGate(h, "child", 0, 2);
  if (gate) return gate;
  const r = incomeTest(h, T.INFANT_TODDLER, monthlyIncome(h));
  // Under the line, parents must also work, study or look for work: asked by the program.
  return r.chance === "likely" ? check(...r.why) : r;
}

const compass = (h: Household) => ageGate(h, "child", 5, 17) ?? ok({ k: "age", min: 5, max: 17, who: "child" });

function faceCenters(h: Household): Result {
  if (h.people.some((p) => (p.disabled === true || p.blind === true) && p.age !== undefined && p.age < 22))
    return ok(CRIT);
  const open: Fact[] = [];
  if (disabled(h) === undefined) open.push("disability");
  if (!agesKnown(h) || !h.people.length) open.push("ages");
  return open.length ? maybe(open, CRIT) : no(CRIT);
}

const lyfe = (h: Household): Result => ageGate(h, "child", 0, 3) ?? check();
const adult = (h: Household): Result | undefined => ageGate(h, "someone", 18);
const workforce1 = (h: Household): Result => adult(h) ?? ok({ k: "age", min: 18, who: "someone" });
const syep = (h: Household): Result =>
  ageGate(h, "someone", 14, 24) ?? ok({ k: "age", min: 14, max: 24, who: "someone" });
const learnEarn = (h: Household): Result => ageGate(h, "someone", 16, 21) ?? check();
const trainEarn = (h: Household): Result => ageGate(h, "someone", 16, 24) ?? check();

function olderWorkers(h: Household): Result {
  const gate = ageGate(h, "someone", 55);
  if (gate) return gate;
  const out = need(anyone(h, "unemployed"), "unemployed");
  if (out?.chance === "unlikely") return out;
  const r = incomeTest(h, T.OLDER_WORKERS, monthlyIncome(h));
  return out && r.chance === "likely" ? maybe(["unemployed"], ...r.why) : r;
}

const nycha = (h: Household): Result => need(inNycha(h), "housing") ?? ok({ k: "gets", what: "nycha" });

const accessARide = (h: Household): Result => need(disabled(h), "disability") ?? check();

function section8(h: Household): Result {
  const r = incomeTest(h, T.SECTION_8, monthlyIncome(h));
  // NYCHA's list is closed to most new applicants: under the line is still only a maybe.
  return r.chance === "likely" ? check(...r.why) : r;
}
const publicHousing = (h: Household): Result => adult(h) ?? incomeTest(h, T.PUBLIC_HOUSING, monthlyIncome(h));
const housingConnect = (h: Household): Result => adult(h) ?? incomeTest(h, T.HOUSING_CONNECT, monthlyIncome(h));
const homeFirst = (h: Household): Result => (owns(h) ? no(CRIT) : other());
const cnycn = (h: Household): Result => (owns(h) ? ok(CRIT) : other());

const homebase = (h: Household): Result => need(urgent(h, "eviction", "homeless"), "urgent") ?? ok(CRIT);

function fheps(h: Household): Result {
  const kids = anyAge(h, (a) => a < 18) || flag(h, "pregnant");
  if (!kids) return agesKnown(h) && h.people.length ? no(CRIT) : maybe(["ages", "pregnant"], CRIT);
  const out = h.housing === "shelter" || urgent(h, "eviction", "homeless");
  return need(out, "urgent") ?? check();
}

function shelter(h: Household): Result {
  const u = unstable(h);
  if (u) return ok(CRIT);
  if (u === false) return no(CRIT);
  return maybe(h.urgent === undefined ? ["urgent"] : ["housing"], CRIT);
}

const hudVash = (h: Household): Result => need(anyone(h, "veteran"), "veteran") ?? check();

function cooling(h: Household): Result {
  let income: Result;
  if (has(h, "cashAssistance")) income = ok({ k: "gets", what: "cashAssistance" });
  else if (size(h) === 1 && has(h, "ssi")) income = ok({ k: "gets", what: "ssi" });
  else income = incomeTest(h, T.COOLING, monthlyIncome(h));
  // Under the line, the household also needs someone 60+, a child under 6 or a heat-related
  // condition, and no working air conditioner under five years old.
  return income.chance === "likely" ? check(...income.why) : income;
}

function rightToCounsel(h: Household): Result {
  const gate = need(urgent(h, "eviction"), "urgent");
  if (gate) return gate;
  const r = incomeTest(h, T.FPL_200, monthlyIncome(h));
  // Over twice the poverty line still gets brief advice from a lawyer.
  return r.chance === "unlikely" ? check(...r.why) : r;
}

function nyConnects(h: Household): Result {
  if (anyAge(h, (a) => a >= 60) || disabled(h) === true) return ok(CRIT);
  return other();
}

// ---- the catalog ----------------------------------------------------------------------------

const guide = (rule: string, updated: string): Source => ({ rule, updated, guide: "1.47.0" });
const city = (updated: string): Source => ({ rule: "", updated, guide: "agency" });

export const MORE: readonly Program[] = [
  { id: "schoolFood", code: "S2R020", src: guide("S2_R020", "2024-05"), status: "open", rule: schoolFood },
  { id: "summerMeals", code: "S2R023", src: guide("S2_R023", "2024-05-02"), status: "open", rule: summerMeals },
  { id: "csfp", code: "S2R027", src: T.CSFP.src, status: "depends", rule: csfp },
  { id: "foodPantries", code: "S2R056", src: guide("S2_R056", "2024-08-30"), status: "open", rule: other },
  { id: "nycCare", src: city("2026-06"), status: "open", rule: other },
  { id: "fpbp", code: "S2R031", src: T.FAMILY_PLANNING.src, status: "depends", rule: fpbp },
  { id: "nurseFamily", code: "S2R029", src: T.NURSE_FAMILY.src, status: "open", rule: nurseFamily },
  { id: "homeCare", code: "S2R037", src: guide("S2_R037", "2026-09-30"), status: "depends", rule: homeCare },
  { id: "epic", src: T.EPIC.src, status: "depends", rule: epic },
  { id: "medicareSavings", src: T.MEDICARE_SAVINGS.src, status: "depends", rule: medicareSavings },
  { id: "nyc988", src: city("2026-06"), status: "open", rule: other },
  { id: "hasa", src: city("2026-06"), status: "depends", rule: other },
  { id: "star", code: "S2R012", src: T.STAR.src, status: "open", rule: star },
  { id: "sche", code: "S2R014", src: T.HOMEOWNER_EXEMPTION.src, status: "open", rule: sche },
  { id: "dhe", code: "S2R017", src: guide("S2_R017", "2017-12"), status: "open", rule: dhe },
  { id: "vetExemption", code: "S2R018", src: guide("S2_R018", "2024-09"), status: "open", rule: vetExemption },
  { id: "unemployment", code: "S2R021", src: guide("S2_R021", "2024-09"), status: "depends", rule: unemployment },
  { id: "oneShotDeal", src: city("2026-06"), status: "depends", rule: oneShotDeal },
  { id: "financialCounseling", code: "S2R045", src: guide("S2_R045", "2024-09"), status: "open", rule: other },
  { id: "childSupport", src: city("2026-06"), status: "open", rule: childSupport },
  { id: "paidFamilyLeave", src: city("2026-06"), status: "open", rule: paidFamilyLeave },
  { id: "prenatalLeave", src: city("2026-06"), status: "open", rule: prenatalLeave },
  { id: "headStart", code: "S2R008", src: T.HEAD_START.src, status: "open", rule: headStart },
  { id: "infantToddler", code: "S2R003", src: T.INFANT_TODDLER.src, status: "depends", rule: infantToddler },
  { id: "compass", code: "S2R009", src: guide("S2_R009", "2024-09"), status: "open", rule: compass },
  { id: "faceCenters", code: "S2R051", src: guide("S2_R051", "2024-09"), status: "open", rule: faceCenters },
  { id: "lyfe", src: city("2026-06"), status: "open", rule: lyfe },
  { id: "workforce1", code: "S2R026", src: guide("S2_R026", "2024-09"), status: "depends", rule: workforce1 },
  { id: "syep", code: "S2R030", src: guide("S2_R030", "2024-09"), status: "depends", rule: syep },
  { id: "learnEarn", code: "S2R028", src: guide("S2_R028", "2024-11-06"), status: "depends", rule: learnEarn },
  { id: "trainEarn", code: "S2R036", src: guide("S2_R036", "2024-11-06"), status: "depends", rule: trainEarn },
  { id: "olderWorkers", code: "S2R025", src: T.OLDER_WORKERS.src, status: "depends", rule: olderWorkers },
  { id: "rees", code: "S2R024", src: guide("S2_R024", "2024-09"), status: "open", rule: nycha },
  { id: "text2work", src: city("2026-06"), status: "open", rule: other },
  { id: "accessARide", src: city("2026-06"), status: "open", rule: accessARide },
  { id: "section8", code: "S2R013", src: T.SECTION_8.src, status: "depends", rule: section8 },
  { id: "publicHousing", code: "S2R035", src: T.PUBLIC_HOUSING.src, status: "depends", rule: publicHousing },
  { id: "housingConnect", code: "S2R055", src: T.HOUSING_CONNECT.src, status: "depends", rule: housingConnect },
  { id: "mitchellLama", src: city("2026-06"), status: "depends", rule: other },
  { id: "homeFirst", src: city("2026-06"), status: "depends", rule: homeFirst },
  { id: "cnycn", src: city("2026-06"), status: "open", rule: cnycn },
  { id: "floodInsurance", src: city("2026-06"), status: "open", rule: other },
  { id: "homebase", src: city("2026-06"), status: "depends", rule: homebase },
  { id: "fheps", src: city("2024-08"), status: "depends", rule: fheps },
  { id: "shelter", code: "S2R048", src: guide("S2_R048", "2024-09"), status: "open", rule: shelter },
  { id: "hudVash", src: city("2026-06"), status: "depends", rule: hudVash },
  { id: "cooling", code: "S2R033", src: T.COOLING.src, status: "depends", rule: cooling },
  { id: "bigAppleConnect", code: "S2R054", src: guide("S2_R054", "2024-05-02"), status: "open", rule: nycha },
  { id: "rightToCounsel", src: city("2026"), status: "open", rule: rightToCounsel },
  { id: "immigrationLegal", src: city("2026"), status: "open", rule: other },
  { id: "familyJustice", src: city("2026-06"), status: "open", rule: other },
  { id: "weSpeakNyc", src: city("2026-06"), status: "open", rule: other },
  { id: "nyConnects", code: "S2R047", src: guide("S2_R047", "2024-09"), status: "open", rule: nyConnects },
  { id: "aps", src: city("2026-06"), status: "open", rule: other },
];
