// The guide's goals: each is a sentence with one blank, and the question it sends. The sentences
// are the ones Ask already answers (a building's verdict, its sunlight, crime against the city, typical rent, a
// business by name, two places side by side), so a goal never leads to a dead end.
import { m } from "../../paraglide/messages.js";

export type GoalId = "building" | "park" | "sun" | "safe" | "rent" | "food" | "compare" | "help" | "any";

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
    get tab() { return m.side_goal_tab_building(); },
    short: "what you might not know",
    before: "What should I know about",
    after: "?",
    example: "1 Stuyvesant Oval, Manhattan",
    label: "Type an address",
    hint: "Open problems, pests, rent stabilization, flooding, sunlight and who owns it, most important first.",
  },
  {
    // Street cleaning (ADR 0033): opens the map with every curb colored for right now.
    id: "park",
    get tab() { return m.side_goal_tab_park(); },
    short: "which side, until when",
    before: "Can I park my car at",
    after: "right now?",
    example: "1st Ave & E 17th St",
    label: "Type a corner or an address",
    hint: "Street cleaning on each side of the street, colored for right now, with holidays.",
  },
  {
    id: "sun",
    get tab() { return m.side_goal_tab_sun(); },
    short: "how much sun it gets",
    before: "How much sun does",
    after: "get?",
    example: "1 Stuyvesant Oval, Manhattan",
    label: "Type an address",
    hint: "Hours of direct sun on its top and ground floors, and new buildings going up next to it.",
  },
  {
    id: "safe",
    get tab() { return m.side_goal_tab_safe(); },
    short: "crime compared with the city",
    before: "Is",
    after: "safe?",
    example: "Bushwick",
    label: "Type a neighborhood, ZIP code or address",
    hint: "Reported crime, against the rest of the city.",
  },
  {
    id: "rent",
    get tab() { return m.side_goal_tab_rent(); },
    short: "typical rent",
    before: "What does rent cost in",
    after: "?",
    example: "Astoria",
    label: "Type a neighborhood, ZIP code or address",
    hint: "The typical rent there, and how it compares with the city.",
  },
  {
    id: "food",
    get tab() { return m.side_goal_tab_food(); },
    short: "inspection grades",
    before: "Is",
    after: "clean?",
    example: "Joe's Pizza, Carmine St",
    label: "Type a restaurant name and street",
    hint: "Its health inspection grades and what the inspectors found.",
  },
  {
    id: "compare",
    get tab() { return m.side_goal_tab_compare(); },
    short: "side by side",
    before: "Compare",
    after: "",
    example: "Williamsburg vs Bushwick",
    label: "Type two places, with vs between them",
    hint: "Two buildings or two neighborhoods, side by side.",
  },
  {
    // Free help (ADR 0035): the Help layer at that place, every kind with its chips.
    id: "help",
    get tab() { return m.side_goal_tab_help(); },
    short: "food, shelter, Wi-Fi nearby",
    before: "Free help near",
    after: "",
    example: "Union Square",
    label: "Type a place, an address or near me",
    hint: "Food pantries, drop-in centers, benefits offices, clinics, Wi-Fi and restrooms, with what's open now.",
  },
  {
    id: "any",
    get tab() { return m.side_goal_tab_any(); },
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
 * businesses set: without it the question fell to a citywide inspection map (QA-102). "Parking"
 * needs the street cleaning set, and "Free help" the help set.
 */
export function goalsFor(datasets: Readonly<Record<string, unknown>>): Goal[] {
  return GOALS.filter(
    (g) =>
      (g.id !== "food" || "businesses" in datasets) &&
      (g.id !== "park" || "asp" in datasets) &&
      (g.id !== "help" || "help" in datasets),
  );
}

/**
 * A blank that is already a whole question ("is it safe to walk home at night near …", "rent in a
 * cheap 2 bedroom near the L train"): it leads with a question word or the goal's own words, so
 * wrapping it in the goal's sentence would say it twice (QA-132). It is asked as typed.
 */
const WHOLE_RE = /^(is|are|was|were|am|how|what|whats|what's|where|which|who|whose|why|when|can|could|does|do|did|should|would|will|any|show|find|list|compare|rent|rents|cheapest|safest|best|worst)\b/i;
export const isWholeQuestion = (blank: string) => WHOLE_RE.test(blank.trim());

/**
 * A goal's example as the reader sees it on its button, in the page's language. The question sent is
 * still exampleOf's: the search reader reads English only (ADR 0037), so a Spanish page shows the
 * example in Spanish and asks it in English.
 */
export function exampleLabel(g: Goal): string {
  switch (g.id) {
    case "building": return m.side_goal_ex_building();
    case "park": return m.side_goal_ex_park();
    case "sun": return m.side_goal_ex_sun();
    case "safe": return m.side_goal_ex_safe();
    case "rent": return m.side_goal_ex_rent();
    case "food": return m.side_goal_ex_food();
    case "compare": return m.side_goal_ex_compare();
    case "help": return m.side_goal_ex_help();
    case "any": return m.side_goal_ex_any();
  }
}

/** What a goal covers, in a few words, in the page's language (the home page's look-up row). */
export function goalShort(g: Goal): string {
  switch (g.id) {
    case "building": return m.side_goal_short_building();
    case "park": return m.side_goal_short_park();
    case "sun": return m.side_goal_short_sun();
    case "safe": return m.side_goal_short_safe();
    case "rent": return m.side_goal_short_rent();
    case "food": return m.side_goal_short_food();
    case "compare": return m.side_goal_short_compare();
    case "help": return m.side_goal_short_help();
    case "any": return m.side_goal_short_any();
  }
}

/** A goal's example as the whole question it puts in the guide's box: "Is Bushwick safe?". */
export function exampleOf(g: Goal): string {
  const q = questionFor(g.id, g.example);
  return `${q.charAt(0).toUpperCase()}${q.slice(1)}${/[?]$/.test(q) || g.id === "compare" || g.id === "building" || g.id === "help" ? "" : "?"}`;
}

/** The question a goal sends: the sentence with the blank filled, in the words Ask expects. */
export function questionFor(id: GoalId, blank: string): string {
  const b = blank.trim().replace(/[?.!]+$/, "");
  if (id !== "compare" && id !== "any" && isWholeQuestion(b)) return b;
  // "walking near Penn Station" is a search, not a place to put in the blank.
  if (id === "safe" && /\bnear\b/i.test(b)) return /\bsafe/i.test(b) ? b : `is it safe ${b}`;
  switch (id) {
    case "building":
      return b;
    case "park":
      return `can I park my car at ${b} right now?`;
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
    case "help":
      return /\bnear\b/i.test(b) ? `free help ${b}` : `free help near ${b}`;
    case "any":
      return b;
  }
}
