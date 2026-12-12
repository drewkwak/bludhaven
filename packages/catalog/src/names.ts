// Human titles for datasets (QA-83). Catalog names are the publishers' ("Housing Database Project
// Level Files", "DOB NOW: Safety Boiler"); chips, legends and menus show these instead. A dataset not
// listed gets its catalog name, tidied by friendlyName. The catalog name stays in the index and on the
// source line, and menus still match it when typed.

import { TITLES_ES } from "./names.es";
import { TITLES_ZH_HANS } from "./names.zh-hans";
import { TITLES_ZH_HANT } from "./names.zh-hant";
import { language } from "./language";

/** id -> title, sentence case, for the datasets people reach most and those whose names say least. */
export const TITLES: Record<string, string> = {
  hpd: "HPD violations",
  ehdp: "Health and environment by neighborhood",
  "311": "311 requests",
  affordable: "Affordable units started",
  dob: "Building permits",
  dobviol: "Building violations",
  dobcomplaints: "Building complaints",
  ecb: "Building violations with fines",
  dobfilings: "Construction job filings",
  dobbispermits: "Building permits, older system",
  dobbisjobs: "Construction job filings, older system",
  dcwpinsp: "Consumer protection inspections",
  cofo: "Certificates of occupancy",
  projects: "Construction and new housing",
  "housing-database-project-level": "New housing projects",
  "active-projects-under": "Active construction sites",
  "dob-stalled-construction-sites": "Stalled construction sites",
  "construction-related-incidents": "Construction accidents",
  "dob-safety-violations": "Building safety violations",
  "dob-now-elevator-safety": "Elevator inspections",
  "dob-now-electrical-permit": "Electrical permits",
  "dob-now-certificate-of-occupancy": "Certificates of occupancy, new system",
  "dob-now-build-elevator-permit": "Elevator permits",
  "dob-now-build-limited-alteration": "Small alteration permits",
  "dob-now-safety-facades": "Facade inspections",
  "dob-now-safety-parking-structure": "Parking garage inspections",
  "dob-now-safety-boiler": "Boiler inspections",
  "dob-after-hour-variance-permits": "After-hours construction permits",
  "dob-sign-application-filings": "Sign permits",
  "dob-cellular-antenna-filings": "Cell antenna filings",
  "dob-license-info": "Licensed building trades",
  "order-to-repair-vacate-orders": "Repair and vacate orders",
  "open-market-order-charges": "City repair charges to landlords",
  "handyman-work-order-charges": "Emergency repair charges to landlords",
  "fee-charges": "HPD fees charged to landlords",
  "buildings-selected-for-the": "Most distressed buildings (AEP)",
  "buildings-selected-for-the-2": "Buildings with underlying conditions",
  "buildings-selected-for-the-heat": "Buildings with heat sensors",
  "certification-of-no-harassment": "No-harassment certification buildings",
  "speculation-watch-list": "Speculation watch list",
  "buildings-subject-to-hpd": "Buildings HPD oversees",
  "nyc-fire-department-building": "Buildings the fire department vacated",
  "local-law-159-of-2019-vacate": "Relocation charges after vacate orders",
  "advertised-lotteries-on-housing": "Affordable housing lotteries",
  "low-income-housing-tax-credits": "Low-income housing tax credits (9%)",
  "low-income-housing-tax-credits-2": "Low-income housing tax credits (4%)",
  "485-x-affordable-neighborhoods": "485-x tax break registrations",
  "421-a-affordable-new-york": "421-a tax break extensions",
  "tax-lien-sale-lists": "Tax lien sale list",
  "dohmh-indoor-environmental": "Indoor air and mold complaints",
  "dohmh-school-cafeteria": "School cafeteria inspections",
  "dohmh-health-map-hepatitis": "Hepatitis rates",
  "dohmh-hiv-service-directory": "HIV services",
  "self-reported-drinking-water": "Water tank inspections",
  "nyc-cooling-tower-registrations": "Cooling towers",
  "nyc-cooling-tower-system": "Cooling tower inspections",
  "asbestos-control-program": "Asbestos work permits",
  "dcwp-consumer-complaints": "Consumer complaints",
  "bic-issued-violations": "Trade waste violations",
  "bic-complaints-inquiries": "Trade waste complaints",
  "food-service-establishment-last": "Food service inspections, state",
  "food-service-establishment": "Food service inspections, state, since 2005",
  "food-safety-inspections-current": "Food store ratings",
  "retail-food-stores": "Food stores",
  "oer-cleanup-sites": "Brownfield cleanup sites",
  "environmental-remediation-sites": "Contaminated site cleanups",
  "e-designations-2": "Lots with environmental restrictions",
  "spill-incidents": "Chemical and oil spills",
  "privately-owned-public-spaces": "Privately owned public spaces",
  "city-owned-and-leased-property": "City-owned and leased property",
  "facilities-database": "City facilities",
  facilities: "City facilities, map layer",
  "landmarks-complaints": "Landmark complaints",
  "landmarks-violations": "Landmark violations",
  "individual-landmark-sites": "Landmarks",
  "individual-landmark-and-historic": "Landmark and historic district buildings",
  "designated-and-calendared": "Landmarks designated or under review",
  "nypd-criminal-court-summons": "NYPD criminal summonses, this year",
  "nypd-calls-for-service": "911 calls to NYPD, this year",
  "emergency-response-incidents": "Major emergency incidents",
  "street-closures-due-to": "Street closures for construction",
  "local-law-8-of-2020-complaints": "Illegal parking by city workers",
  "parking-meters-locations-and": "Parking meters",
  "mta-bus-automated-camera": "Bus lane camera tickets",
  "mta-bus-route-segment-speeds": "Bus speeds",
  "mta-subway-station-monthly": "Subway ridership by month",
  "mta-subway-entrances-and-exits": "Subway entrances",
  "mta-subway-elevator-and": "Subway elevators and escalators",
  "childhood-blood-lead-testing-and": "Childhood lead poisoning by ZIP",
  "zoning-application-portal-bbl": "Rezoning applications",
  "nyc-zoning-tax-lot-database": "Zoning by lot",
  "nycha-residential-addresses": "NYCHA addresses",
  "311-service-requests-from-2010": "311 requests, 2010–2019",
  "construction-demolition": "Construction debris haulers",
  "hotels-properties-citywide": "Hotels",
  "linknyc-kiosk-locations": "LinkNYC kiosks",
  "linknyc-kiosk-status": "LinkNYC kiosk status",
  "greenthumb-garden-info": "Community gardens",
  addresspoint: "Address points",
  "tax-lot-polygon": "Tax lots, map layer",
  "tax-lot-face": "Tax lot frontages, map layer",
  "condo-area": "Condo lots, map layer",
  "building-p": "Building footprints, map layer",
  "building-historic": "Demolished buildings, map layer",
  "building-historic-p": "Demolished building footprints, map layer",
};

/**
 * A catalog name made readable when no title is listed: no "Beginning 2009" tails, no bare
 * acronyms in brackets, no "DOB NOW:" system prefix, no word cut off where the index cuts names at 70 characters.
 */
export function friendlyName(raw: string): string {
  let s = raw.trim();
  if (s.length >= 70) s = s.replace(/\s+\S*$/, "");
  s = s
    .replace(/\s*[:,–-]?\s*\b(?:Beginning|Begin)\b.*$/i, "")
    .replace(/\s*\((?:[A-Z][A-Z0-9&]+|ACTIVE|\d{4}-Present)\)/g, "")
    .replace(/\s*\(Year to Date\)/i, "")
    .replace(/^DOB NOW:?\s*(?:(?:Build|Safety)\s*[–-]?\s*)?/, "")
    .replace(/\s+(?:Project|Incident) Level (?:Files|Data)$/i, "");
  // Whatever a cut or a dropped tail left dangling: a connector word, an open bracket, punctuation.
  for (let prev = ""; prev !== s;) {
    prev = s;
    s = s
      .replace(/\s+(?:of|the|by|and|for|to|in|at|on|from|with|through|excluding|that)$/i, "")
      .replace(/\s*\([^)]*$/, "")
      .replace(/(?:\s*[:,–(-]\s*[\w-]{0,3})$|[\s:,–(-]+$/, "")
      .trim();
  }
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : raw;
}

const IN: Record<string, Record<string, string>> = { es: TITLES_ES, "zh-hans": TITLES_ZH_HANS, "zh-hant": TITLES_ZH_HANT };

/** A dataset's human title in a language (the page's by default): listed, else its catalog name
 * tidied. Datasets with no title in that language keep their publisher's English name. */
export const titleOf = (id: string, raw: string, lang = language()) => IN[lang]?.[id] ?? TITLES[id] ?? friendlyName(raw);
