// One source of truth for the workspace: the URL. A new question replaces the whole view; it never
// patches the view before it. Only how the person likes to look at things carries over (dollars,
// the price index, classes, the rail, relief, map or table, and the camera). Everything that says
// what is being asked (place, measure, year, rank, steps, the grammar query, the question text)
// starts from the defaults, so nothing from the last question lingers on the map or in the panel.
import { DEFAULT_SEARCH, type ViewSearch } from "@bludhaven/schema";

/** The fields a new question keeps from the view before it: display preferences and the camera. */
export const KEPT = [
  "dollars",
  "cpi",
  "classes",
  "rail",
  "relief",
  "view",
  "z",
  "pitch",
  "bearing",
] as const satisfies readonly (keyof ViewSearch)[];

/** The view a new question starts from: the defaults, plus the person's display preferences. */
export function freshBase(prev: ViewSearch): ViewSearch {
  const out: ViewSearch = { ...DEFAULT_SEARCH, sel: [], layers: [...DEFAULT_SEARCH.layers], steps: [] };
  for (const k of KEPT) if (prev[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = prev[k];
  return out;
}

/** The next view: a new question replaces it (fresh), a refinement (a chip, a year, a click) patches it. */
export function nextSearch(prev: ViewSearch, patch: Partial<ViewSearch>, fresh = false): ViewSearch {
  return { ...(fresh ? freshBase(prev) : prev), ...patch };
}
