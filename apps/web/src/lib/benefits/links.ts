// Where to apply: each program's page on ACCESS NYC, the city's own benefits site, which carries the
// documents list and the application link. Only pages seen on access.nyc.gov (Dec 2026) are listed;
// a program without one shows no link rather than a guessed address.
import type { ProgramId } from "./rules";

const ACCESS = "https://access.nyc.gov/programs/";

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
