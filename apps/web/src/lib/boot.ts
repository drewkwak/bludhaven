// Everything the first view needs, decoded once: the root manifest and the rent and geo dataset
// manifests. Server-rendered into the page, so the first view needs no manifest fetch (C4).
import { createServerFn } from "@tanstack/react-start";
import { indexEntry, loadDatasetDetails } from "@bludhaven/catalog";
import { decodeDataset, type DatasetManifest, type RootManifest } from "@bludhaven/schema";
import { edgeDerived, NotPublished, rootManifest, serverPubJson } from "./pub.server";
import { sourceAt } from "./freshness";
import { listedDatasets } from "./listed";

/** An event dataset's citywide yearly counts, as its manifest's headline has them. */
export interface CityLane {
  years: number[];
  values: number[];
  partialYear?: number;
}

export interface Boot {
  root: RootManifest;
  datasets: Record<string, DatasetManifest>;
  /**
   * Citywide lanes of the pinned event datasets, so the Brief and the timeline render complete on
   * the server and nothing moves when the page hydrates (CLS). A few hundred bytes. null: the
   * server looked and the dataset has no citywide lane (a snapshot), so the client need not look.
   */
  lanes: Record<string, CityLane | null>;
  /** Source name and link of each inlined dataset, so the Sources list needs no catalog chunk. */
  sources: Record<string, { source: string; sourceUrl: string }>;
  /** Borough names and where they sit, so the map picture the first view shows carries them. */
  boroughLabels: [string, number, number][];
  /** How many datasets /catalog lists (lib/listed). Every page that states a dataset count uses this. */
  listed: number;
}

export const CORE = ["rent", "geo", "nycha"];

/** Shown when no overlay is on: the datasets people ask about most, in this order. */
export const PINNED = ["hpd", "nypd", "collisions", "evictions", "sales", "311x", "restaurants", "dobviol", "affordable", "dob"];

async function cityLane(path: string): Promise<CityLane | undefined> {
  const h = (decodeDataset(await serverPubJson(path)).headline ?? {}) as { city?: { years: number[]; values: number[] }; partialYear?: number | null; snapshot?: boolean };
  if (!h.city || h.snapshot) return undefined;
  return { years: h.city.years, values: h.city.values, ...(h.partialYear != null ? { partialYear: h.partialYear } : {}) };
}

let cached: { at: number; boot: Boot } | undefined;

async function load(): Promise<Boot> {
  if (cached && Date.now() - cached.at < 60_000) return cached.boot;
  const root = await rootManifest();
  const [[entries, boroughLabels], lanes, details] = await Promise.all([
    // Only what the first view needs is inlined; every other dataset's manifest loads on demand.
    Promise.all(
      Object.entries(root.datasets)
        .filter(([k]) => CORE.includes(k))
        .map(async ([k, d]) => [k, decodeDataset(await serverPubJson(d.manifest))] as const),
    ).then(async (es) => {
      const labels = es.find(([k]) => k === "geo")?.[1].files?.labels;
      const all = labels ? ((await serverPubJson(labels).catch(() => [])) as [number, string, number, number][]) : [];
      return [es, all.filter((l) => l[0] === 1).map(([, n, x, y]) => [n, x, y] as [string, number, number])] as const;
    }),
    Promise.all(
      PINNED.filter((k) => root.datasets[k]).map(async (k) => [k, (await cityLane(root.datasets[k]!.manifest).catch(() => undefined)) ?? null] as const),
    ),
    loadDatasetDetails(),
  ]);
  const sources = Object.fromEntries(
    entries.flatMap(([k]) => (details[k] ? [[k, { source: details[k].source, sourceUrl: details[k].sourceUrl }]] : [])),
  );
  const boot: Boot = {
    root,
    datasets: Object.fromEntries(entries),
    lanes: Object.fromEntries(lanes),
    sources,
    boroughLabels,
    listed: listedDatasets(root.datasets, (k) => !!indexEntry(k) || !!details[k]).length,
  };
  cached = { at: Date.now(), boot };
  return boot;
}

export const getBoot = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return { ok: true as const, boot: await load() };
  } catch (e) {
    return { ok: false as const, error: String(e), missing: e instanceof NotPublished };
  }
});

/** One row of /catalog: the years a dataset covers and when it was last refreshed. */
export interface CatalogRow {
  dataset: string;
  name: string;
  years: number[];
  refreshed_at: string;
  /** The newest date the city's portal gives for this dataset's sources, when the manifest has one. */
  source_at?: string;
  geography?: string;
  cadence?: string;
  source?: string;
  sourceUrl?: string;
  licence?: string;
}

let catalogCache: { at: string; rows: Promise<CatalogRow[]> } | undefined;

/** What /catalog reads from one dataset's own manifest. */
type ManifestFacts = Pick<CatalogRow, "years" | "refreshed_at" | "source_at">;
/** Bump when ManifestFacts or how it is read changes: kept copies are found by this and the root's version. */
const FACTS_V = 1;

/**
 * Every dataset's ManifestFacts for one root version. Made from all of the dataset manifests (about
 * 450 files, 8 MB), so a fresh isolate reads it from the data center cache instead (lib/pub.server).
 */
const manifestFacts = (root: RootManifest) =>
  edgeDerived(`catalog-facts/v${FACTS_V}/${root.generated_at}`, async () =>
    Object.fromEntries(
      (
        await Promise.all(
          Object.entries(root.datasets).map(async ([k, e]) => {
            try {
              const m = decodeDataset(await serverPubJson(e.manifest));
              const years = [...new Set(Object.values(m.years).flat())].sort((a, b) => a - b);
              return [k, { years, refreshed_at: m.refreshed_at, ...sourceAt(m.source_updated_at) }] as const;
            } catch {
              return undefined;
            }
          }),
        )
      ).filter((x) => x !== undefined),
    ),
  ) as Promise<Record<string, ManifestFacts>>;

/** Every live dataset in the root manifest (not only the inlined core), read once per root version. */
async function catalogRows(): Promise<CatalogRow[]> {
  const root = await rootManifest();
  if (catalogCache?.at === root.generated_at) return catalogCache.rows;
  const rows = Promise.all([loadDatasetDetails(), manifestFacts(root)]).then(([details, facts]) =>
    // Only datasets the catalog describes (lib/listed): derived files (lookups, map tiles, a dropped
    // duplicate) would otherwise show as bare ids with no source.
    listedDatasets(root.datasets, (k) => !!indexEntry(k) || !!details[k]).flatMap(([k]): CatalogRow[] => {
      const f = facts[k];
      if (!f) return [];
      const d = details[k];
      return [{
        dataset: k, name: d?.name ?? indexEntry(k)?.name ?? k, ...f,
        geography: d?.geography, cadence: d?.cadence, source: d?.source, sourceUrl: d?.sourceUrl, licence: d?.licence,
      }];
    }),
  );
  catalogCache = { at: root.generated_at, rows };
  rows.catch(() => (catalogCache = undefined));
  return rows;
}

export const getCatalog = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return { ok: true as const, rows: await catalogRows() };
  } catch (e) {
    return { ok: false as const, error: String(e), missing: e instanceof NotPublished };
  }
});
