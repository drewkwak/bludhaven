// Presets (ADR 0015, "Presets"): saved measure lists with group labels, kept as data. A new use case
// ("compare two schools", "two blocks for a store") is a new entry here and no code. `m=@home`
// expands to HOME. A measure reads a building lane (`lane`, C4 buildings) at a lot, and an event
// dataset's cube (`dataset` + `cat`) at an area; polarity and denominator follow C11's MeasureMeta.
import type { Denominator, MeasureMeta } from "@bludhaven/schema";

export interface PresetMeasure {
  id: string;
  label: string;
  polarity: MeasureMeta["polarity"];
  denominator: Extract<Denominator, "homes" | "residents" | "none">;
  lane?: string;
  dataset?: string;
  cat?: string;
  /** One line under the row when the number needs a warning to read right (MeasureMeta.bias). */
  note?: string;
}
export interface PresetGroup {
  title: string;
  measures: PresetMeasure[];
}
export interface Preset {
  id: string;
  title: string;
  groups: PresetGroup[];
  /** What the use case needs that isn't published yet. */ notYet?: string[];
}

/** For someone choosing between homes: the building, the landlord, the block's safety and streets. */
export const HOME: Preset = {
  id: "home",
  title: "Choosing a home",
  notYet: [],
  groups: [
    {
      title: "The building",
      measures: [
        {
          id: "hpdviol",
          label: "HPD violations",
          polarity: "worse",
          denominator: "homes",
          lane: "hpdviol",
          dataset: "hpd",
        },
        {
          id: "hpdviol:C",
          label: "Immediately hazardous (class C)",
          polarity: "worse",
          denominator: "homes",
          lane: "hpdviol:C",
        },
        {
          id: "hpdcomp",
          label: "HPD complaints",
          polarity: "worse",
          denominator: "homes",
          lane: "hpdcomp",
          dataset: "hpdcomplaints",
        },
        {
          id: "heat",
          label: "Heat and hot water problems",
          polarity: "worse",
          denominator: "homes",
          // The building's own HPD heat complaints when its file splits them by type, so the home report
          // and the heat answer count the same thing (the report said 21 for the tract, the answer 217).
          lane: "hpdcomp:HEAT/HOT WATER",
          dataset: "hpdcomplaints",
          cat: "heat-hot-water",
        },
        {
          id: "dobviol",
          label: "DOB violations",
          polarity: "worse",
          denominator: "homes",
          lane: "dobviol",
          dataset: "dobviol",
        },
        {
          id: "ecb",
          label: "ECB violations",
          polarity: "worse",
          denominator: "homes",
          lane: "ecb",
          dataset: "ecb",
        },
        {
          id: "bedbugs",
          label: "Units reported with bedbugs",
          polarity: "worse",
          denominator: "homes",
          dataset: "bedbugs",
          cat: "infested_units",
          note: "From owners' yearly filings, which the law requires but few check.",
        },
      ],
    },
    {
      title: "Tenancy",
      measures: [
        {
          id: "evict",
          label: "Evictions",
          polarity: "worse",
          denominator: "homes",
          lane: "evict",
          dataset: "evictions",
        },
        {
          id: "litig",
          label: "Housing court cases (HPD)",
          polarity: "worse",
          denominator: "homes",
          lane: "litig",
          dataset: "litigations",
        },
        {
          id: "sales",
          label: "Sales",
          polarity: "neutral",
          denominator: "none",
          lane: "sales",
        },
      ],
    },
    {
      title: "Safety",
      measures: [
        {
          id: "felony",
          label: "Felony complaints",
          polarity: "worse",
          denominator: "residents",
          dataset: "nypd",
          cat: "felony",
        },
        {
          id: "nypd",
          label: "All crime complaints",
          polarity: "worse",
          denominator: "residents",
          dataset: "nypd",
        },
        {
          id: "shootings",
          label: "Shootings",
          polarity: "worse",
          denominator: "residents",
          dataset: "shootings",
        },
        {
          id: "arrests",
          label: "Arrests",
          polarity: "neutral",
          denominator: "residents",
          dataset: "arrests",
          note: "Arrests measure police activity as much as crime, so they are shown without a better or worse.",
        },
      ],
    },
    {
      title: "Streets",
      measures: [
        {
          id: "crashes",
          label: "Crashes",
          polarity: "worse",
          denominator: "residents",
          dataset: "collisions",
        },
        {
          id: "peds",
          label: "Pedestrians injured",
          polarity: "worse",
          denominator: "residents",
          dataset: "collisions",
          cat: "pedestrians_injured",
        },
        {
          id: "killed",
          label: "People killed in crashes",
          polarity: "worse",
          denominator: "residents",
          dataset: "collisions",
          cat: "killed",
        },
        {
          id: "noise",
          label: "311 noise complaints",
          polarity: "worse",
          denominator: "residents",
          dataset: "311x",
          cat: "noise",
        },
        {
          id: "rats",
          label: "Failed rat inspections",
          polarity: "worse",
          denominator: "residents",
          dataset: "rodents",
          cat: "failed-for-rat-activity",
        },
        {
          id: "restaurants",
          label: "Critical restaurant violations",
          polarity: "worse",
          denominator: "none",
          dataset: "restaurants",
          cat: "critical",
          note: "More restaurants mean more inspections, so this tracks how many places there are to eat as much as how clean they are.",
        },
        {
          id: "trees",
          label: "Street trees",
          polarity: "better",
          denominator: "none",
          dataset: "trees",
          note: "From the 2015 tree census, the latest the city has published.",
        },
        {
          id: "childcare",
          label: "Child care programs",
          polarity: "better",
          denominator: "none",
          dataset: "childcare",
        },
      ],
    },
  ],
};

export const PRESETS: Record<string, Preset> = { home: HOME };
