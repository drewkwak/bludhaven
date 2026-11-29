// Hand-configured datasets added after tier 1 (packages/pipeline/src/sources/points/expansion.ts).
import type { DatasetInfo } from "./tier1";

const NYC = (id: string) => `https://data.cityofnewyork.us/d/${id}`;
const OPEN = "NYC Open Data, attribution requested";

export const EXPANSION_DATASETS: Record<string, DatasetInfo> = {
  places: {
    id: "places", name: "Adult health by tract (CDC PLACES)", source: "Centers for Disease Control and Prevention, PLACES",
    sourceUrl: "https://data.cdc.gov/d/yjkw-uj5s", geography: "Census tracts, NTAs, ZIPs", cadence: "Yearly", licence: "Public domain", domain: "health",
    notes: "Model-based estimates of the share of adults with each condition or risk (obesity, diabetes, asthma, depression, no health insurance, food and housing insecurity and more), from the 2023 BRFSS survey and the census, on 2020 tracts. Estimates, not counts: small tracts carry wide intervals. NTA and ZIP values are the median of their tracts.",
  },
  fdny: {
    id: "fdny", name: "FDNY fire and emergency dispatch", source: "Fire Department of the City of New York",
    sourceUrl: NYC("8m42-w767"), geography: "ZIPs", cadence: "Yearly", licence: OPEN, domain: "safety",
    notes: "Every incident FDNY fire units were dispatched to since 2005, by kind: structural and non-structural fires, medical and non-medical emergencies, and false alarms. Placed by the incident's ZIP only.",
  },
  grades: {
    id: "grades", name: "Restaurant letter grades", source: "NYC Department of Health and Mental Hygiene",
    sourceUrl: NYC("43nn-pn8j"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "health",
    notes: "Letter grades posted after restaurant inspections (A, B, C, or a pending placard), counted as graded inspections by grade month, since 2024. The share graded A is the food safety rating of an area. The source keeps only about the last three years of each restaurant's inspections.",
  },
  ems: {
    id: "ems", name: "EMS dispatch", source: "Fire Department of the City of New York (EMS)",
    sourceUrl: NYC("76xm-jjuj"), geography: "ZIPs", cadence: "Yearly", licence: OPEN, domain: "health",
    notes: "Every ambulance incident since 2005 by its final call type (sick, injury, difficulty breathing, cardiac and more). Placed by the incident's ZIP only; counted by year.",
  },
};
