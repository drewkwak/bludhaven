// Searches for the Streets Plan's priority streets, and the community board one names. Loaded by
// the search on a search, so no page's first view carries the words.
import { partsOf } from "./names";

const BORO_WORDS: [RegExp, string][] = [
  [/\bmanhattan\b/, "manhattan"],
  [/\bbronx\b|\bbx\b/, "bronx"],
  [/\b(?:brooklyn|bk)\b/, "brooklyn"],
  [/\b(?:queens|qn)\b/, "queens"],
  [/\bstaten island\b/, "staten-island"],
];

/** The board a search names ("brooklyn cb 3", "community board 14 in brooklyn", "junta comunitaria 3 del bronx"), if any. */
export function boardIn(text: string): string | undefined {
  const t = text.toLowerCase();
  const n = /\b(?:cb|community board|community district|cd|junta comunitaria|junta)\s*#?\s*(\d{1,2})\b/.exec(t)?.[1];
  const boro = BORO_WORDS.find(([re]) => re.test(t))?.[1];
  if (!n || !boro) return undefined;
  const key = `${boro}-${Number(n)}`;
  return partsOf(key) ? key : undefined;
}

/** "Streets Plan", "priority corridors", "Vision Zero priority intersections", "plan de calles": the priority streets. */
const ASKED_EN =
  /\b(?:streets? (?:master )?plan|vision zero priorit(?:y|ies)|priority (?:corridors?|intersections?|streets?)|(?:dangerous|deadliest) (?:corridors?|streets) (?:list|plan)|dot priority (?:corridors?|intersections?))\b/i;
const ASKED_ES = /\b(?:plan (?:maestro )?de calles|(?:corredores?|intersecciones?|calles) prioritari[oa]s)\b/i;

/** The search asks for the Streets Plan's priority streets. */
export const priorityAsked = (q: string): boolean => ASKED_EN.test(q) || ASKED_ES.test(q);

/** The page a priority streets search opens: the board's page when one is named, else the list. */
export const priorityHref = (q: string) => {
  const key = boardIn(q);
  return key ? `/priority-streets/${key}` : "/priority-streets";
};
