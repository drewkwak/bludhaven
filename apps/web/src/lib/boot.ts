// Everything the first view needs, decoded once: the root manifest and the rent and geo dataset
// manifests. Server-rendered into the page, so the first view needs no manifest fetch (C4).
import { createServerFn } from "@tanstack/react-start";
import { indexEntry, loadDatasetDetails } from "@bludhaven/catalog";
import { decodeDataset, decodeRoot, type DatasetManifest, type FindingCard, type RootManifest } from "@bludhaven/schema";
import { NotPublished, serverPubJson } from "./pub.server";
import { plainFinding } from "../features/findings/words";
import { sourceAt } from "./freshness";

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
  /** The Brief's top published findings, from the findings manifest's headline (about 1 KB). */
  found: FindingCard[];
  /** Borough names and where they sit, so the map picture the first view shows carries them. */
  boroughLabels: [string, number, number][];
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
  const root = decodeRoot(await serverPubJson("manifest.json"));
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
  const found = root.datasets.findings
    ? await serverPubJson(root.datasets.findings.manifest).then((m) => ((decodeDataset(m).headline?.top ?? []) as FindingCard[]).slice(0, 3).map(plainFinding)).catch(() => [])
    : [];
  const sources = Object.fromEntries(
    entries.flatMap(([k]) => (details[k] ? [[k, { source: details[k].source, sourceUrl: details[k].sourceUrl }]] : [])),
  );
  const boot: Boot = {
    root,
    datasets: Object.fromEntries(entries),
    lanes: Object.fromEntries(lanes),
    sources,
    found,
    boroughLabels,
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

/** Every live dataset in the root manifest (not only the inlined core), read once per root version. */
async function catalogRows(): Promise<CatalogRow[]> {
  const root = decodeRoot(await serverPubJson("manifest.json"));
  if (catalogCache?.at === root.generated_at) return catalogCache.rows;
  const details = await loadDatasetDetails();
  const rows = Promise.all(
    Object.entries(root.datasets)
      // Only datasets the catalog describes: derived files (lookups, map tiles, a dropped duplicate)
      // would otherwise show as bare ids with no source.
      .filter(([k, e]) => k !== "geo" && k !== "around" && !e.paused && (!!indexEntry(k) || !!details[k]))
      .map(async ([k, e]): Promise<CatalogRow | undefined> => {
        try {
          const m = decodeDataset(await serverPubJson(e.manifest));
          const d = details[k];
          return {
            dataset: k, name: d?.name ?? indexEntry(k)?.name ?? k, years: [...new Set(Object.values(m.years).flat())].sort((a, b) => a - b), refreshed_at: m.refreshed_at,
            ...sourceAt(m.source_updated_at),
            geography: d?.geography, cadence: d?.cadence, source: d?.source, sourceUrl: d?.sourceUrl, licence: d?.licence,
          };
        } catch {
          return undefined;
        }
      }),
  ).then((rs) => rs.filter((r): r is CatalogRow => !!r));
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
