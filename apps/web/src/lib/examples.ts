// The examples under the command line (features/search/Examples): one working example per kind of
// input, each saying in a few words what it opens. Each lands on its answer (test/firstRun and the
// e2e journeys check them); the Spanish wordings are the ones the Spanish golden list grades.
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
  { kind: "address", q: "1 Stuyvesant Oval, Manhattan", opens: m.app_ex_building },
  { kind: "sun", q: "How much sun does 350 5th Ave get?", es: "¿Cuánto sol recibe 350 5th Ave?", opens: m.app_ex_sun },
  { kind: "place", q: "Astoria", opens: m.app_ex_place },
  { kind: "map", q: "Rats in Bushwick", es: "Ratas en Bushwick", opens: m.app_ex_rats },
  { kind: "help", q: "Free food in the Bronx", es: "Despensas de comida en el Bronx", opens: m.app_ex_help, needs: "help" },
  { kind: "compare", q: "Williamsburg vs Bushwick", opens: m.app_ex_compare_opens },
];

/** A row of the box: one of this device's searches, or an example in the page's language. */
export interface ExampleRow {
  kind: ExampleKind | "recent";
  q: string;
  opens?: string;
}

/**
 * The most rows of searches the box offers; with the page capsules under them (one or two lines on a
 * desktop, none on a phone) it stays within eight (Baymard: 4 to 8 on a phone, at most 10 on a desktop).
 */
export const MAX_ROWS = 6;
/** The searches of this device shown, newest first. */
export const MAX_RECENT = 3;
/** Examples always shown, however many recent searches there are. */
const MIN_EXAMPLES = 3;

/**
 * The rows the box shows: up to three recent searches, then examples in the page's language, eight
 * rows at most. An example the reader just searched, or just forgot (`forgot`), is not offered again under it.
 */
export function exampleRows(recent: string[], published: Record<string, unknown>, at?: PageAt, forgot: string[] = []): ExampleRow[] {
  const es = getLocale() === "es";
  const mine = recent.slice(0, MAX_RECENT);
  const seen = new Set([...mine, ...forgot].map((q) => q.trim().toLowerCase()));
  const examples = [...(at ? [aboutPage(at)] : []), ...EXAMPLES]
    // The page's own question takes the place of the general example of its kind.
    .filter((x, i, all) => all.findIndex((y) => y.kind === x.kind) === i)
    .filter((x) => !x.needs || published[x.needs])
    .map((x): ExampleRow => ({ kind: x.kind, q: (es && x.es) || x.q, opens: x.opens() }))
    .filter((x) => !seen.has(x.q.toLowerCase()));
  return [
    ...mine.map((q): ExampleRow => ({ kind: "recent", q })),
    ...examples.slice(0, Math.max(MIN_EXAMPLES, MAX_ROWS - mine.length)),
  ];
}

/** The place the page is about: its own questions lead the examples. */
export interface PageAt {
  name: string;
  /** A building: its sunlight, the question building pages answer first. */
  building: boolean;
}

/** The page's place in the example a reader there is likeliest to ask. */
function aboutPage(at: PageAt): Example {
  return at.building
    ? { kind: "sun", q: `How much sun does ${at.name} get?`, es: `¿Cuánto sol recibe ${at.name}?`, opens: m.app_ex_sun }
    : { kind: "place", q: `Is ${at.name} safe?`, es: `¿Es seguro ${at.name}?`, opens: m.app_ex_safe };
}

export const EXAMPLES_ID = "bh-examples";
