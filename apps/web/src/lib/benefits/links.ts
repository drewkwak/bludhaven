// Where to apply: each program's page on ACCESS NYC, the city's own benefits site, which carries the
// documents list and the application link. Only pages confirmed on access.nyc.gov (Dec 2026) are
// listed. A program ACCESS NYC doesn't cover links to the agency's own page, as the city's Benefits
// and Programs dataset (kvhd-5fmu) gives it; a program with neither shows no link.
import type { ProgramId } from "./rules";
import { getLocale, type Locale } from "../i18n";

const ACCESS = "https://access.nyc.gov/programs/";

/**
 * A program's ACCESS NYC page in the page's language. ACCESS NYC keeps each language's copy under its
 * prefix (/es/programs/…), so a language it publishes gets its own pages; one it doesn't stays English.
 */
const ACCESS_PREFIX: Record<Locale, string> = { en: "", es: "es/", "zh-hans": "zh-hant/", "zh-hant": "zh-hant/" };
export const applyLink = (id: ProgramId, l: Locale = getLocale()): string | undefined =>
  APPLY[id]?.replace("https://access.nyc.gov/", `https://access.nyc.gov/${ACCESS_PREFIX[l]}`);

export const APPLY: Partial<Record<ProgramId, string>> = {
  snap: `${ACCESS}supplemental-nutrition-assistance-program-snap/`,
  cashAssistance: `${ACCESS}cash-assistance/`,
  heap: `${ACCESS}home-energy-assistance-program-heap/`,
  wic: `${ACCESS}women-infants-and-children-wic/`,
  summerEbt: `${ACCESS}summer-ebt/`,
  medicaid: `${ACCESS}medicaid/`,
  childHealthPlus: `${ACCESS}child-health-plus/`,
  essentialPlan: `${ACCESS}essential-plan/`,
  threeK: `${ACCESS}3-k-for-all/`,
  preK: `${ACCESS}pre-k-for-all/`,
  childCareVoucher: `${ACCESS}child-care-voucher/`,
  fairFares: `${ACCESS}fair-fares/`,
  mtaReducedFare: `${ACCESS}mta-reduced-fare-program/`,
  idnyc: `${ACCESS}idnyc/`,
  scrie: `${ACCESS}senior-citizens-rent-increase-exemption-scrie/`,
  drie: `${ACCESS}disability-rent-increase-exemption-drie/`,
  summerMeals: `${ACCESS}community-meals/`,
  csfp: `${ACCESS}commodity-supplemental-food-program-csfp/`,
  foodPantries: `${ACCESS}emergency-food-assistance/`,
  nycCare: `${ACCESS}nyc-care/`,
  fpbp: `${ACCESS}family-planning-benefit-program-fpbp/`,
  nurseFamily: `${ACCESS}nyc-nurse-family-partnership-nfp/`,
  homeCare: `${ACCESS}home-care-services-program/`,
  star: `${ACCESS}school-tax-relief-program-star/`,
  sche: `${ACCESS}senior-citizen-homeowners%CA%BC-exemption-sche/`,
  dhe: `${ACCESS}disabled-homeowners-exemption-dhe/`,
  vetExemption: `${ACCESS}veterans-exemption/`,
  unemployment: `${ACCESS}nys-unemployment-insurance/`,
  oneShotDeal: `${ACCESS}one-shot-deal/`,
  paidFamilyLeave: `${ACCESS}nys-paid-family-leave/`,
  headStart: `${ACCESS}head-start/`,
  infantToddler: `${ACCESS}infant-and-toddler-programs/`,
  compass: `${ACCESS}comprehensive-after-school-system-of-nyc/`,
  faceCenters: `${ACCESS}school-age-and-early-childhood-face-centers/`,
  workforce1: `${ACCESS}workforce-1/`,
  syep: `${ACCESS}summer-youth-employment-program-syep/`,
  learnEarn: `${ACCESS}learn-and-earn/`,
  trainEarn: `${ACCESS}train-and-earn/`,
  olderWorkers: `${ACCESS}older-adult-employment-program/`,
  rees: `${ACCESS}nycha-resident-economic-empowerment-and-sustainability/`,
  section8: `${ACCESS}section-8/`,
  publicHousing: `${ACCESS}public-housing/`,
  housingConnect: `${ACCESS}nyc-housing-connect/`,
  homeFirst: `${ACCESS}homefirst-down-payment-assistance/`,
  cnycn: `${ACCESS}center-for-nyc-neighborhoods/`,
  floodInsurance: `${ACCESS}national-flood-insurance-program/`,
  homebase: `${ACCESS}homebase/`,
  fheps: `${ACCESS}family-homelessness-and-eviction-prevention-supplement-fheps/`,
  shelter: `${ACCESS}homeless-intake-shelters-and-drop-in-centers-dics/`,
  cooling: `${ACCESS}cooling-assistance-benefit/`,
  bigAppleConnect: `${ACCESS}big-apple-connect/`,
  broadband: `${ACCESS}affordable-broadband-act/`,
  familyJustice: `${ACCESS}family-justice-centers/`,
  nyConnects: `${ACCESS}nyc-ny-connects/`,
};

/** Agency pages for programs ACCESS NYC doesn't cover: "apply" opens an application, "info" a page about it. */
const TAXES = "https://www.nyc.gov/site/dca/talk-money/file-your-taxes.page";
export const AGENCY: Partial<Record<ProgramId, { url: string; kind: "apply" | "info" }>> = {
  eitc: { url: TAXES, kind: "info" },
  childTaxCredit: { url: TAXES, kind: "info" },
  careTaxCredit: { url: TAXES, kind: "info" },
  freeTaxPrep: { url: TAXES, kind: "apply" },
  lifeline: { url: "https://www.lifelinesupport.org/get-started/", kind: "apply" },
  schoolFood: { url: "https://www.schools.nyc.gov/school-life/food/free-meals-for-all", kind: "info" },
  qhp: { url: "https://nystateofhealth.ny.gov/", kind: "apply" },
  epic: { url: "https://www.health.ny.gov/health_care/epic/", kind: "info" },
  medicareSavings: { url: "https://www.nyc.gov/assets/hra/downloads/pdf/services/micsa/med_savings_prog.pdf", kind: "info" },
  nyc988: { url: "https://nyc988.cityofnewyork.us/en/", kind: "info" },
  hasa: { url: "https://www.nyc.gov/site/hra/help/hiv-aids-services.page", kind: "info" },
  financialCounseling: { url: "https://a866-dcwpwb.nyc.gov/talkmoney/book-appointment", kind: "apply" },
  childSupport: { url: "https://childsupport.ny.gov/enroll", kind: "apply" },
  prenatalLeave: { url: "https://www.ny.gov/programs/new-york-state-paid-prenatal-leave", kind: "info" },
  lyfe: { url: "https://lyfenyc.org/", kind: "info" },
  text2work: { url: "https://www.nyc.gov/site/businesslink/contact/txt-2-work.page", kind: "info" },
  weSpeakNyc: { url: "https://wespeaknyc.cityofnewyork.us/", kind: "info" },
  ferryDiscount: { url: "https://www.ferry.nyc/ticketing-info/", kind: "info" },
  accessARide: { url: "https://new.mta.info/accessibility/paratransit", kind: "info" },
  mitchellLama: { url: "https://www.nyc.gov/site/hpd/services-and-information/mitchell-lama-program.page", kind: "info" },
  hudVash: { url: "https://www.va.gov/homeless/hud-vash.asp", kind: "info" },
  rightToCounsel: { url: "https://www.nyc.gov/site/hra/help/legal-services-for-tenants.page", kind: "info" },
  immigrationLegal: { url: "https://www.nyc.gov/site/immigrants/help/legal-services/actionnyc.page", kind: "info" },
  aps: { url: "https://www.nyc.gov/site/hra/help/adult-protective-services.page", kind: "info" },
};

export type Link = { href: string; kind: "access" | "apply" | "info" };

/** The best place to go next for a program: its ACCESS NYC page in the page's language, else the agency's. */
export function programLink(id: ProgramId, l: Locale = getLocale()): Link | undefined {
  const access = applyLink(id, l);
  if (access) return { href: access, kind: "access" };
  const a = AGENCY[id];
  return a && { href: a.url, kind: a.kind };
}
