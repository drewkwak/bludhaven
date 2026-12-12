// Where to apply: each program's page on ACCESS NYC, the city's own benefits site, which carries the
// documents list and the application link. Only pages seen on access.nyc.gov (Dec 2026) are listed;
// a program without one shows no link rather than a guessed address.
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
};
