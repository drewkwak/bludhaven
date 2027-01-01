// The priority streets pages' sources: DOT's plan (its map is the list) and the two city datasets
// the tracing was matched and checked against.
import { m } from "../../paraglide/messages.js";

export const PLAN_PDF = "https://www.nyc.gov/html/dot/downloads/pdf/nyc-streets-plan.pdf";

export const PS_SOURCES = () => [
  { href: PLAN_PDF, label: m.ps_src_plan() },
  {
    href: "https://data.cityofnewyork.us/City-Government/NYC-Street-Centerline-CSCL-/inkn-q76z",
    label: m.ps_src_center(),
  },
  {
    href: "https://data.cityofnewyork.us/Public-Safety/Motor-Vehicle-Collisions-Crashes/h9gi-nx95",
    label: m.ps_src_crash(),
  },
];
