// Businesses of one DCWP license category as dots (ADR 0030: a list of places draws as dots, not as
// shading): the kinds file the businesses set publishes, as pins for the map, and what the list
// can't show. Pure, and loaded only with an answer about a category.
import type { KindEntry, KindRow } from "@bludhaven/schema/businesses";

export interface PinView {
  /** The category, as DCWP writes it. */
  label: string;
  rows: KindRow[];
  active: number;
  points: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      id: number;
      properties: { on: 0 | 1 };
      geometry: { type: "Point"; coordinates: [number, number] };
    }[];
  };
  /** What the license list misses, when it is known to miss a lot. */
  gap?: string;
}

/**
 * Categories whose license list undercounts the shops people mean. Most smoke and vape shops in
 * the city sell without a license (the Sheriff's and OCM's enforcement sweeps since 2023), so the
 * dots are the licensed ones only.
 */
const GAPS: [RegExp, string][] = [
  [
    /tobacco|cigarette/,
    "Licensed dealers only. Most smoke and vape shops in the city sell without a license, so many shops you would see on the street are not on this map.",
  ],
];

export function pinView(label: string, rows: KindRow[]): PinView {
  return {
    label,
    rows,
    active: rows.filter((r) => r[5]).length,
    points: {
      type: "FeatureCollection",
      features: rows.map((r, i) => ({
        type: "Feature",
        id: i,
        properties: { on: r[5] },
        geometry: { type: "Point", coordinates: [r[3], r[4]] },
      })),
    },
    gap: GAPS.find(([re]) => re.test(label.toLowerCase()))?.[1],
  };
}

/** The category a dcwp answer names, from the index's list (its key is the cube's category key). */
export const kindOf = (kinds: readonly KindEntry[] | undefined, cat: string | undefined) =>
  cat ? kinds?.find((k) => k[0] === cat) : undefined;

/**
 * Everyday words for license categories whose names people don't say: nobody asks for "Tobacco
 * Retail Dealer", they ask for smoke shops. Keyed by a pattern on DCWP's label, so a category that
 * isn't published simply never matches.
 */
const KIND_WORDS: [RegExp, string[]][] = [
  [/tobacco/, ["smoke shop", "smokeshop", "smoke store", "tobacco", "cigarette", "cigar"]],
  [/electronic cigarette/, ["vape", "vapes", "vape shop", "e cig", "ecig"]],
  [/laundr/, ["laundromat", "laundry", "laundries", "wash and fold", "dry clean"]],
  [/pawn/, ["pawn shop", "pawnshop", "pawnbroker"]],
  [/sidewalk cafe/, ["sidewalk cafe", "outdoor dining"]],
  [/\btow/, ["tow truck", "towing"]],
  [/garage|parking lot/, ["parking garage", "parking lot"]],
  [/secondhand|second hand/, ["thrift", "secondhand", "second hand", "used goods"]],
  [/locksmith/, ["locksmith"]],
  [/scale|weigh/, ["scale"]],
  [/home improvement/, ["contractor", "home improvement"]],
  [/employment agency/, ["employment agency", "job agency", "staffing"]],
  [/sightseeing|tour/, ["tour bus", "sightseeing"]],
];

/** Label words too generic to name a category on their own. */
const GENERIC = new Set(["dealer", "dealers", "retail", "business", "businesses", "license", "licenses", "service", "services", "general", "vendor", "vendors", "store", "stores", "shop", "shops", "other", "industry", "contractor"]);
const stem = (w: string) => w.replace(/ies$/, "y").replace(/(?<=[a-z]{3})s$/, "");
const plain = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/**
 * The license category a question names, from the businesses index (ADR 0030): by its everyday
 * words, else by a distinctive word of DCWP's own label ("pawnbrokers in Harlem"). The one with
 * most businesses wins a tie. Undefined when the question names none.
 */
export function kindAsked(text: string, kinds: readonly KindEntry[] | undefined): KindEntry | undefined {
  if (!kinds?.length) return undefined;
  const t = plain(text);
  const words = new Set(t.trim().split(" ").map(stem));
  const byWords = kinds.filter(([, label]) => KIND_WORDS.some(([re, ws]) => re.test(label.toLowerCase()) && ws.some((w) => t.includes(` ${w} `) || t.includes(` ${w}s `))));
  const byLabel = kinds.filter(([, label]) => plain(label).trim().split(" ").some((w) => w.length > 4 && !GENERIC.has(w) && words.has(stem(w))));
  const hit = byWords.length ? byWords : byLabel;
  return hit.length ? [...hit].sort((a, b) => b[2] - a[2])[0] : undefined;
}
