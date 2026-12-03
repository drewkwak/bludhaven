// One source of truth for the workspace: the URL. A new question replaces the whole view; it never
// patches the view before it. Only how the person likes to look at things carries over (dollars,
// the price index, classes, the rail, relief, map or table, the camera, and the answer on its own). Everything that says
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
  "simple",
] as const satisfies readonly (keyof ViewSearch)[];

/** The view a new question starts from: the defaults, plus the person's display preferences. */
export function freshBase(prev: ViewSearch): ViewSearch {
  const out: ViewSearch = { ...DEFAULT_SEARCH, sel: [], layers: [...DEFAULT_SEARCH.layers], steps: [] };
  for (const k of KEPT) if (prev[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = prev[k];
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const measured = (layers: readonly string[]) => layers.filter((l) => l !== "boro");

/**
 * Whether a refinement changed what is asked, so the typed question no longer says what the screen
 * shows: another measure, kind, year, baseline, rank, place, step or grammar query. Opening one
 * place on the map under a question (nothing selected before) is looking closer, not a new
 * question; moving off a place the question was about is.
 */
export function changesQuestion(prev: ViewSearch, next: ViewSearch): boolean {
  if (!same(measured(prev.layers), measured(next.layers))) return true;
  for (const k of ["lens", "cat", "year", "from", "rank", "focus", "net", "steps", "query"] as const)
    if (!same(prev[k], next[k])) return true;
  return prev.sel.length > 0 && !same(prev.sel, next.sel);
}

/**
 * The next view: a new question replaces it (fresh), a refinement (a chip, a year, a click) patches
 * it. A refinement that changes what is asked drops the typed question (q), so the command line
 * never shows a question about something else above the map; the chips say what is shown.
 */
export function nextSearch(prev: ViewSearch, patch: Partial<ViewSearch>, fresh = false): ViewSearch {
  const next = { ...(fresh ? freshBase(prev) : prev), ...patch };
  if (!fresh && !("q" in patch) && prev.q && changesQuestion(prev, next)) delete next.q;
  return next;
}

/**
 * A workspace view a question opened (free help, street cleaning, restrooms) keeps the question in
 * its link, so the search box still shows the words asked and Back returns to them (QA-350).
 * Pages outside the workspace name their subject in their heading and are left as they are.
 */
export function withAsked(href: string, q: string): string {
  const [path, hash] = href.split("#") as [string, string | undefined];
  const words = q.trim();
  if (!words || !(path === "/" || path.startsWith("/?"))) return href;
  if (new URLSearchParams(path.slice(2)).has("q")) return href;
  const sep = path.includes("?") ? (path.endsWith("?") ? "" : "&") : "?";
  return `${path}${sep}${new URLSearchParams({ q: words })}${hash ? `#${hash}` : ""}`;
}

/**
 * A guide question's answer page, kept simple (ADR 0029): the workspace, and a building's sunlight
 * (QA-116). Other pages have no simple form yet, so they open as they are.
 */
export function withSimple(href: string): string {
  const [path, hash] = href.split("#") as [string, string | undefined];
  const ok = path.startsWith("/?") || (path.startsWith("/b/") && hash === "sunlight");
  if (!ok) return href;
  return `${path}${path.includes("?") ? "&" : "?"}simple=1${hash ? `#${hash}` : ""}`;
}
