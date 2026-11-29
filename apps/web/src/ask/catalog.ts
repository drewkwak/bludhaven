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

function fromManifest(m: DatasetManifest): AskDataset | undefined {
  if (m.dataset === "rent") {
    return { id: "rent", name: "Median gross rent (ACS)", noun: "median rent", kind: "rent", levels: ["tract", "nta", "zip"], years: [2000, 2024], categories: [],
      words: ["rent", "rents", "rental", "how much", "expensive", "cheap", "afford"], note: NOTES.rent };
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
    levels, years: [ys[0]!, ys[ys.length - 1]!], categories: (h.categories ?? []).map(({ key, label }) => ({ key, label })), words: wordsFor(m.dataset),
    note: NOTES[m.dataset],
  };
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
      return { version: root.generated_at, datasets, byId: new Map(datasets.map((d) => [d.id, d])), places };
    })();
    cached = { at: root.generated_at, p: build };
    return build;
  })();
  return p;
}

/**
 * Words that say nothing about which dataset answers: question words, borough and city names, and
 * words nearly every dataset name carries. "Fire stations in the Bronx" matched every Bronx dataset
 * on "bronx" and missed the firehouses.
 */
const NOT_A_TOPIC = new Set(("where what which show find list map are the and for with from near any all how many much " +
  "bronx brooklyn queens manhattan staten island nyc new york city borough neighborhood neighbourhood area " +
  "data records directory list listing locations location free public").split(" "));
/** A crude stem, enough for "defibrillators" to meet "Defibrillator" and "programs" to meet "program". */
const stem = (w: string) => (w.length > 4 ? w.replace(/(ies)$/, "y").replace(/(sses)$/, "ss").replace(/([^s])(es|s)$/, "$1") : w);

/**
 * Words overlap between a question and a dataset: 3 for each of its plain words, 1 for each topic
 * word of the question (stemmed) found in its name, noun or kinds. "Pre-k" reads as one word.
 */
const plain = (s: string) => ` ${s.toLowerCase().replace(/\bpre[- ]k\b/g, "prek").replace(/[^a-z0-9 ]+/g, " ")} `;
/** The question's topic words, stemmed: what a dataset's name has to carry to answer it. */
export const topicWords = (words: string) => [...new Set(plain(words).split(" ").filter((t) => t.length > 2 && !NOT_A_TOPIC.has(t) && !/^\d+$/.test(t)).map(stem))];

export function datasetScore(d: AskDataset, words: string): number {
  const q = plain(words);
  const toks = topicWords(words);
  let s = 0;
  for (const w of d.words) if (q.includes(` ${w}`)) s += 3;
  const hay = plain(`${d.name} ${d.noun} ${d.categories.map((c) => c.label).join(" ")}`);
  for (const t of toks) if (t.length >= 4 ? hay.includes(` ${t}`) : hay.includes(` ${t} `)) s += 1;
  return s;
}

/** Words-overlap search over the catalog, for the model's find_datasets tool. */
export function findDatasets(cat: AskCatalog, words: string, n = 5): AskDataset[] {
  return cat.datasets.map((d) => [d, datasetScore(d, words)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([d]) => d);
}
