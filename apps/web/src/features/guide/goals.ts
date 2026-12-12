// Guide goals: example questions and sentence templates matched to what Ask already answers.
import { m } from "../../paraglide/messages.js";

export type GoalId = "building" | "park" | "sun" | "safe" | "rent" | "food" | "compare" | "help" | "any";
export interface Goal { id: GoalId; tab: string; before: string; after: string; example: string; label: string; hint: string; short: string }

export const GOALS: Goal[] = [
  { id: "building", get tab() { return m.side_goal_tab_building(); }, short: "what you might not know", before: "What should I know about", after: "?", example: "1 Stuyvesant Oval, Manhattan", label: "Type an address", hint: "Open problems, pests, rent stabilization, flooding, sunlight and who owns it, most important first." },
  { id: "park", get tab() { return m.side_goal_tab_park(); }, short: "which side, until when", before: "Can I park my car at", after: "right now?", example: "1st Ave & E 17th St", label: "Type a corner or an address", hint: "Street cleaning on each side of the street, colored for right now, with holidays." },
  { id: "sun", get tab() { return m.side_goal_tab_sun(); }, short: "how much sun it gets", before: "How much sun does", after: "get?", example: "1 Stuyvesant Oval, Manhattan", label: "Type an address", hint: "Hours of direct sun on its top and ground floors, and new buildings going up next to it." },
  { id: "safe", get tab() { return m.side_goal_tab_safe(); }, short: "crime compared with the city", before: "Is", after: "safe?", example: "Bushwick", label: "Type a neighborhood, ZIP code or address", hint: "Reported crime, against the rest of the city." },
  { id: "rent", get tab() { return m.side_goal_tab_rent(); }, short: "typical rent", before: "What does rent cost in", after: "?", example: "Astoria", label: "Type a neighborhood, ZIP code or address", hint: "The typical rent there, and how it compares with the city." },
  { id: "food", get tab() { return m.side_goal_tab_food(); }, short: "inspection grades", before: "Is", after: "clean?", example: "Joe's Pizza, Carmine St", label: "Type a restaurant name and street", hint: "Its health inspection grades and what the inspectors found." },
  { id: "compare", get tab() { return m.side_goal_tab_compare(); }, short: "side by side", before: "Compare", after: "", example: "Williamsburg vs Bushwick", label: "Type two places, with vs between them", hint: "Two buildings or two neighborhoods, side by side." },
  { id: "help", get tab() { return m.side_goal_tab_help(); }, short: "food, shelter, Wi-Fi nearby", before: "Free help near", after: "", example: "Union Square", label: "Type a place, an address or near me", hint: "Food pantries, drop-in centers, benefits offices, clinics, Wi-Fi and restrooms, with what's open now." },
  { id: "any", get tab() { return m.side_goal_tab_any(); }, short: "any question about a place", before: "", after: "", example: "rats near 350 5th Ave", label: "Type your question", hint: "Type an address, a neighborhood, a ZIP code or any question about a place." },
];

export const goalsFor = (datasets: Readonly<Record<string, unknown>>): Goal[] =>
  GOALS.filter((g) => (g.id !== "food" || "businesses" in datasets) && (g.id !== "park" || "asp" in datasets) && (g.id !== "help" || "help" in datasets));

const WHOLE_RE = /^(is|are|was|were|am|how|what|whats|what's|where|which|who|whose|why|when|can|could|does|do|did|should|would|will|any|show|find|list|compare|rent|rents|cheapest|safest|best|worst)\b/i;
export const isWholeQuestion = (blank: string) => WHOLE_RE.test(blank.trim());

const EX_LABEL: Record<GoalId, () => string> = {
  building: m.side_goal_ex_building, park: m.side_goal_ex_park, sun: m.side_goal_ex_sun,
  safe: m.side_goal_ex_safe, rent: m.side_goal_ex_rent, food: m.side_goal_ex_food,
  compare: m.side_goal_ex_compare, help: m.side_goal_ex_help, any: m.side_goal_ex_any,
};
export const exampleLabel = (g: Goal): string => EX_LABEL[g.id]();

export function exampleOf(g: Goal): string {
  const q = questionFor(g.id, g.example);
  return `${q.charAt(0).toUpperCase()}${q.slice(1)}${/[?]$/.test(q) || g.id === "compare" || g.id === "building" || g.id === "help" ? "" : "?"}`;
}

export function questionFor(id: GoalId, blank: string): string {
  const b = blank.trim().replace(/[?.!]+$/, "");
  if (id !== "compare" && id !== "any" && isWholeQuestion(b)) return b;
  if (id === "safe" && /\bnear\b/i.test(b)) return /\bsafe/i.test(b) ? b : `is it safe ${b}`;
  switch (id) {
    case "park": return `can I park my car at ${b} right now?`;
    case "sun": return `how much sun does ${b} get?`;
    case "safe": return `is ${b} safe`;
    case "rent": return /\b(cheap\w*|affordable|near|under|below|bedrooms?|studios?|apartments?|\d ?br|budget|where)\b|\$/i.test(b) ? b : `rent in ${b}`;
    case "food": return `is ${b} clean`;
    case "help": return /\bnear\b/i.test(b) ? `free help ${b}` : `free help near ${b}`;
    default: return b;
  }
}
