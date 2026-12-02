// The examples under the command line (features/search/Examples): one working example per kind of input.
import { m } from "../paraglide/messages.js";
import { getLocale } from "./i18n";

export type ExampleGroup = "addresses" | "sunlight" | "places" | "questions" | "compare" | "help";

export interface Example {
  /** The heading over the first example of each kind; none for the ones after it. */
  group?: ExampleGroup;
  /** What runs. The search reader reads English, so a question stays in English. */
  q: string;
  opens: () => string;
  /** Shown only once this dataset is published. */
  needs?: string;
  /** Reads the same in any language (an address, a place, a ZIP code), so other languages show it too. */
  anyLanguage?: boolean;
}

export const GROUP_LABEL: Record<ExampleGroup, () => string> = {
  addresses: m.app_ex_addresses,
  sunlight: m.app_ex_sunlight,
  places: m.app_ex_places,
  questions: m.app_ex_questions,
  compare: m.app_ex_compare,
  help: m.app_map_help,
};

/** Every example must land somewhere useful on a server with only the core datasets (test/firstRun). */
export const EXAMPLES: Example[] = [
  { group: "addresses", q: "350 5th Ave, Manhattan", opens: m.app_ex_building, anyLanguage: true },
  { q: "is 1 Stuyvesant Oval a good building to rent in?", opens: m.app_ex_building_verdict },
  { group: "sunlight", q: "how much sun does 1 Stuyvesant Oval get?", opens: m.app_ex_sun },
  { q: "is anything being built near 350 5th Ave?", opens: m.app_ex_built_near },
  { group: "places", q: "Astoria", opens: m.app_ex_place, anyLanguage: true },
  { q: "10001", opens: m.app_ex_zip, anyLanguage: true },
  { group: "questions", q: "rats in Bushwick", opens: m.app_ex_rats },
  { q: "evictions in the Bronx", opens: m.app_ex_evictions },
  { group: "compare", q: "Williamsburg vs Bushwick", opens: m.app_ex_compare_opens, anyLanguage: true },
  { group: "help", q: "free food near Grand Central", opens: m.app_ex_help, needs: "help" },
];

/** A row of the examples box, in the page's language. */
export interface ExampleRow { group: string; q: string; opens: string }

/**
 * The examples this page shows. Pages in another language keep only the ones that read the same
 * in it (addresses, places, ZIP codes), since the search reader understands English questions only;
 * each kind's heading moves to the first example of it that is left.
 */
export function exampleRows(published: Record<string, unknown>): ExampleRow[] {
  const all = getLocale() !== "en";
  let kind: ExampleGroup | undefined;
  const rows: ExampleRow[] = [];
  let last: ExampleGroup | undefined;
  for (const x of EXAMPLES) {
    if (x.group) kind = x.group;
    if (x.needs && !published[x.needs]) continue;
    if (all && !x.anyLanguage) continue;
    rows.push({ group: kind && kind !== last ? GROUP_LABEL[kind]() : "", q: x.q, opens: x.opens() });
    last = kind;
  }
  return rows;
}

export const EXAMPLES_ID = "bh-examples";
