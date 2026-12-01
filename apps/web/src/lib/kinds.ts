// Businesses of one DCWP license category as dots (ADR 0030: a list of places draws as dots, not as
// shading): the kinds file the businesses set publishes, as pins for the map, and what the list
// can't show. Pure, and loaded only with an answer about a category.
import type { KindEntry, KindRow } from "@bludhaven/schema/businesses";

/** What a clicked dot's card says. */
export interface PinCard {
  title: string;
  lines: string[];
  /** A dot and its words, in the key's colors. */
  dot?: { on: boolean; label: string };
  link?: { href: string; label: string };
}

/** Places an answer is about, as dots: their points, the key's lines, and each dot's card. */
export interface PinView {
  label: string;
  /** The map's caption for the dots; businesses' when left out (QA-246: a murder map said "license"). */
  caption?: string;
  /** Where the dots are, as the key says beside the count ("citywide", "in Bedford-Stuyvesant"). */
  where: string;
  /** How many dots there are. */
  n: number;
  /** The key: one line per dot color, bright first. */
  legend: { label: string; n: number; on: boolean }[];
  /** What the dots are, under the key. */
  note: string;
  points: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      id: number;
      properties: { on: 0 | 1 };
      geometry: { type: "Point"; coordinates: [number, number] };
    }[];
  };
  card: (i: number) => PinCard | undefined;
  /** What the list misses, when it is known to miss a lot. */
  gap?: string;
}

/** Points as the map's pins, each with its index as its id. */
export const pinPoints = (rows: readonly { lon: number; lat: number; on: boolean }[]): PinView["points"] => ({
  type: "FeatureCollection",
  features: rows.map((r, i) => ({ type: "Feature", id: i, properties: { on: r.on ? 1 : 0 }, geometry: { type: "Point", coordinates: [r.lon, r.lat] } })),
});

/**
 * Categories whose license list undercounts the shops people mean. Most smoke and vape shops in
 * the city sell without a license (the Sheriff's and OCM's enforcement sweeps since 2023), so the
 * dots are the licensed ones only.
 */
const GAPS: [RegExp, string][] = [
  [
    /tobacco|cigarette/,
    "Licensed dealers only. Most smoke shops sell without a license and aren't shown.",
  ],
];

export function pinView(label: string, rows: KindRow[]): PinView {
  const active = rows.filter((r) => r[5]).length;
  return {
    label,
    where: "citywide",
    n: rows.length,
    legend: [{ label: "License active", n: active, on: true }, { label: "License lapsed", n: rows.length - active, on: false }],
    note: "Every DCWP-licensed business in this category.",
    points: pinPoints(rows.map((r) => ({ lon: r[3], lat: r[4], on: !!r[5] }))),
    card: (i) => {
      const r = rows[i];
      return r ? { title: r[1], lines: r[2] ? [r[2]] : [], dot: { on: !!r[5], label: `${label} license ${r[5] ? "active" : "lapsed"}` }, link: { href: `/biz/${encodeURIComponent(r[0])}`, label: "Licenses, inspections and complaints" } } : undefined;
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
export const KIND_WORDS: [RegExp, string[]][] = [
  [/tobacco/, ["smoke shop", "smokeshop", "smoke store", "tobacco", "cigarette", "cigar"]],
  [/electronic cigarette/, ["vape", "vapes", "vape shop", "e cig", "ecig"]],
  [/laundr/, ["laundromat", "laundry", "laundries", "wash and fold", "dry clean"]],
  [/pawn/, ["pawn shop", "pawnshop", "pawnbroker"]],
  [/sidewalk cafe/, ["sidewalk cafe", "outdoor dining"]],
  [/\btow/, ["tow truck", "towing"]],
  [/garage|parking lot/, ["parking garage", "parking lot"]],
  [/secondhand|second hand/, ["thrift", "secondhand", "second hand", "used goods"]],
  [/locksmith/, ["locksmith"]],
  [/liquor license: (on premises|tavern|club)/, ["bar", "pub", "tavern", "nightlife"]],
  [/liquor license: (liquor store|wine store|package)/, ["liquor store", "wine store", "wine shop"]],
  [/day ?care|child ?care/, ["daycare", "day care", "childcare", "child care", "preschool"]],
  [/senior|older adult/, ["senior center", "seniors center", "older adult center"]],
  [/police/, ["police precinct", "precinct", "police station", "station house"]],
  [/salon|barber/, ["nail salon", "hair salon", "beauty salon", "barber", "barbershop", "barber shop", "nails", "haircut"]],
  [/scale|weigh/, ["scale"]],
  [/home improvement/, ["contractor", "home improvement"]],
  [/employment agency/, ["employment agency", "job agency", "staffing"]],
  [/sightseeing|tour/, ["tour bus", "sightseeing"]],
  [/street fair/, ["street fair"]],
];

/**
 * Label words too generic to name a category on their own. Street and place words are in every
 * address and street name ("Flushing Main Street" is not a "Temporary Street Fair Vendor Permit").
 */
const GENERIC = new Set(["street", "avenue", "boulevard", "place", "square", "plaza", "parkway", "terrace", "dealer", "dealers", "retail", "business", "businesses", "license", "licenses", "service", "services", "general", "vendor", "vendors", "store", "stores", "shop", "shops", "other", "industry", "contractor", "station", "stations", "center", "centers", "centre", "centres"]);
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
  // The label's own words in a row ("car washes", "gas stations"), the plainest naming of all.
  const byPhrase = kinds.filter(([, label]) => {
    const own = plain(label).trim().split(" ").filter((w) => w !== "retail");
    return own.length > 1 && new RegExp(` ${own.map((w) => `${stem(w)}(?:e?s)?`).join(" ")} `).test(t);
  });
  const hit = byPhrase.length ? byPhrase : byWords.length ? byWords : byLabel;
  return hit.length ? [...hit].sort((a, b) => b[2] - a[2])[0] : undefined;
}
