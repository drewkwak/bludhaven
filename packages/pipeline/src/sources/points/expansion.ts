// Hand-configured sources added after tier 1: health by tract (CDC PLACES), fire and EMS dispatch,
// and better measures for a few generated tier 2 sources. Same shape and pipeline as tier 1.
import type { PointSource } from "./sources";

const NYC_COUNTIES = "countyfips in ('36005','36047','36061','36081','36085')";

/** PLACES measures shown: the crude prevalence (percent of adults) for each. */
const PLACES_MEASURES: [string, string][] = [
  ["obesity", "obesity_crudeprev"], ["diabetes", "diabetes_crudeprev"], ["asthma", "casthma_crudeprev"], ["high_blood_pressure", "bphigh_crudeprev"],
  ["depression", "depression_crudeprev"], ["frequent_mental_distress", "mhlth_crudeprev"], ["smoking", "csmoking_crudeprev"], ["no_health_insurance", "access2_crudeprev"],
  ["poor_general_health", "ghlth_crudeprev"], ["short_sleep", "sleep_crudeprev"], ["any_disability", "disability_crudeprev"], ["loneliness", "loneliness_crudeprev"],
  ["food_insecurity", "foodinsecu_crudeprev"], ["housing_insecurity", "housinsecu_crudeprev"], ["lacks_transportation", "lacktrpt_crudeprev"], ["no_checkup", "checkup_crudeprev"],
];

/** FDNY's EMS call types are short codes; the common ones read better spelled out. */
const EMS_CALL_TYPES: Record<string, string> = {
  SICK: "Sick", INJURY: "Injury", DIFFBR: "Difficulty breathing", UNC: "Unconscious", EDP: "Emotionally disturbed person", DRUG: "Drug or alcohol",
  CARD: "Cardiac", CARDBR: "Cardiac with breathing difficulty", ARREST: "Cardiac arrest", ABDPN: "Abdominal pain", CVA: "Stroke", STNDBY: "Standby",
  FALL: "Fall", MVA: "Vehicle crash", MVAINJ: "Vehicle crash with injury", PEDSTR: "Pedestrian struck", ALTMEN: "Altered mental status", SEIZR: "Seizure",
  EDPC: "Emotionally disturbed person", EDPM: "Emotionally disturbed person", INJMAJ: "Major injury", INJMIN: "Minor injury", SICMIN: "Sick (minor)",
  STATEP: "Status epilepticus", CVAC: "Stroke", RESPIR: "Respiratory", OTHER: "Other",
  UNKNOW: "Unknown", ASTHMA: "Asthma", OBLAB: "Labor", INBLED: "Internal bleeding", TRAUMA: "Trauma", BURNMI: "Minor burn", ANAPH: "Allergic reaction",
};

export const EXPANSION_SOURCES: PointSource[] = [
  {
    // One row per 2020 tract, at the tract's centroid: the median over a tract is the tract's own
    // value; over an NTA or ZIP it is the median of its tracts (not population-weighted).
    dataset: "places", name: "Adult health by tract (CDC PLACES)",
    parts: [{ id: "yjkw-uj5s", portal: "cdc" }],
    date: null, snapshotYear: 2023, snapshotLabel: "2023 (PLACES 2025 release)",
    loc: { kind: "point", col: "geolocation" },
    where: `stateabbr = 'NY' and ${NYC_COUNTIES}`,
    measures: Object.fromEntries(PLACES_MEASURES.map(([k, col]) => [k, `median:${col}` as const])),
    units: Object.fromEntries(PLACES_MEASURES.map(([k]) => [k, "percent"])),
    from: 2023,
  },
  {
    dataset: "fdny", name: "FDNY fire and emergency dispatch",
    parts: [{ id: "8m42-w767" }],
    date: { col: "incident_datetime", kind: "date" },
    loc: { kind: "zip", zip: "zipcode" },
    cat: "incident_classification_group", topK: 8,
    measures: { incidents: "count" }, from: 2005,
  },
  {
    // 30M rows: grouped by ZIP, call type and year a year at a time.
    dataset: "ems", name: "EMS dispatch",
    parts: [{ id: "76xm-jjuj" }],
    date: { col: "incident_datetime", kind: "date" },
    loc: { kind: "zip", zip: "zipcode" },
    cat: "final_call_type", catLabels: EMS_CALL_TYPES, topK: 12,
    measures: { incidents: "count" }, from: 2005, grain: "year",
  },
];

EXPANSION_SOURCES.push({
  // One row per violation, but the grade is the inspection's: distinct restaurants per place, grade
  // and month is the number of graded inspections. Grades are posted after initial inspections that
  // score A and after re-inspections; P and Z are placards for a pending grade.
  dataset: "grades", name: "Restaurant letter grades",
  parts: [{ id: "43nn-pn8j", raw: "43nn-pn8j-grades" }],
  date: { col: "grade_date", kind: "date" },
  loc: { kind: "latlon", lat: "latitude", lon: "longitude" },
  where: "grade in ('A','B','C','P','Z')",
  cat: "grade", topK: 5,
  catLabels: { A: "A", B: "B", C: "C", P: "Grade pending (reopening)", Z: "Grade pending" },
  // The source keeps about three years of each restaurant's inspections: years before 2024 are
  // partial (2023 has half of 2024's rows, 2022 a fifteenth), so the series starts at 2024.
  measures: { graded_inspections: "distinct:camis" }, from: 2024,
});

/** Better measures for generated tier 2 sources, by dataset key (keys stay as generated). */
export const TIER2_OVERRIDES: Record<string, Partial<PointSource>> = {
  // Net new apartments (class A units proposed minus existing) is what the Housing Database is for.
  "housing-database-project-level": {
    // Net units go below zero (a demolition); cube cells can't, so gains and losses are published too.
    measures: { records: "count", net_units: "sum:classanet", units_added: "sum:case(classanet > 0, classanet, true, 0)", units_removed: "sum:case(classanet < 0, -classanet, true, 0)" },
    units: { net_units: "units", units_added: "units", units_removed: "units" },
  },
};
