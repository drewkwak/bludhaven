// The guide's goals: each is a sentence with one blank, and the question it sends. The sentences
// are the ones Ask already answers (a building's verdict, its sunlight, crime against the city, typical rent, a
// business by name, two places side by side), so a goal never leads to a dead end.
export type GoalId = "building" | "sun" | "safe" | "rent" | "food" | "compare" | "any";

export interface Goal {
  id: GoalId;
  tab: string;
  before: string;
  after: string;
  /** Shown in the empty blank as "e.g. …", and asked as is when the blank is left empty. */
  example: string;
  /** The blank's accessible name. */
  label: string;
  hint: string;
  /** What the answer covers, in a few words beside the goal. */
  short: string;
}

export const GOALS: Goal[] = [
  {
    id: "building",
    tab: "A building",
    short: "complaints, repairs, pests",
    before: "Is",
    after: "a good building to rent in?",
    example: "1 Stuyvesant Oval, Manhattan",
    label: "Type an address",
    hint: "Complaints, repairs, pests and who owns it, compared with buildings like it.",
  },
  {
    id: "sun",
    tab: "Sunlight",
    short: "how much sun it gets",
    before: "How much sun does",
    after: "get?",
    example: "1 Stuyvesant Oval, Manhattan",
    label: "Type an address",
    hint: "Hours of direct sun on its top and ground floors, and new buildings going up next to it.",
  },
  {
    id: "safe",
    tab: "Safety",
    short: "crime compared with the city",
    before: "Is",
    after: "safe?",
    example: "Bushwick",
    label: "Type a neighborhood, ZIP code or address",
    hint: "Reported crime, against the rest of the city.",
  },
  {
    id: "rent",
    tab: "Rent",
    short: "typical rent",
    before: "What does rent cost in",
    after: "?",
    example: "Astoria",
    label: "Type a neighborhood, ZIP code or address",
    hint: "The typical rent there, and how it compares with the city.",
  },
  {
    id: "food",
    tab: "A restaurant",
    short: "inspection grades",
    before: "Is",
    after: "clean?",
    example: "Joe's Pizza, Carmine St",
    label: "Type a restaurant name and street",
    hint: "Its health inspection grades and what the inspectors found.",
  },
  {
    id: "compare",
    tab: "Two places",
    short: "side by side",
    before: "Compare",
    after: "",
    example: "Williamsburg vs Bushwick",
    label: "Type two places, with vs between them",
    hint: "Two buildings or two neighborhoods, side by side.",
  },
  {
    id: "any",
    tab: "Anything",
    short: "any question about a place",
    before: "",
    after: "",
    example: "rats near 350 5th Ave",
    label: "Type your question",
    hint: "Type an address, a neighborhood, a ZIP code or any question about a place.",
  },
];

/**
 * The goals this deployment can answer. "A restaurant" opens a business page, so it needs the
 * businesses set: without it the question fell to a citywide inspection map (QA-102).
 */
export function goalsFor(datasets: Readonly<Record<string, unknown>>): Goal[] {
  return GOALS.filter((g) => g.id !== "food" || "businesses" in datasets);
}

/** The question a goal sends: the sentence with the blank filled, in the words Ask expects. */
export function questionFor(id: GoalId, blank: string): string {
  const b = blank.trim().replace(/[?.!]+$/, "");
  switch (id) {
    case "building":
      return `is ${b} a good building to rent in?`;
    case "sun":
      return `how much sun does ${b} get?`;
    case "safe":
      return `is ${b} safe`;
    case "rent":
      // "cheap 2 bedroom near the L train" is already the question; only a bare place gets "rent in" (QA-129).
      return /\b(cheap\w*|affordable|near|under|below|bedrooms?|studios?|apartments?|\d ?br|budget|where)\b|\$/i.test(b) ? b : `rent in ${b}`;
    case "food":
      return `is ${b} clean`;
    case "compare":
      return b;
    case "any":
      return b;
  }
}
