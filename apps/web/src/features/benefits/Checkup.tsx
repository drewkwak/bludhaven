// The benefits checkup. Desktop: one question at a time in a left pane, every program in a live
// table on the right, nothing scrolling but the panes. Phone: the same two halves as tabs, with the
// running count kept in a bar under the questions. The question shown is the one that settles the
// most "maybe" programs (engine.ts). Answers live only in this component's state: nothing is
// stored, sent or put in the URL.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { answered, answerUrgent, answerYesNo, readAge, readAmount } from "../../lib/benefits/answer";
import { nextQuestion, screen, type Screened } from "../../lib/benefits/engine";
import type { Fact, Household, Housing, Person, RentKind, Urgent } from "../../lib/benefits/facts";
import { programLink, type Link } from "../../lib/benefits/links";
import type { ProgramId, Why } from "../../lib/benefits/rules";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { listSep } from "../../lib/andList";

type Area = "food" | "health" | "money" | "kids" | "work" | "transit" | "home" | "support";

/**
 * Each program's name, one-line description and the tab it sits under; `who` is the program's own
 * criteria line, shown where the checkup can't settle the rest.
 */
const P: Record<ProgramId, { name: () => string; what: () => string; who?: () => string; area: Area }> = {
  snap: { name: m.benefits_p_snap, what: m.benefits_d_snap, area: "food" },
  wic: { name: m.benefits_p_wic, what: m.benefits_d_wic, area: "food" },
  summerEbt: { name: m.benefits_p_summerEbt, what: m.benefits_d_summerEbt, area: "food" },
  medicaid: { name: m.benefits_p_medicaid, what: m.benefits_d_medicaid, area: "health" },
  childHealthPlus: { name: m.benefits_p_childHealthPlus, what: m.benefits_d_childHealthPlus, area: "health" },
  essentialPlan: { name: m.benefits_p_essentialPlan, what: m.benefits_d_essentialPlan, area: "health" },
  cashAssistance: { name: m.benefits_p_cashAssistance, what: m.benefits_d_cashAssistance, area: "money" },
  eitc: { name: m.benefits_p_eitc, what: m.benefits_d_eitc, area: "money" },
  childTaxCredit: { name: m.benefits_p_childTaxCredit, what: m.benefits_d_childTaxCredit, area: "money" },
  careTaxCredit: { name: m.benefits_p_careTaxCredit, what: m.benefits_d_careTaxCredit, area: "money" },
  freeTaxPrep: { name: m.benefits_p_freeTaxPrep, what: m.benefits_d_freeTaxPrep, area: "money" },
  threeK: { name: m.benefits_p_threeK, what: m.benefits_d_threeK, area: "kids" },
  preK: { name: m.benefits_p_preK, what: m.benefits_d_preK, area: "kids" },
  childCareVoucher: { name: m.benefits_p_childCareVoucher, what: m.benefits_d_childCareVoucher, area: "kids" },
  fairFares: { name: m.benefits_p_fairFares, what: m.benefits_d_fairFares, area: "transit" },
  mtaReducedFare: { name: m.benefits_p_mtaReducedFare, what: m.benefits_d_mtaReducedFare, area: "transit" },
  heap: { name: m.benefits_p_heap, what: m.benefits_d_heap, area: "home" },
  lifeline: { name: m.benefits_p_lifeline, what: m.benefits_d_lifeline, area: "home" },
  scrie: { name: m.benefits_p_scrie, what: m.benefits_d_scrie, area: "home" },
  drie: { name: m.benefits_p_drie, what: m.benefits_d_drie, area: "home" },
  idnyc: { name: m.benefits_p_idnyc, what: m.benefits_d_idnyc, area: "support" },
  schoolFood: { name: m.benefits_p_schoolFood, what: m.benefits_d_schoolFood, who: m.benefits_w_schoolFood, area: "food" },
  summerMeals: { name: m.benefits_p_summerMeals, what: m.benefits_d_summerMeals, who: m.benefits_w_summerMeals, area: "food" },
  csfp: { name: m.benefits_p_csfp, what: m.benefits_d_csfp, who: m.benefits_w_csfp, area: "food" },
  foodPantries: { name: m.benefits_p_foodPantries, what: m.benefits_d_foodPantries, who: m.benefits_w_foodPantries, area: "food" },
  nycCare: { name: m.benefits_p_nycCare, what: m.benefits_d_nycCare, who: m.benefits_w_nycCare, area: "health" },
  fpbp: { name: m.benefits_p_fpbp, what: m.benefits_d_fpbp, who: m.benefits_w_fpbp, area: "health" },
  nurseFamily: { name: m.benefits_p_nurseFamily, what: m.benefits_d_nurseFamily, who: m.benefits_w_nurseFamily, area: "health" },
  homeCare: { name: m.benefits_p_homeCare, what: m.benefits_d_homeCare, who: m.benefits_w_homeCare, area: "health" },
  epic: { name: m.benefits_p_epic, what: m.benefits_d_epic, who: m.benefits_w_epic, area: "health" },
  medicareSavings: { name: m.benefits_p_medicareSavings, what: m.benefits_d_medicareSavings, who: m.benefits_w_medicareSavings, area: "health" },
  nyc988: { name: m.benefits_p_nyc988, what: m.benefits_d_nyc988, who: m.benefits_w_nyc988, area: "health" },
  hasa: { name: m.benefits_p_hasa, what: m.benefits_d_hasa, who: m.benefits_w_hasa, area: "health" },
  qhp: { name: m.benefits_p_qhp, what: m.benefits_d_qhp, who: m.benefits_w_qhp, area: "health" },
  star: { name: m.benefits_p_star, what: m.benefits_d_star, who: m.benefits_w_star, area: "money" },
  sche: { name: m.benefits_p_sche, what: m.benefits_d_sche, who: m.benefits_w_sche, area: "money" },
  dhe: { name: m.benefits_p_dhe, what: m.benefits_d_dhe, who: m.benefits_w_dhe, area: "money" },
  vetExemption: { name: m.benefits_p_vetExemption, what: m.benefits_d_vetExemption, who: m.benefits_w_vetExemption, area: "money" },
  unemployment: { name: m.benefits_p_unemployment, what: m.benefits_d_unemployment, who: m.benefits_w_unemployment, area: "money" },
  oneShotDeal: { name: m.benefits_p_oneShotDeal, what: m.benefits_d_oneShotDeal, who: m.benefits_w_oneShotDeal, area: "money" },
  financialCounseling: { name: m.benefits_p_financialCounseling, what: m.benefits_d_financialCounseling, who: m.benefits_w_financialCounseling, area: "money" },
  childSupport: { name: m.benefits_p_childSupport, what: m.benefits_d_childSupport, who: m.benefits_w_childSupport, area: "money" },
  paidFamilyLeave: { name: m.benefits_p_paidFamilyLeave, what: m.benefits_d_paidFamilyLeave, who: m.benefits_w_paidFamilyLeave, area: "money" },
  prenatalLeave: { name: m.benefits_p_prenatalLeave, what: m.benefits_d_prenatalLeave, who: m.benefits_w_prenatalLeave, area: "money" },
  headStart: { name: m.benefits_p_headStart, what: m.benefits_d_headStart, who: m.benefits_w_headStart, area: "kids" },
  infantToddler: { name: m.benefits_p_infantToddler, what: m.benefits_d_infantToddler, who: m.benefits_w_infantToddler, area: "kids" },
  compass: { name: m.benefits_p_compass, what: m.benefits_d_compass, who: m.benefits_w_compass, area: "kids" },
  faceCenters: { name: m.benefits_p_faceCenters, what: m.benefits_d_faceCenters, who: m.benefits_w_faceCenters, area: "kids" },
  lyfe: { name: m.benefits_p_lyfe, what: m.benefits_d_lyfe, who: m.benefits_w_lyfe, area: "kids" },
  workforce1: { name: m.benefits_p_workforce1, what: m.benefits_d_workforce1, who: m.benefits_w_workforce1, area: "work" },
  syep: { name: m.benefits_p_syep, what: m.benefits_d_syep, who: m.benefits_w_syep, area: "work" },
  learnEarn: { name: m.benefits_p_learnEarn, what: m.benefits_d_learnEarn, who: m.benefits_w_learnEarn, area: "work" },
  trainEarn: { name: m.benefits_p_trainEarn, what: m.benefits_d_trainEarn, who: m.benefits_w_trainEarn, area: "work" },
  olderWorkers: { name: m.benefits_p_olderWorkers, what: m.benefits_d_olderWorkers, who: m.benefits_w_olderWorkers, area: "work" },
  rees: { name: m.benefits_p_rees, what: m.benefits_d_rees, who: m.benefits_w_rees, area: "work" },
  text2work: { name: m.benefits_p_text2work, what: m.benefits_d_text2work, who: m.benefits_w_text2work, area: "work" },
  accessARide: { name: m.benefits_p_accessARide, what: m.benefits_d_accessARide, who: m.benefits_w_accessARide, area: "transit" },
  ferryDiscount: { name: m.benefits_p_ferryDiscount, what: m.benefits_d_ferryDiscount, who: m.benefits_w_ferryDiscount, area: "transit" },
  section8: { name: m.benefits_p_section8, what: m.benefits_d_section8, who: m.benefits_w_section8, area: "home" },
  publicHousing: { name: m.benefits_p_publicHousing, what: m.benefits_d_publicHousing, who: m.benefits_w_publicHousing, area: "home" },
  housingConnect: { name: m.benefits_p_housingConnect, what: m.benefits_d_housingConnect, who: m.benefits_w_housingConnect, area: "home" },
  mitchellLama: { name: m.benefits_p_mitchellLama, what: m.benefits_d_mitchellLama, who: m.benefits_w_mitchellLama, area: "home" },
  homeFirst: { name: m.benefits_p_homeFirst, what: m.benefits_d_homeFirst, who: m.benefits_w_homeFirst, area: "home" },
  cnycn: { name: m.benefits_p_cnycn, what: m.benefits_d_cnycn, who: m.benefits_w_cnycn, area: "home" },
  floodInsurance: { name: m.benefits_p_floodInsurance, what: m.benefits_d_floodInsurance, who: m.benefits_w_floodInsurance, area: "home" },
  homebase: { name: m.benefits_p_homebase, what: m.benefits_d_homebase, who: m.benefits_w_homebase, area: "home" },
  fheps: { name: m.benefits_p_fheps, what: m.benefits_d_fheps, who: m.benefits_w_fheps, area: "home" },
  shelter: { name: m.benefits_p_shelter, what: m.benefits_d_shelter, who: m.benefits_w_shelter, area: "home" },
  hudVash: { name: m.benefits_p_hudVash, what: m.benefits_d_hudVash, who: m.benefits_w_hudVash, area: "home" },
  cooling: { name: m.benefits_p_cooling, what: m.benefits_d_cooling, who: m.benefits_w_cooling, area: "home" },
  bigAppleConnect: { name: m.benefits_p_bigAppleConnect, what: m.benefits_d_bigAppleConnect, who: m.benefits_w_bigAppleConnect, area: "home" },
  broadband: { name: m.benefits_p_broadband, what: m.benefits_d_broadband, who: m.benefits_w_broadband, area: "home" },
  weSpeakNyc: { name: m.benefits_p_weSpeakNyc, what: m.benefits_d_weSpeakNyc, who: m.benefits_w_weSpeakNyc, area: "support" },
  rightToCounsel: { name: m.benefits_p_rightToCounsel, what: m.benefits_d_rightToCounsel, who: m.benefits_w_rightToCounsel, area: "support" },
  familyJustice: { name: m.benefits_p_familyJustice, what: m.benefits_d_familyJustice, who: m.benefits_w_familyJustice, area: "support" },
  immigrationLegal: { name: m.benefits_p_immigrationLegal, what: m.benefits_d_immigrationLegal, who: m.benefits_w_immigrationLegal, area: "support" },
  aps: { name: m.benefits_p_aps, what: m.benefits_d_aps, who: m.benefits_w_aps, area: "support" },
  nyConnects: { name: m.benefits_p_nyConnects, what: m.benefits_d_nyConnects, who: m.benefits_w_nyConnects, area: "support" },
};

const AREAS: [Area | "all", () => string][] = [
  ["all", m.benefits_area_all],
  ["food", m.benefits_area_food],
  ["health", m.benefits_area_health],
  ["money", m.benefits_area_money],
  ["kids", m.benefits_area_kids],
  ["work", m.benefits_area_work],
  ["transit", m.benefits_area_transit],
  ["home", m.benefits_area_home],
  ["support", m.benefits_area_support],
];

const FACT: Record<Fact, () => string> = {
  household: m.benefits_f_household,
  ages: m.benefits_f_ages,
  income: m.benefits_f_income,
  earned: m.benefits_f_earned,
  housing: m.benefits_f_housing,
  rentKind: m.benefits_f_rentKind,
  onLease: m.benefits_f_onLease,
  careCost: m.benefits_f_careCost,
  pregnant: m.benefits_f_pregnant,
  disability: m.benefits_f_disability,
  medicaid: m.benefits_f_medicaid,
  married: m.benefits_f_married,
  unemployed: m.benefits_f_unemployed,
  urgent: m.benefits_f_urgent,
  veteran: m.benefits_f_veteran,
};

const ASK: Record<Fact, () => string> = {
  household: m.benefits_q_household,
  ages: m.benefits_q_ages,
  income: m.benefits_q_income,
  earned: m.benefits_q_earned,
  housing: m.benefits_q_housing,
  rentKind: m.benefits_q_rentKind,
  onLease: m.benefits_q_onLease,
  careCost: m.benefits_q_careCost,
  pregnant: m.benefits_q_pregnant,
  disability: m.benefits_q_disability,
  medicaid: m.benefits_q_medicaid,
  married: m.benefits_q_married,
  unemployed: m.benefits_q_unemployed,
  urgent: m.benefits_q_urgent,
  veteran: m.benefits_q_veteran,
};

const HINT: Partial<Record<Fact, () => string>> = {
  income: m.benefits_q_income_hint,
  disability: m.benefits_h_disability,
  medicaid: m.benefits_h_medicaid,
  careCost: m.benefits_h_careCost,
  rentKind: m.benefits_h_rentKind,
  onLease: m.benefits_h_onLease,
  urgent: m.benefits_h_urgent,
};

const LINK: Record<Link["kind"], () => string> = {
  access: m.benefits_apply_site,
  apply: m.benefits_link_apply,
  info: m.benefits_link_info,
};

/** Lowercase without accents, so "medicaid" finds "Medicaid" and "credito" finds "crédito". */
const fold = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

const URGENT: [Urgent, () => string][] = [
  ["eviction", m.benefits_u_eviction],
  ["shutoff", m.benefits_u_shutoff],
  ["homeless", m.benefits_u_homeless],
  ["noFood", m.benefits_u_noFood],
];

/** The urgent needs picked, as one line; undefined until the question is answered. */
function urgentText(picked: Urgent[] | undefined): string | undefined {
  if (picked === undefined) return undefined;
  if (!picked.length) return m.benefits_none();
  return URGENT.filter(([k]) => picked.includes(k))
    .map(([, l]) => l())
    .join(listSep());
}

const HOUSING: [Housing, () => string][] = [
  ["rent", m.benefits_h_rent],
  ["nycha", m.benefits_h_nycha],
  ["own", m.benefits_h_own],
  ["shelter", m.benefits_h_shelter],
  ["withOthers", m.benefits_h_withOthers],
];

const RENT_KIND: [RentKind, () => string][] = [
  ["stabilized", m.benefits_rk_stabilized],
  ["controlled", m.benefits_rk_controlled],
  ["mitchellLama", m.benefits_rk_mitchellLama],
  ["market", m.benefits_rk_market],
  ["unsure", m.benefits_rk_unsure],
];

const REL_ADD: [Person["rel"], () => string][] = [
  ["spouse", m.benefits_rel_spouse],
  ["child", m.benefits_rel_child],
  ["other", m.benefits_rel_other],
];

const YES_NO: [boolean, () => string][] = [
  [true, m.benefits_yes],
  [false, m.benefits_no],
];

/** Rows in "Your answers": the facts most rules read, in the order people think of them. */
const ANSWER_ROWS: Fact[] = [
  "household", "income", "earned", "housing", "urgent", "rentKind", "onLease", "careCost", "pregnant", "disability", "medicaid", "veteran",
];

const money = (n: number) =>
  new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function whyText(w: Why, id: ProgramId): string {
  switch (w.k) {
    case "under":
    case "over": {
      const p = { amount: money(w.amount), limit: money(w.limit), size: String(w.size) };
      if (w.of === "kids") return w.k === "under" ? m.benefits_why_under_kids(p) : m.benefits_why_over_kids(p);
      if (w.k === "under") return w.per === "month" ? m.benefits_why_under_month(p) : m.benefits_why_under_year(p);
      return w.per === "month" ? m.benefits_why_over_month(p) : m.benefits_why_over_year(p);
    }
    case "gets":
      return {
        cashAssistance: m.benefits_why_gets_cash,
        ssi: m.benefits_why_gets_ssi,
        medicaid: m.benefits_why_gets_medicaid,
        nycha: m.benefits_why_gets_nycha,
      }[w.what]();
    case "age":
      if (w.min !== undefined && w.min === w.max) return m.benefits_why_age_exact({ n: String(w.min) });
      if (w.min !== undefined && w.max !== undefined && w.min > 0)
        return m.benefits_why_age_range({ min: String(w.min), max: String(w.max) });
      if (w.max !== undefined) return m.benefits_why_age_max({ max: String(w.max) });
      return m.benefits_why_age_min({ min: String(w.min ?? 0) });
    case "pregnant":
      return m.benefits_why_pregnant();
    case "regulated":
      return m.benefits_why_regulated();
    case "notRegulated":
      return m.benefits_why_not_regulated();
    case "checkRent":
      return m.benefits_why_check_rent();
    case "notOnLease":
      return m.benefits_why_not_on_lease();
    case "noone":
      return {
        child: m.benefits_why_noone_child,
        adult: m.benefits_why_noone_adult,
        senior: m.benefits_why_noone_senior,
        earner: m.benefits_why_noone_earner,
        pregnantOrChild: m.benefits_why_noone_pregnant_child,
        disabled: m.benefits_why_noone_disabled,
      }[w.who]();
    case "criteria":
      return P[id].who?.() ?? "";
  }
}

/** The deciding reason, or what would settle a maybe. */
function reason(r: Screened): string {
  if (r.chance === "maybe" && r.needs.length)
    return m.benefits_needs({ facts: r.needs.map((f) => FACT[f]().toLowerCase()).join(listSep()) });
  // A program's own criteria say more than the income line it passed on the way.
  const why = r.why.some((w) => w.k === "criteria") ? r.why.filter((w) => w.k === "criteria") : r.why;
  return why
    .map((w) => whyText(w, r.program.id))
    .filter(Boolean)
    .join(" · ");
}

/** What the household has said about a fact, for "Your answers". */
function known(h: Household, f: Fact): string | undefined {
  switch (f) {
    case "household": {
      if (!h.people.length) return undefined;
      const ages = h.people.map((p) => p.age).filter((a) => a !== undefined);
      const n = h.people.length === 1 ? m.benefits_one_person() : m.benefits_people({ n: String(h.people.length) });
      return ages.length ? `${n} · ${m.benefits_ages_list({ ages: ages.join(listSep()) })}` : n;
    }
    case "income":
      return h.totalMonthly === undefined ? undefined : `${money(h.totalMonthly)} ${m.benefits_per_month()}`;
    case "earned":
      return h.totalIsEarned === undefined ? undefined : h.totalIsEarned ? m.benefits_yes() : m.benefits_no();
    case "housing":
      return HOUSING.find(([k]) => k === h.housing)?.[1]();
    case "rentKind":
      return RENT_KIND.find(([k]) => k === h.rentKind)?.[1]();
    case "onLease":
      return h.onLease === undefined ? undefined : h.onLease ? m.benefits_yes() : m.benefits_no();
    case "careCost":
      return h.careCost === undefined ? undefined : h.careCost ? money(h.careCost) : m.benefits_none();
    case "urgent":
      return urgentText(h.urgent);
    case "pregnant":
    case "disability":
    case "medicaid":
    case "veteran": {
      const key = f === "disability" ? "disabled" : f;
      if (!h.people.some((p) => p[key] !== undefined)) return undefined;
      return h.people.some((p) => p[key]) ? m.benefits_yes() : m.benefits_no();
    }
    default:
      return undefined;
  }
}

const START: Household = { people: [{ rel: "self" }] };

/** Programs whose name, summary or criteria hold every typed word, accents ignored. */
function filterPrograms(results: Screened[], find: string): Screened[] {
  const words = fold(find).split(/\s+/).filter(Boolean);
  if (!words.length) return results;
  return results.filter((r) => {
    const p = P[r.program.id];
    const text = fold(`${p.name()} ${p.what()} ${p.who?.() ?? ""}`);
    return words.every((w) => text.includes(w));
  });
}

const inArea = (results: Screened[], area: Area | "all") =>
  area === "all" ? results : results.filter((r) => P[r.program.id].area === area);

/** Answer rows to list: the facts answered or skipped, once a household is confirmed. */
const answerRows = (h: Household, skipped: Fact[]): Fact[] =>
  h.people.length ? ANSWER_ROWS.filter((f) => known(h, f) !== undefined || skipped.includes(f)) : [];

export function Checkup() {
  const [h, setH] = useState<Household>(START);
  // The household starts as "you" so the first question has a row to type an age into; until it is
  // confirmed the rules see nobody, which keeps every household-sized rule a "maybe".
  const [confirmed, setConfirmed] = useState(false);
  const [skipped, setSkipped] = useState<Fact[]>([]);
  const [editing, setEditing] = useState<Fact | undefined>();
  const [asked, setAsked] = useState(0);
  const [area, setArea] = useState<Area | "all">("all");
  const [find, setFind] = useState("");
  const [finding, setFinding] = useState(false);
  const [view, setView] = useState<"questions" | "results">("questions");

  const facts = confirmed ? h : { ...h, people: [] };
  const results = screen(facts);
  const next = editing ?? nextQuestion(results, [...answered(facts), ...skipped]);
  const settles = next ? results.filter((r) => r.chance === "maybe" && r.needs.includes(next)).length : 0;
  const count = (c: Screened["chance"]) => results.filter((r) => r.chance === c).length;
  // On phones the list sits behind a tab: answering the last question opens it, rather than leaving
  // "See list" as the only way forward.
  const done = !next;
  const wasDone = useRef(done);
  useEffect(() => {
    if (done && !wasDone.current) setView("results");
    wasDone.current = done;
  }, [done]);

  const settle = (f: Fact) => {
    if (f === "household" || f === "ages") setConfirmed(true);
    setEditing(undefined);
    if (!editing) setAsked((n) => n + 1);
  };
  const finish = (f: Fact, nh: Household) => {
    setH(nh);
    setSkipped((s) => s.filter((x) => x !== f));
    settle(f);
  };
  const skip = (f: Fact) => {
    setSkipped((s) => [...s, f]);
    settle(f);
  };
  const ask = (f: Fact) => {
    setEditing(f);
    setView("questions");
  };
  const restart = () => {
    setH(START);
    setConfirmed(false);
    setSkipped([]);
    setEditing(undefined);
    setAsked(0);
    setView("questions");
  };

  const found = filterPrograms(results, find);
  const shown = inArea(found, area);
  const rows = answerRows(facts, skipped);

  return (
    <div {...stylex.props(s.root)}>
      <div role="tablist" {...stylex.props(s.phoneTabs)}>
        <Tab on={view === "questions"} onClick={() => setView("questions")}>{m.benefits_tab_questions()}</Tab>
        <Tab on={view === "results"} onClick={() => setView("results")}>
          {m.benefits_tab_results()} <span {...stylex.props(s.faint)}>{count("likely")}</span>
        </Tab>
      </div>

      <section {...stylex.props(s.pane, view !== "questions" && s.phoneHidden)}>
        <div {...stylex.props(s.paneIn)}>
          {next ? (
            <>
              <Label right={settles === 1 ? m.benefits_settles_one() : settles ? m.benefits_settles({ n: String(settles) }) : undefined}>
                {m.benefits_question_n({ n: String(asked + 1) })}
              </Label>
              <h1 {...stylex.props(s.q)}>{ASK[next]()}</h1>
              {HINT[next] && <p {...stylex.props(s.hint)}>{HINT[next]()}</p>}
              <Question key={`${next}-${asked}`} fact={next} h={h} onDone={(nh) => finish(next, nh)} onSkip={() => skip(next)} />
            </>
          ) : (
            <>
              <Label>{m.benefits_all_asked()}</Label>
              <h1 {...stylex.props(s.q)}>{m.benefits_counts({ likely: String(count("likely")), maybe: String(count("maybe")) })}</h1>
            </>
          )}

          {rows.length > 0 && (
            <div {...stylex.props(s.answers)}>
              <Label right={m.benefits_on_device()}>{m.benefits_answers()}</Label>
              <div {...stylex.props(s.ruleTop)}>
                {rows.map((f) => {
                  const v = known(facts, f);
                  return (
                    <div key={f} {...stylex.props(s.kv)}>
                      <span {...stylex.props(s.faint)}>{FACT[f]()}</span>
                      <span {...stylex.props(v === undefined && s.faint)}>{v ?? m.benefits_skipped()}</span>
                      <button type="button" onClick={() => ask(f)} {...stylex.props(s.textBtn, s.underline)}>{m.benefits_edit()}</button>
                    </div>
                  );
                })}
              </div>
              <button type="button" onClick={restart} {...stylex.props(s.textBtn)}>{m.benefits_start_over()}</button>
            </div>
          )}
        </div>

        <dl {...stylex.props(s.foot)}>
          <Meta k={m.benefits_meta_saved()} v={m.benefits_meta_saved_v()} />
          <Meta k={m.benefits_meta_rules()} v={m.benefits_meta_rules_v()} />
          <div {...stylex.props(s.footCell)}>
            <dt {...stylex.props(s.capsLabel)}>{m.benefits_status_help_k()}</dt>
            <dd {...stylex.props(s.footValue)}>
              <a href="tel:+18003540365" {...stylex.props(s.link)}>{m.benefits_status_line()}</a>
            </dd>
          </div>
        </dl>

        <button type="button" onClick={() => setView("results")} {...stylex.props(s.bar, !confirmed && s.hidden)}>
          <span>{m.benefits_counts({ likely: String(count("likely")), maybe: String(count("maybe")) })}</span>
          <span>{m.benefits_see_list()} ›</span>
        </button>
      </section>

      <section {...stylex.props(s.results, view !== "results" && s.phoneHidden)}>
        <div {...stylex.props(s.strip)}>
          <dl {...stylex.props(s.stats)}>
            <Stat label={m.benefits_likely()} value={count("likely")} tone={s.better} />
            <Stat label={m.benefits_maybe()} value={count("maybe")} tone={s.typical} />
            <Stat label={m.benefits_other()} value={count("other")} />
            <Stat label={m.benefits_unlikely()} value={count("unlikely")} />
          </dl>
          <p {...stylex.props(s.estimate)}>{m.benefits_estimate()}</p>
        </div>
        <div {...stylex.props(s.tabBar)}>
          <div role="tablist" {...stylex.props(s.tabs)}>
            {AREAS.map(([a, label]) => {
              const n = a === "all" ? found.length : found.filter((r) => P[r.program.id].area === a).length;
              return (
                <Tab key={a} on={area === a} onClick={() => setArea(a)}>
                  {label()} <span {...stylex.props(s.faint)}>{n}</span>
                </Tab>
              );
            })}
          </div>
          {finding || find ? (
            <label {...stylex.props(s.find)}>
              <FindIcon />
              <input
                autoFocus
                type="search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                onBlur={() => setFinding(false)}
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  // Escape clears the filter here; it never reaches the question's skip key.
                  e.stopPropagation();
                  setFind("");
                  setFinding(false);
                }}
                placeholder={m.benefits_filter()}
                aria-label={m.benefits_filter()}
                autoComplete="off"
                {...stylex.props(s.findInput)}
              />
            </label>
          ) : (
            <button type="button" aria-label={m.benefits_filter()} title={m.benefits_filter()} onClick={() => setFinding(true)} {...stylex.props(s.findBtn)}>
              <FindIcon />
            </button>
          )}
        </div>
        <div {...stylex.props(s.tableWrap)}>
          <table {...stylex.props(s.table)}>
            <colgroup {...stylex.props(s.colgroup)}>
              <col {...stylex.props(s.cProgram)} />
              <col {...stylex.props(s.cWhat)} />
              <col {...stylex.props(s.cWhy)} />
              <col {...stylex.props(s.cStatus)} />
              <col {...stylex.props(s.cApply)} />
            </colgroup>
            <thead {...stylex.props(s.thead)}>
              <tr>
                <th {...stylex.props(s.th, s.first)}>{m.benefits_col_program()}</th>
                <th {...stylex.props(s.th, s.deskOnly)}>{m.benefits_col_what()}</th>
                <th {...stylex.props(s.th, s.deskOnly)}>{m.benefits_col_why()}</th>
                <th {...stylex.props(s.th, s.deskOnly)}>{m.benefits_col_status()}</th>
                <th {...stylex.props(s.th, s.last, s.right)}>{m.benefits_col_apply()}</th>
              </tr>
            </thead>
            <Group label={m.benefits_likely_group} tone={s.betterBg} rows={shown.filter((r) => r.chance === "likely")} onAsk={ask} />
            <Group label={m.benefits_maybe_group} tone={s.typicalBg} rows={shown.filter((r) => r.chance === "maybe")} onAsk={ask} folded={maybeFolded(shown, find)} />
            <Group label={m.benefits_other_group} tone={s.otherBg} rows={shown.filter((r) => r.chance === "other")} onAsk={ask} />
            <Group label={m.benefits_unlikely_group} rows={shown.filter((r) => r.chance === "unlikely")} onAsk={ask} folded />
          </table>
          {!shown.length && <p {...stylex.props(s.empty)}>{m.benefits_filter_none()}</p>}
        </div>
        <button type="button" onClick={() => setView("questions")} {...stylex.props(s.bar)}>
          <span>‹ {m.benefits_back_questions()}</span>
          <span />
        </button>
      </section>
    </div>
  );
}

function FindIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(s.findIcon)}>
      <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function Tab({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="tab" aria-selected={on} onClick={onClick} {...stylex.props(s.tab, on && s.tabOn)}>
      {children}
    </button>
  );
}

function Label({ children, right }: { children: ReactNode; right?: string }) {
  return (
    <div {...stylex.props(s.label)}>
      <span>{children}</span>
      {right && <span {...stylex.props(s.labelRight)}>{right}</span>}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: stylex.StyleXStyles }) {
  return (
    <div {...stylex.props(s.stat)}>
      <dt {...stylex.props(s.capsLabel)}>{label}</dt>
      <dd {...stylex.props(s.statValue, tone)}>{value}</dd>
    </div>
  );
}

function Meta({ k, v }: { k: string; v: string }) {
  return (
    <div {...stylex.props(s.footCell)}>
      <dt {...stylex.props(s.capsLabel)}>{k}</dt>
      <dd {...stylex.props(s.footValue)}>{v}</dd>
    </div>
  );
}

/** The maybes wait folded under the likely ones, unless a filter is looking for one or nothing is likely yet. */
const maybeFolded = (shown: readonly Screened[], find: string) => find === "" && shown.some((r) => r.chance === "likely");

function Group({ label, tone, rows, onAsk, folded = false }: {
  label: (p: { n: string }) => string;
  tone?: stylex.StyleXStyles;
  rows: Screened[];
  onAsk: (f: Fact) => void;
  folded?: boolean;
}) {
  // Until it is pressed, a group follows `folded`, which changes as the answers do.
  const [pressed, setPressed] = useState<boolean>();
  const open = pressed ?? !folded;
  if (!rows.length) return null;
  return (
    <tbody {...stylex.props(s.tbody)}>
      <tr {...stylex.props(s.groupTr)}>
        <td colSpan={5} {...stylex.props(s.groupCell)}>
          <button type="button" aria-expanded={open} onClick={() => setPressed(!open)} {...stylex.props(s.groupBtn)}>
            <span {...stylex.props(s.dot, tone ?? s.plainBg)} />
            {label({ n: String(rows.length) })}
            <span {...stylex.props(s.push)}>{open ? "−" : "+"}</span>
          </button>
        </td>
      </tr>
      {open && rows.map((r) => <Row key={r.program.id} r={r} onAsk={onAsk} />)}
    </tbody>
  );
}

function Row({ r, onAsk }: { r: Screened; onAsk: (f: Fact) => void }) {
  const p = P[r.program.id];
  const link = programLink(r.program.id);
  const need = r.chance === "maybe" ? r.needs[0] : undefined;
  const status = r.program.status === "open" ? m.benefits_any_status() : m.benefits_depends_short();
  return (
    <tr {...stylex.props(s.tr)}>
      <td {...stylex.props(s.td, s.first)}>
        <span {...stylex.props(s.name)}>{p.name()}</span>
        <span {...stylex.props(s.phoneOnly, s.sub)}>{p.what()}</span>
        <span {...stylex.props(s.phoneOnly, s.sub)}>{reason(r)} · {status}</span>
      </td>
      <td {...stylex.props(s.td, s.deskOnly, s.faint)}>{p.what()}</td>
      <td {...stylex.props(s.td, s.deskOnly, s.why, need && s.faint)}>
        {need ? (
          <button type="button" onClick={() => onAsk(need)} {...stylex.props(s.textBtn, s.underline)}>{reason(r)}</button>
        ) : (
          reason(r)
        )}
      </td>
      <td {...stylex.props(s.td, s.deskOnly, s.faint)}>{status}</td>
      <td {...stylex.props(s.td, s.last, s.right)}>
        {link && (
          <a href={localHref(link.href)} target="_blank" rel="noopener noreferrer" {...stylex.props(s.link, s.apply)}>
            {LINK[link.kind]()} ↗
          </a>
        )}
      </td>
    </tr>
  );
}

function Question({ fact, h, onDone, onSkip }: { fact: Fact; h: Household; onDone: (h: Household) => void; onSkip: () => void }) {
  switch (fact) {
    case "household":
    case "ages":
      return <People h={h} onDone={onDone} onSkip={onSkip} />;
    case "income":
      return (
        <Amount initial={h.totalMonthly} zero={m.benefits_no_income()} onSkip={onSkip}
          onDone={(n) => onDone({ ...h, totalMonthly: n, totalIsEarned: n === 0 ? false : h.totalIsEarned })} />
      );
    case "careCost":
      return <Amount initial={h.careCost} zero={m.benefits_none()} onSkip={onSkip} onDone={(n) => onDone({ ...h, careCost: n })} />;
    case "earned":
      return <Choices options={YES_NO} onSkip={onSkip} onPick={(v) => onDone({ ...h, totalIsEarned: v })} />;
    case "housing":
      return (
        <Choices options={HOUSING} onSkip={onSkip}
          onPick={(v) => onDone({ ...h, housing: v, rentKind: v === "nycha" ? "nycha" : v === "rent" ? h.rentKind : undefined })} />
      );
    case "rentKind":
      return <Choices options={RENT_KIND} onSkip={onSkip} onPick={(v) => onDone({ ...h, rentKind: v, housing: h.housing ?? "rent" })} />;
    case "urgent":
      return <Multi options={URGENT} initial={h.urgent ?? []} none={m.benefits_u_none()} onSkip={onSkip} onDone={(v) => onDone(answerUrgent(h, v))} />;
    default:
      return <Choices options={YES_NO} onSkip={onSkip} onPick={(v) => onDone(answerYesNo(h, fact, v))} />;
  }
}

/** Keys 1–9 pick an option and Escape skips, unless the person is typing in a field. */
function useKeys(onKey: (n: number) => void, onSkip: () => void) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (e.key === "Escape") return onSkip();
      if (!typing && /^[1-9]$/.test(e.key)) onKey(Number(e.key) - 1);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onKey, onSkip]);
}

function Choices<T>({ options, onPick, onSkip }: { options: [T, () => string][]; onPick: (v: T) => void; onSkip: () => void }) {
  useKeys((i) => options[i] && onPick(options[i][0]), onSkip);
  return (
    <>
      <div {...stylex.props(s.stack)}>
        {options.map(([v, label], i) => (
          <button key={String(v)} type="button" onClick={() => onPick(v)} {...stylex.props(s.option)}>
            <kbd {...stylex.props(s.key)}>{i + 1}</kbd>
            {label()}
          </button>
        ))}
      </div>
      <Skip onSkip={onSkip} />
    </>
  );
}

/**
 * Several answers at once: each option toggles, keys 1-9 toggle too, Enter continues. "None of these"
 * is its own answer, so a person with nothing urgent isn't asked again.
 */
function Multi<T>({ options, initial, none, onDone, onSkip }: {
  options: [T, () => string][];
  initial: readonly T[];
  none: string;
  onDone: (v: T[]) => void;
  onSkip: () => void;
}) {
  const [on, setOn] = useState<T[]>([...initial]);
  const toggle = (v: T) => setOn((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  useKeys((i) => options[i] && toggle(options[i][0]), onSkip);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onDone(on); }}>
      <div {...stylex.props(s.stack)}>
        {options.map(([v, label], i) => {
          const picked = on.includes(v);
          return (
            <button key={String(v)} type="button" aria-pressed={picked} onClick={() => toggle(v)} {...stylex.props(s.option, picked && s.optionOn)}>
              <kbd {...stylex.props(s.key, picked && s.keyOn)}>{i + 1}</kbd>
              <span {...stylex.props(s.optionLabel)}>{label()}</span>
              <span aria-hidden="true" {...stylex.props(s.tick, picked && s.tickOn)}>
                <svg viewBox="0 0 16 16" {...stylex.props(s.tickMark, picked && s.tickMarkOn)}>
                  <path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </button>
          );
        })}
      </div>
      <div {...stylex.props(s.pair)}>
        <button type="submit" disabled={!on.length} {...stylex.props(s.primary)}>{m.benefits_continue()}<span aria-hidden="true" {...stylex.props(s.enter)}> ↵</span></button>
        <button type="button" onClick={() => onDone([])} {...stylex.props(s.secondary)}>{none}</button>
      </div>
      <Skip onSkip={onSkip} />
    </form>
  );
}

function Skip({ onSkip }: { onSkip: () => void }) {
  return (
    <button type="button" onClick={onSkip} {...stylex.props(s.textBtn, s.skip)}>
      {m.benefits_skip()} <span {...stylex.props(s.deskOnlyInline)}>· Esc</span>
    </button>
  );
}

function Amount({ initial, zero, onDone, onSkip }: { initial?: number; zero: string; onDone: (n: number) => void; onSkip: () => void }) {
  const [text, setText] = useState(initial ? String(initial) : "");
  const n = readAmount(text);
  useKeys(() => {}, onSkip);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (n !== undefined) onDone(n); }}>
      <label {...stylex.props(s.amount)}>
        <span {...stylex.props(s.faint)}>$</span>
        <input
          autoFocus
          inputMode="numeric"
          autoComplete="off"
          aria-label={m.benefits_per_month()}
          value={text}
          onChange={(e) => setText(e.target.value)}
          {...stylex.props(s.input)}
        />
        <span {...stylex.props(s.faint)}>{m.benefits_per_month()}</span>
      </label>
      <div {...stylex.props(s.pair)}>
        <button type="submit" disabled={n === undefined} {...stylex.props(s.primary)}>{m.benefits_continue()}<span aria-hidden="true" {...stylex.props(s.enter)}> ↵</span></button>
        <button type="button" onClick={() => onDone(0)} {...stylex.props(s.secondary)}>{zero}</button>
      </div>
      <Skip onSkip={onSkip} />
    </form>
  );
}

function People({ h, onDone, onSkip }: { h: Household; onDone: (h: Household) => void; onSkip: () => void }) {
  const [people, setPeople] = useState<(Person & { text: string })[]>(() =>
    (h.people.length ? h.people : START.people).map((p) => ({ ...p, text: p.age === undefined ? "" : String(p.age) })),
  );
  useKeys(() => {}, onSkip);
  const relName = (p: Person) =>
    p.rel === "self" ? m.benefits_you() : (REL_ADD.find(([r]) => r === p.rel)?.[1] ?? m.benefits_rel_other)();
  const done = () => onDone({ ...h, people: people.map(({ text, ...p }) => ({ ...p, age: readAge(text) })) });
  return (
    <form onSubmit={(e) => { e.preventDefault(); done(); }}>
      <div {...stylex.props(s.ruleTop)}>
        {people.map((p, i) => (
          <div key={i} {...stylex.props(s.person)}>
            <span {...stylex.props(s.personName)}>
              {relName(p)}
              {p.rel !== "self" && (
                <button type="button" onClick={() => setPeople(people.filter((_, j) => j !== i))} {...stylex.props(s.textBtn, s.remove)}>
                  {m.benefits_remove()}
                </button>
              )}
            </span>
            <input
              autoFocus={i === people.length - 1}
              inputMode="numeric"
              autoComplete="off"
              placeholder={m.benefits_age()}
              aria-label={`${relName(p)} · ${m.benefits_age()}`}
              value={p.text}
              onChange={(e) => setPeople(people.map((q, j) => (j === i ? { ...q, text: e.target.value } : q)))}
              {...stylex.props(s.ageInput)}
            />
          </div>
        ))}
      </div>
      <div {...stylex.props(s.addRow)}>
        {/* One spouse or partner: the button goes once one is added. */}
        {REL_ADD.filter(([rel]) => rel !== "spouse" || !people.some((x) => x.rel === "spouse")).map(([rel, label]) => (
          <button key={rel} type="button" onClick={() => setPeople([...people, { rel, text: "" }])} {...stylex.props(part.btn, part.raised, s.add)}>
            <span aria-hidden>+</span>
            {label()}
          </button>
        ))}
      </div>
      <div {...stylex.props(s.pair)}>
        <button type="submit" {...stylex.props(s.primary)}>{m.benefits_continue()}<span aria-hidden="true" {...stylex.props(s.enter)}> ↵</span></button>
      </div>
      <Skip onSkip={onSkip} />
    </form>
  );
}

const hair = { borderBottomWidth: layout.hairline, borderBottomStyle: "solid", borderBottomColor: color.rule } as const;
const focus = { outline: { default: "none", ":focus-visible": `${shape.focus} solid ${color.ice}` }, outlineOffset: shape.focusOffset } as const;
const bare = { borderWidth: 0, backgroundColor: "transparent", fontFamily: t.family, cursor: "pointer", ...focus } as const;
const hover = { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } };
const PANE = "460px";
const grow = stylex.keyframes({ from: { opacity: 0, transform: "scaleX(0.9)" }, to: { opacity: 1, transform: "none" } });

const s = stylex.create({
  // The Enter key's mark, shown only where there is a keyboard.
  enter: { display: { default: "inline", [media.noHover]: "none" } },
  // Prose here reads better with proportional figures and hyphens; numbers that line up opt back in.
  root: {
    fontFeatureSettings: '"cv11", "ss01"',
    height: "100%",
    display: "grid",
    gridTemplateColumns: { default: `${PANE} minmax(0, 1fr)`, [media.phone]: "minmax(0, 1fr)" },
    gridTemplateRows: { default: "minmax(0, 1fr)", [media.phone]: "auto minmax(0, 1fr)" },
    // Two panes on the window, a gutter apart (edge to edge on a phone).
    gap: { default: shape.gutter, [media.phone]: 0 },
    padding: { default: shape.gutter, [media.phone]: 0 },
    backgroundColor: color.window,
  },
  phoneTabs: {
    display: { default: "none", [media.phone]: "flex" }, alignItems: "center", gap: "4px", paddingInline: space.s4, paddingBlock: space.s2,
    backgroundColor: color.panel,
  },
  // Both panes are flex columns; a null default would unset that and the list would stop scrolling.
  phoneHidden: { display: { default: "flex", [media.phone]: "none" } },
  deskOnly: { display: { default: null, [media.phone]: "none" } },
  deskOnlyInline: { display: { default: "inline", [media.phone]: "none" } },
  phoneOnly: { display: { default: "none", [media.phone]: "block" } },
  push: { marginLeft: "auto" },
  hidden: { display: "none" },

  pane: {
    display: "flex", flexDirection: "column", minHeight: 0, backgroundColor: color.panel,
    borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null }, overflow: "hidden",
  },
  paneIn: { flex: 1, overflowY: "auto", paddingInline: { default: space.s6, [media.phone]: space.s4 }, paddingBlock: `${space.s6} ${space.s4}` },
  label: {
    display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.s3, marginBottom: space.s3,
    fontSize: t.xs, fontWeight: t.w500, color: color.fg3, "::first-letter": { textTransform: "uppercase" },
  },
  labelRight: { letterSpacing: 0, textTransform: "none", fontWeight: t.w400, fontSize: t.sm },
  q: { fontSize: t.xl, fontWeight: t.w500, letterSpacing: t.trackTitle, lineHeight: t.lhTight, margin: 0, color: color.fg, textWrap: "balance" },
  hint: { fontSize: t.sm, color: color.fg3, marginBlock: `${space.s1} 0` },
  ruleTop: { borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule, marginTop: space.s4 },
  stack: { display: "flex", flexDirection: "column", gap: space.s2, marginTop: space.s4 },
  option: {
    ...bare, display: "flex", alignItems: "center", gap: space.s3, width: "100%", minHeight: { default: "48px", [media.phone]: "56px" },
    paddingInline: space.s3, borderRadius: shape.radiusMd, borderWidth: shape.border, borderStyle: "solid", borderColor: { default: color.edge, [media.hover]: { default: color.edge, ":hover": color.edge2 } },
    backgroundColor: { default: color.well, [media.hover]: { default: color.well, ":hover": color.raise } }, boxShadow: depth.card, color: color.fg, fontSize: t.lg, textAlign: "left",
    scale: { default: null, ":active": motion.pressScale },
  },
  // Each button is as wide as its label and the row wraps, so a long label ("Spouse or partner",
  // "Esposo/a o pareja") never breaks inside its box; on a phone they stack full width.
  addRow: { display: "flex", flexWrap: "wrap", flexDirection: { default: "row", [media.phone]: "column" }, gap: space.s2, marginTop: space.s3 },
  add: {
    fontSize: t.md, minHeight: layout.touch, width: { default: "auto", [media.phone]: "100%" }, flex: { default: "1 1 auto", [media.phone]: "none" },
    justifyContent: { default: "center", [media.phone]: "flex-start" }, whiteSpace: "nowrap", gap: space.s2, paddingInline: space.s4,
  },
  key: {
    display: { default: "grid", [media.phone]: "none" }, placeItems: "center", width: "20px", height: "20px", flex: "none",
    borderRadius: shape.radius, borderWidth: shape.border, borderStyle: "solid", borderColor: color.edge2, color: color.fg3, fontSize: t.xs, fontFamily: t.family,
  },
  skip: { marginTop: space.s2, minHeight: layout.touch, paddingInline: 0 },
  textBtn: { ...bare, color: color.fg3, fontSize: t.sm, paddingInline: 0, minHeight: layout.touch },
  underline: { textDecorationLine: "underline", textUnderlineOffset: "3px", minHeight: 0, color: "inherit", textAlign: "left" },
  amount: {
    display: "flex", alignItems: "center", gap: space.s2, marginTop: space.s4, paddingInline: space.s3,
    borderRadius: shape.radiusMd, borderWidth: shape.border, borderStyle: "solid", borderColor: color.edge2, backgroundColor: color.well,
  },
  input: {
    flex: 1, minWidth: 0, height: "52px", borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontSize: t.xl,
    fontFamily: t.family, fontVariantNumeric: "tabular-nums", outline: "none",
  },
  pair: { display: "flex", gap: space.s2, marginTop: space.s3 },
  primary: {
    ...bare, flex: 1, minHeight: "44px", paddingInline: space.s4, borderRadius: shape.round, cornerShape: "round", backgroundColor: color.solid, color: color.onSolid,
    fontSize: t.md, fontWeight: t.w600, opacity: { default: 1, ":disabled": 0.35 },
  },
  secondary: {
    ...bare, flex: 1, minHeight: "44px", paddingInline: space.s4, borderRadius: shape.round, cornerShape: "round", borderWidth: shape.border, borderStyle: "solid", borderColor: color.edge2,
    color: color.fg, fontSize: t.md, backgroundColor: hover,
  },
  personName: { display: "flex", alignItems: "center", gap: space.s3, minWidth: 0 },
  person: { display: "grid", gridTemplateColumns: "1fr 88px", alignItems: "center", gap: space.s2, minHeight: "52px", ...hair, color: color.fg, fontSize: t.lg },
  ageInput: {
    // A thumb tall on a phone.
    height: { default: "36px", [media.phone]: layout.touch }, width: "88px", paddingInline: space.s2, borderRadius: shape.radius, borderWidth: shape.border, borderStyle: "solid", borderColor: color.edge2,
    backgroundColor: color.well, color: color.fg, fontSize: t.touchInput, fontFamily: t.family, textAlign: "right",
    fontVariantNumeric: "tabular-nums", ...focus,
  },
  remove: { fontSize: t.sm, textDecorationLine: "underline", textUnderlineOffset: "3px" },
  answers: { marginTop: space.s8 },
  kv: { display: "grid", gridTemplateColumns: "110px 1fr auto", alignItems: "center", gap: space.s2, minHeight: { default: "36px", [media.phone]: layout.touch }, ...hair, fontSize: t.sm, color: color.fg },
  faint: { color: color.fg3 },
  link: { color: "inherit", textDecoration: "none", ...focus },
  foot: {
    display: "grid", gridTemplateColumns: "auto auto minmax(0, 1fr)", margin: 0, flex: "none",
    borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule,
  },
  footCell: {
    paddingBlock: space.s2, paddingInline: { default: space.s6, [media.phone]: space.s4 },
  },
  capsLabel: { fontSize: t.xs, fontWeight: t.w500, color: color.fg3, whiteSpace: "nowrap", "::first-letter": { textTransform: "uppercase" } },
  // Wraps on phones: the help line is the last of three columns and was cut off at 320 px.
  footValue: { margin: 0, fontSize: t.sm, color: color.fg, whiteSpace: { default: "nowrap", [media.phone]: "normal" } },
  bar: {
    ...bare, display: { default: "none", [media.phone]: "flex" }, justifyContent: "space-between", alignItems: "center", flex: "none",
    height: "56px", paddingInline: space.s4, backgroundColor: color.solid, color: color.onSolid, fontSize: t.lg, fontWeight: t.w600,
  },

  results: { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, backgroundColor: color.panel, borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null }, overflow: "hidden" },
  strip: { display: { default: "flex", [media.phone]: "none" }, margin: 0, flex: "none", ...hair },
  stats: { display: "flex", margin: 0 },
  stat: {
    paddingBlock: space.s3, paddingInline: space.s6, minWidth: "150px",
  },
  statValue: { margin: 0, fontSize: t.xl, fontWeight: t.w600, fontVariantNumeric: "tabular-nums", color: color.fg },
  estimate: { marginBlock: 0, marginLeft: "auto", alignSelf: "center", paddingInline: space.s6, fontSize: t.sm, color: color.fg3 },
  better: { color: color.better },
  typical: { color: color.typical },
  betterBg: { backgroundColor: color.better },
  typicalBg: { backgroundColor: color.typical },
  plainBg: { backgroundColor: color.fg3 },
  tabs: {
    display: "flex", gap: "2px", flex: { default: "1 1 auto", [media.phone]: "1 1 100%" }, minWidth: 0, overflowX: "auto", scrollbarWidth: "none",
    paddingInline: { default: space.s5, [media.phone]: space.s3 }, paddingBlock: space.s2,
  },
  tab: {
    ...bare, position: "relative", paddingBlock: "5px", paddingInline: "11px", borderRadius: shape.round, cornerShape: "round", whiteSpace: "nowrap", fontSize: t.md,
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg2 } }, backgroundColor: hover,
  },
  tabOn: {
    color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg } },
    backgroundColor: { default: color.select, [media.hover]: { default: color.select, ":hover": color.select } }, boxShadow: depth.lift,
  },
  tableWrap: { flex: 1, overflowY: "auto", minHeight: 0 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md, tableLayout: "fixed", display: { default: null, [media.phone]: "block" } },
  thead: { display: { default: null, [media.phone]: "none" } },
  colgroup: { display: { default: null, [media.phone]: "none" } },
  tbody: { display: { default: null, [media.phone]: "block" } },
  groupTr: { display: { default: null, [media.phone]: "block" } },
  cProgram: { width: { default: "20%", [media.phone]: "auto" } },
  cWhat: { width: { default: "21%", [media.phone]: "0" } },
  cWhy: { width: { default: "30%", [media.phone]: "0" } },
  cStatus: { width: { default: "11%", [media.phone]: "0" } },
  cApply: { width: { default: "18%", [media.phone]: "132px" } },
  th: {
    position: "sticky", top: 0, zIndex: 1, backgroundColor: color.panel, textAlign: "left", paddingBlock: space.s2, paddingInline: space.s3, "::first-letter": { textTransform: "uppercase" } ,
    fontSize: t.xs, fontWeight: t.w500, color: color.fg3, whiteSpace: "nowrap", ...hair,
  },
  first: { paddingLeft: { default: space.s6, [media.phone]: space.s4 } },
  last: { paddingRight: { default: space.s6, [media.phone]: space.s4 } },
  right: { textAlign: "right" },
  groupCell: { padding: 0, backgroundColor: color.panel, display: { default: null, [media.phone]: "block" }, ...hair },
  groupBtn: {
    ...bare, display: "flex", alignItems: "center", gap: space.s2, width: "100%", height: "32px",
    paddingInline: { default: space.s6, [media.phone]: space.s4 }, color: color.fg3,
    fontSize: t.xs, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" },
  },
  dot: { width: "8px", height: "8px", flex: "none" },
  tr: {
    backgroundColor: hover,
    display: { default: null, [media.phone]: "grid" }, gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", ...hair,
  },
  // Cells wrap instead of cutting words off: on a 1280-wide screen the table is narrow, and "Tax refund
  // for working peo…" or a clipped apply link reads as broken.
  td: { height: { default: "40px", [media.phone]: "auto" }, paddingBlock: { default: space.s1, [media.phone]: space.s3 }, paddingInline: space.s3,
    borderBottomWidth: { default: layout.hairline, [media.phone]: 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule, whiteSpace: "normal", overflowWrap: "break-word", color: color.fg },
  name: { fontWeight: t.w500, fontSize: { default: t.md, [media.phone]: t.lg } },
  sub: { fontSize: t.sm, color: color.fg3, marginTop: space.s0 },
  why: { color: color.fg2, fontVariantNumeric: "tabular-nums" },
  apply: { color: color.fg2, fontSize: t.sm, display: "inline-flex", alignItems: "center", minHeight: layout.touch },
  otherBg: { backgroundColor: color.ice },
  empty: { margin: 0, paddingBlock: space.s6, paddingInline: { default: space.s6, [media.phone]: space.s4 }, fontSize: t.sm, color: color.fg3 },

  // Area tabs on the left, the program filter on the right; on a phone the filter takes its own row.
  tabBar: {
    display: "flex", alignItems: "center", gap: space.s2, flex: "none", flexWrap: { default: "nowrap", [media.phone]: "wrap" },
    paddingRight: { default: space.s4, [media.phone]: space.s3 }, ...hair,
  },
  // The filter opens from a search button at the end of the tabs, so every area tab keeps its room.
  findBtn: {
    ...bare, display: "grid", placeItems: "center", flex: "none", width: "32px", height: "32px", borderRadius: shape.round, cornerShape: "round",
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } }, backgroundColor: hover,
  },
  find: {
    display: "flex", alignItems: "center", gap: space.s2, flex: { default: "0 0 220px", [media.phone]: "1 1 100%" },
    marginInline: { default: 0, [media.phone]: space.s3 }, marginBottom: { default: 0, [media.phone]: space.s2 },
    animationName: grow, animationDuration: motion.press, animationTimingFunction: motion.easeOut, transformOrigin: "right center",
    height: "32px", paddingInline: space.s3, borderRadius: shape.round, cornerShape: "round",
    borderWidth: shape.border, borderStyle: "solid", borderColor: { default: color.edge, ":focus-within": color.edge2 },
    backgroundColor: color.well, color: color.fg3,
    transitionProperty: "border-color", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut,
  },
  findIcon: { width: "14px", height: "14px", flex: "none" },
  findInput: {
    flex: 1, minWidth: 0, height: "100%", borderWidth: 0, padding: 0, backgroundColor: "transparent", outline: "none",
    color: color.fg, fontSize: t.touchInput, fontFamily: t.family, "::placeholder": { color: color.fg3 },
    "::-webkit-search-cancel-button": { display: "none" },
  },

  // A picked option in a several-answer question: the border and key take the selection color, a tick fades in.
  optionOn: {
    borderColor: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg2 } },
    backgroundColor: { default: color.select, [media.hover]: { default: color.select, ":hover": color.select } },
  },
  optionLabel: { flex: 1, minWidth: 0 },
  keyOn: { borderColor: color.fg2, color: color.fg },
  tick: {
    display: "grid", placeItems: "center", width: "22px", height: "22px", flex: "none", borderRadius: shape.round, cornerShape: "round",
    borderWidth: shape.border, borderStyle: "solid", borderColor: color.edge2, color: color.onSolid, backgroundColor: "transparent",
    transitionProperty: "background-color, border-color", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut,
  },
  tickOn: { backgroundColor: color.solid, borderColor: color.solid },
  tickMark: {
    width: "14px", height: "14px", opacity: 0, scale: "0.6",
    transitionProperty: "opacity, scale", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut,
  },
  tickMarkOn: { opacity: 1, scale: "1" },
});
