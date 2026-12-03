// The Ask catalog: what each mappable dataset counts, its years, levels and categories, measured
// from the published manifests, plus the plain words people use for it. The decision model chooses
// from these lists and the model loop reads them through tools, so nothing it names can be outside
// what the app can draw.
import { decodeDataset, decodeRoot, LAYER_RE, type DatasetManifest, type RootManifest } from "@bludhaven/schema";
import { indexEntry } from "@bludhaven/catalog";
import { DATASET_WORDS } from "../lib/parse";
import { headlineCube, type Places } from "../lib/data";

export interface AskDataset {
  id: string;
  name: string;
  /** What one unit is, plural: "complaints", "violations", "median rent". */
  noun: string;
  kind: "rent" | "count";
  levels: string[];
  years: [number, number];
  categories: { key: string; label: string }[];
  words: string[];
  /** A sentence that tells two similar datasets apart, for the models. */
  note?: string;
}

/** Datasets that read alike. Without these the decision model sent named complaint types to plain 311. */
const NOTES: Record<string, string> = {
  "311": "Only the total of all 311 requests, by ZIP code, with no complaint types. Never use it for a named kind of complaint",
  "311x": "311 complaints by type (noise, heat and hot water, illegal parking, blocked driveway, rats and more). Use it for any named kind of complaint",
  rent: "The rent level or its change over time. Not property sale prices",
  sales: "Property sale prices and counts. Not rent",
  dcwp: "Business licenses by type. Smoke shops, tobacco and vape shops are its Tobacco Retail Dealer and Electronic Cigarette Dealer types",
  cannabis: "Licensed cannabis dispensaries and businesses. Not smoke shops, tobacco or vape shops",
  childcare: "Child care center inspections. Not pre-K or 3-K school programs",
  rodents: "The city's rat and rodent inspections, its record of where rats are. Use it for rats, rat sightings and rodents: 311 complaints have no rat type",
  noise311: "All 311 noise complaints, split into day and night. Leave the category empty unless the question says day or night",
  pluto: "Tax lots and the buildings on them. Not a list of one kind of place, such as plazas, hotels or landmarks",
  nypd: "Crimes reported to the NYPD: felonies, misdemeanors and violations. Use it for crime",
  arrests: "Arrests the NYPD made. Use it only when the question says arrests, not for crime in general",
};

/**
 * Everyday words for narrower (tier 2) record sets whose names people don't say: nobody asks for
 * "FDNY Firehouse Listing", they ask for fire stations. Without these the keyword shortlist never
 * offered the set and the decision model fell back to 311 (Ask eval, narrow group). Each phrase is
 * lowercase with punctuation as spaces, matched at a word start, and lives on one dataset only, so a
 * question never names two sets by accident (two named sets and "where" read as a join).
 */
export const NARROW_WORDS: Record<string, string[]> = {
  "alternative-fuel-stations-in-new": ["charging station", "electric car", "electric vehicle", "ev charg", "charge an electric", "charge my"],
  "nyc-wi-fi-hotspot-locations": ["wifi", "wi fi", "internet", "hotspot"],
  "new-york-city-automated-external": ["defibrillator", "aed"],
  "fdny-firehouse-listing": ["fire station", "firehouse", "fire house", "engine compan", "ladder compan"],
  "greenthumb-garden-info": ["community garden", "vegetable garden", "garden plot"],
  "electronics-drop-off-locations": ["laptop", "e waste", "ewaste", "electronics"],
  "dob-stalled-construction-sites": ["stalled", "stopped halfway", "unfinished building", "abandoned construction"],
  "buildings-selected-for-the-heat": ["heat sensor", "sensors"],
  "privately-owned-public-spaces": ["public plaza", "privately owned public", "office plaza", "atrium"],
  "nyc-cooling-tower-registrations": ["cooling tower", "legionnaire"],
  "voting-poll-sites": ["vote", "voting", "poll site", "polling"],
  "hotels-properties-citywide": ["hotel", "motel"],
  "individual-landmark-sites": ["landmark", "historic building"],
  "nyc-free-tax-prep-sites": ["tax prep", "taxes done", "free tax", "file my taxes", "tax help"],
  "directory-of-snap-centers": ["food stamp", "snap center", "snap office", "snap benefit", "ebt"],
  "universal-pre-k-school-locations": ["pre k", "prek", "3 k", "upk"],
  "department-for-the-aging-senior": ["senior center", "older adult center"],
  "asbestos-control-program": ["asbestos"],
  "construction-related-incidents": ["construction accident", "accidents at", "site accident"],
  "queens-library-branches": ["library branch"],
  "oer-cleanup-sites": ["toxic", "contaminated", "brownfield", "cleanup site"],
  "dob-cellular-antenna-filings": ["antenna", "cell tower", "cell phone tower"],
};

/**
 * Words for a dataset that the bar's parser no longer claims, because the bar sends them to Ask (a
 * kind of business, QA-166). Without them the shortlist lost dcwp and the model took "smoke" to cannabis.
 */
const ASK_WORDS: Record<string, string[]> = {
  dcwp: ["smoke shop", "smoke store", "smokeshop", "vape", "tobacco"],
};

export interface AskCatalog {
  version: string;
  datasets: AskDataset[];
  byId: Map<string, AskDataset>;
  places: Places;
}


/** The parser's regex alternatives as plain words: "smoke shops?" → "smoke shop", "dispensar(y|ies)" → "dispensary". */
const wordsFor = (id: string) =>
  DATASET_WORDS.filter(([, d]) => d === id).flatMap(([re]) =>
    re.source.replace(/^ \(|\) $/g, "").replace(/\(([^|)]*)\|[^)]*\)/g, "$1").replace(/\[(.)[^\]]*\]/g, "$1").split("|")
      .map((w) => w.replace(/.\?/g, (m) => m[0]!).replace(/[\\?()]/g, "").trim()).filter(Boolean));

/** The plain words for a dataset: the parser's, then its everyday words if it is a narrower set. */
export const wordsOf = (id: string, narrow = true) => [...wordsFor(id), ...(ASK_WORDS[id] ?? []), ...(narrow ? NARROW_WORDS[id] ?? [] : [])];

/** Rent's plain words. "How much" alone is any amount ("how much sun does it get"), never rent by itself. */
export const RENT_WORDS = ["rent", "rents", "rental", "how much is", "how much are", "how much would", "how much for", "cost", "expensive", "cheap", "afford"];

function fromManifest(m: DatasetManifest): AskDataset | undefined {
  if (m.dataset === "rent") {
    return { id: "rent", name: "Median gross rent (ACS)", noun: "median rent", kind: "rent", levels: ["tract", "nta", "zip"], years: [2000, 2024], categories: [],
      words: RENT_WORDS, note: NOTES.rent };
  }
  const c = headlineCube(m);
  if (!c || !LAYER_RE.test(m.dataset)) return undefined;
  const h = (m.headline ?? {}) as { city?: unknown; snapshot?: boolean; categories?: { key: string; label: string }[] };
  if (!h.city && !h.snapshot) return undefined;
  const ys = Object.keys(c.periods).map(Number).sort((a, b) => a - b);
  if (!ys.length) return undefined;
  const levels = [...new Set(Object.values(m.cubes).map((x) => x.level))];
  return {
    id: m.dataset, name: indexEntry(m.dataset)?.name ?? m.dataset, noun: c.measure.split(".")[0]!.replace(/_/g, " "), kind: "count",
    levels, years: [ys[0]!, ys[ys.length - 1]!], categories: (h.categories ?? []).map(({ key, label }) => ({ key, label })), words: wordsOf(m.dataset),
    note: NOTES[m.dataset],
  };
}

/** A dataset's categories with the license categories the cube doesn't keep, drawn as dots. */
export function withKinds(cats: AskDataset["categories"], kinds: readonly [string, string, number, number][]) {
  const have = new Set(cats.map((c) => c.key));
  return [...cats, ...kinds.filter(([k]) => !have.has(k)).map(([key, label]) => ({ key, label }))];
}

let cached: { at: string; p: Promise<AskCatalog> } | undefined;

/** Built once per root manifest version. `get` reads a published path ("manifest.json"). */
export function askCatalog(get: (path: string) => Promise<unknown>): Promise<AskCatalog> {
  const p = (async () => {
    const root = decodeRoot(await get("manifest.json")) as RootManifest;
    if (cached?.at === root.generated_at) return cached.p;
    const build = (async () => {
      const ms = await Promise.all(
        Object.entries(root.datasets).map(async ([, e]) => {
          try { return decodeDataset(await get(e.manifest)) as DatasetManifest; } catch { return undefined; }
        }),
      );
      const geo = ms.find((m) => m?.dataset === "geo");
      const places = (await get(geo!.files!.places!)) as Places;
      const datasets = ms.map((m) => (m ? fromManifest(m) : undefined)).filter((d): d is AskDataset => !!d)
        .sort((a, b) => (a.id === "rent" ? -1 : b.id === "rent" ? 1 : a.name.localeCompare(b.name)));
      // Every DCWP license category, not only the dozen the dcwp cube keeps (ADR 0030): the
      // businesses set's kinds, which an answer draws as dots.
      const biz = ms.find((m) => m?.dataset === "businesses")?.files?.index;
      const dcwp = datasets.find((d) => d.id === "dcwp");
      if (biz && dcwp) {
        const index = (await get(biz).catch(() => undefined)) as { kinds?: [string, string, number, number][] } | undefined;
        dcwp.categories = withKinds(dcwp.categories, index?.kinds ?? []);
      }
      return { version: root.generated_at, datasets, byId: new Map(datasets.map((d) => [d.id, d])), places };
    })();
    cached = { at: root.generated_at, p: build };
    return build;
  })();
  return p;
}

/** Words overlap between a question and a dataset: 3 for each of its plain words, 1 for each question word in its name. */
export function datasetScore(d: AskDataset, words: string): number {
  const q = ` ${words.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  const toks = q.split(" ").filter((t) => t.length > 2);
  let s = 0;
  for (const w of d.words) if (q.includes(` ${w}`)) s += 3;
  const hay = `${d.name} ${d.noun} ${d.categories.map((c) => c.label).join(" ")}`.toLowerCase();
  for (const t of toks) if (hay.includes(t)) s += 1;
  return s;
}

/**
 * Only the datasets a question names by one of their own plain words: a word that merely appears in
 * a name ("new york" in Green New York's loan portfolio, for "who is the mayor of new york") is not a match.
 */
export const namedDatasets = (cat: AskCatalog, words: string, n = 5) => findDatasets(cat, words, n).filter((d) => namesOwnWord(d, words));

/**
 * Whether the question holds one of the dataset's own plain words. A pile of bare name or category
 * hits ("who", "new", "york" among the license categories) adds up in the score but names nothing (QA-188).
 */
export function namesOwnWord(d: AskDataset, words: string): boolean {
  const q = ` ${words.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  return d.words.some((w) => q.includes(` ${w}`));
}

/** Words-overlap search over the catalog, for the model's find_datasets tool. */
export function findDatasets(cat: AskCatalog, words: string, n = 5): AskDataset[] {
  const scored = cat.datasets.map((d) => [d, datasetScore(d, words)] as const).filter(([, s]) => s > 0);
  // Once a dataset matches one of its own plain words ("pizza" for restaurant inspections), a bare
  // word in another's name ("clean" in Clean Trucks) is noise, not a second-best match.
  const floor = Math.min(3, Math.max(0, ...scored.map(([, s]) => s)));
  return scored.filter(([, s]) => s >= floor).sort((a, b) => b[1] - a[1]).slice(0, n).map(([d]) => d);
}
