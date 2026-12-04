// The examples under the command line (features/search/Examples): one working example per kind of
// input, each saying in a few words what it opens. Every one is on a golden search list (evals/search),
// in English and in Spanish, so none leads to a dead end.
import { m } from "../paraglide/messages.js";
import { getLocale } from "./i18n";

export type ExampleKind = "address" | "sun" | "place" | "map" | "help" | "compare";

export interface Example {
  kind: ExampleKind;
  /** What fills the box on an English page. */
  q: string;
  /** The same search as a Spanish page reads it (cases.es.ts); absent when the words read the same. */
  es?: string;
  opens: () => string;
  /** Shown only once this dataset is published. */
  needs?: string;
}

/** Every example must land somewhere useful on a server with only the core datasets (test/firstRun). */
export const EXAMPLES: Example[] = [
  { kind: "address", q: "350 5th Ave, Manhattan", opens: m.app_ex_building },
  { kind: "sun", q: "how much sun does 1 Stuyvesant Oval get?", es: "¿Cuánto sol recibe 1 Stuyvesant Oval, Manhattan?", opens: m.app_ex_sun },
  { kind: "place", q: "Astoria", opens: m.app_ex_place },
  { kind: "map", q: "rats in Bushwick", es: "ratas en Bushwick", opens: m.app_ex_rats },
  { kind: "help", q: "free food in the Bronx", es: "despensas de comida en el Bronx", opens: m.app_ex_help, needs: "help" },
  { kind: "compare", q: "Williamsburg vs Bushwick", opens: m.app_ex_compare_opens },
];

/** A row of the box: one of this device's searches, or an example in the page's language. */
export interface ExampleRow {
  kind: ExampleKind | "recent";
  q: string;
  opens?: string;
}

/**
 * The most rows of searches the box offers; the row of page capsules under them makes eight
 * (Baymard: 4 to 8 on a phone, no more than 10 on a desktop).
 */
export const MAX_ROWS = 7;
/** The searches of this device shown, newest first. */
export const MAX_RECENT = 3;
/** Examples always shown, however many recent searches there are. */
const MIN_EXAMPLES = 4;

/**
 * The rows the box shows: up to three recent searches, then examples in the page's language, eight
 * rows at most. An example the reader just searched is not offered again under it.
 */
export function exampleRows(recent: string[], published: Record<string, unknown>): ExampleRow[] {
  const es = getLocale() === "es";
  const mine = recent.slice(0, MAX_RECENT);
  const seen = new Set(mine.map((q) => q.trim().toLowerCase()));
  const examples = EXAMPLES.filter((x) => !x.needs || published[x.needs])
    .map((x): ExampleRow => ({ kind: x.kind, q: (es && x.es) || x.q, opens: x.opens() }))
    .filter((x) => !seen.has(x.q.toLowerCase()));
  return [
    ...mine.map((q): ExampleRow => ({ kind: "recent", q })),
    ...examples.slice(0, Math.max(MIN_EXAMPLES, MAX_ROWS - mine.length)),
  ];
}

export const EXAMPLES_ID = "bh-examples";
