// The Casefile's store (interaction model v4): the steps of the current case, kept for the tab's
// session, and saved cases, kept in this browser only. Nothing leaves the device.
import { useSyncExternalStore } from "react";

/** Orders [key, value] pairs by key, so two views compare equal whatever order they were built in. */
export const byKey = (a: [string, unknown], b: [string, unknown]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

export interface CaseStep {
  at: number;
  /** Plain words for the view: "HPD violations · Bushwick · 2024". */
  label: string;
  /** The question typed or asked, if the step came from one. */
  q?: string;
  /** How the step was made. */
  via: "typed" | "ask" | "menu";
  /** Serialized C7 search: the whole view, so a step restores exactly. */
  search: Record<string, string | number>;
  ask?: { route: string; models: string[]; cost: number };
}

export interface SavedCase { id: string; name: string; at: number; steps: CaseStep[] }

const CASE_KEY = "bh-case";
const SAVED_KEY = "bh-saved";
const MAX_STEPS = 40;

type State = { steps: CaseStep[]; saved: SavedCase[]; present: number | null };
let state: State = { steps: [], saved: [], present: null };
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    state = { steps: JSON.parse(sessionStorage.getItem(CASE_KEY) ?? "[]"), saved: JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]"), present: null };
  } catch { /* a corrupt store starts empty */ }
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  try {
    if (next.steps) sessionStorage.setItem(CASE_KEY, JSON.stringify(state.steps));
    if (next.saved) localStorage.setItem(SAVED_KEY, JSON.stringify(state.saved));
  } catch { /* storage full or off: the case still works for this page */ }
  subs.forEach((f) => f());
}

const EMPTY: State = { steps: [], saved: [], present: null };

export function useCase(): State {
  return useSyncExternalStore(
    (f) => { load(); subs.add(f); return () => subs.delete(f); },
    () => { load(); return state; },
    () => EMPTY,
  );
}

const same = (a: Record<string, unknown>, b: Record<string, unknown>) => {
  const strip = (x: Record<string, unknown>) => JSON.stringify(Object.entries(x).filter(([k]) => !["z", "pitch", "bearing", "rail", "view"].includes(k)).sort(byKey));
  return strip(a) === strip(b);
};

// The browser's Back and Forward return to views already seen: they are not new steps (QA-101).
let traversedAt = 0;
export const noteTraversal = () => void (traversedAt = Date.now());
if (typeof window !== "undefined") window.addEventListener("popstate", noteTraversal);

/** Add a step, unless it repeats the last view; a step within two seconds of the last replaces it. */
export function recordStep(s: Omit<CaseStep, "at">) {
  load();
  // While presenting, moving between steps must not rewrite the case.
  if (state.present != null) return;
  if (Date.now() - traversedAt < 1500) {
    traversedAt = 0;
    if (state.steps.some((x) => same(x.search, s.search))) return;
  }
  const last = state.steps[state.steps.length - 1];
  if (last && same(last.search, s.search)) {
    // Same view: keep the step, but take a better label (place names load late) or Ask's details.
    if ((s.ask && !last.ask) || s.label !== last.label) set({ steps: [...state.steps.slice(0, -1), { ...last, label: s.label, ...(s.ask ? { ask: s.ask, via: s.via } : {}) }] });
    return;
  }
  const now = Date.now();
  // The answer to the question just typed arriving (its view gains op): the same step, not a second
  // one under the view that showed while it was worked out (QA-81).
  const answered = !!last && !!s.q && last.q === s.q && last.search.op === undefined && s.search.op !== undefined && now - last.at < 60_000;
  const keep = answered || (last && now - last.at < 2000 && last.via === "menu" && s.via === "menu") ? state.steps.slice(0, -1) : state.steps;
  set({ steps: [...keep, { ...s, at: now }].slice(-MAX_STEPS) });
}

export const removeStep = (i: number) => set({ steps: state.steps.filter((_, j) => j !== i) });
export const clearCase = () => set({ steps: [] });

export function saveCase(name: string) {
  const c: SavedCase = { id: Math.random().toString(36).slice(2, 10), name: name.slice(0, 80), at: Date.now(), steps: state.steps };
  set({ saved: [c, ...state.saved].slice(0, 50) });
  return c;
}
export const deleteSaved = (id: string) => set({ saved: state.saved.filter((c) => c.id !== id) });
export const openSaved = (c: SavedCase) => set({ steps: c.steps });

/** Present (interaction model v4): replay the case one step at a time. */
export const setPresent = (i: number | null) => set({ present: i == null ? null : Math.max(0, Math.min(state.steps.length - 1, i)) });
/** The steps now, outside React (tests). */
export const caseSteps = () => state.steps;
