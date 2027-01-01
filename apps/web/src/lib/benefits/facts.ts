// What we know about a household, as the benefits rules read it. Every field is optional: an
// unanswered question stays undefined, and a rule that needs it says so instead of guessing.
// These facts never leave the device: no storage, no URL, no analytics, no model call.

/** How a person relates to the person answering (the head of household). */
export type Rel =
  "self" | "spouse" | "partner" | "child" | "stepchild" | "fosterchild" | "grandchild" | "sibling" | "parent" | "other";

/** Income kinds the rules tell apart. Amounts are gross, per month. */
export type IncomeKind =
  | "wages"
  | "selfEmployment"
  | "boarder"
  | "unemployment"
  | "cashAssistance"
  | "ssi"
  | "ssDisability"
  | "ssRetirement"
  | "ssSurvivor"
  | "ssDependent"
  | "veteran"
  | "pension"
  | "childSupport"
  | "alimony"
  | "workersComp"
  | "nysDisability"
  | "rental"
  | "investment"
  | "gifts"
  | "other";

export interface Income {
  kind: IncomeKind;
  /** Gross dollars per month. */
  monthly: number;
}

export interface Person {
  rel: Rel;
  age?: number;
  pregnant?: boolean;
  disabled?: boolean;
  blind?: boolean;
  student?: boolean;
  fullTimeStudent?: boolean;
  unemployed?: boolean;
  workedLast18Months?: boolean;
  medicaid?: boolean;
  disabilityMedicaid?: boolean;
  /** Served in the U.S. armed forces. */
  veteran?: boolean;
  /** This person's incomes; undefined when not asked, [] when they have none. */
  incomes?: Income[];
}

/** Regulated rentals the rent-freeze programs (SCRIE/DRIE) accept. */
export const REGULATED = ["stabilized", "controlled", "mitchellLama", "hdfc", "section213", "regulatedHotel"] as const;
/** "unsure": the person does not know; the apartment's status is the same for everyone living in it. */
export type RentKind = (typeof REGULATED)[number] | "market" | "nycha" | "familyHome" | "condo" | "other" | "unsure";

export type Housing = "rent" | "nycha" | "own" | "shelter" | "withOthers" | "hotel";

/** Problems that need action before money: they bring their own plans, ahead of the program list. */
export type Urgent = "shutoff" | "eviction" | "noFood" | "noHeat" | "homeless";

export interface Household {
  people: Person[];
  /** Household income per month when the person gave one total instead of per person. */
  totalMonthly?: number;
  /** True when the total is mostly from work (wages or self-employment). */
  totalIsEarned?: boolean;
  housing?: Housing;
  rentKind?: RentKind;
  onLease?: boolean;
  rent?: number;
  heatIncluded?: boolean;
  /** Out-of-pocket child or dependent care, dollars per month. */
  careCost?: number;
  childSupportPaid?: number;
  /** What needs action now; [] when the person said none of these. */
  urgent?: Urgent[];
}

/** The facts a question can settle; the engine asks for the one that settles the most. */
export type Fact =
  | "household"
  | "ages"
  | "income"
  | "earned"
  | "housing"
  | "rentKind"
  | "onLease"
  | "careCost"
  | "pregnant"
  | "disability"
  | "medicaid"
  | "married"
  | "unemployed"
  | "urgent"
  | "veteran";
