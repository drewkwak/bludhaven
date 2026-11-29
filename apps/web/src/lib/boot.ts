// Everything the first view needs, decoded once: the root manifest and the rent and geo dataset
// manifests. Server-rendered into the page, so the first view needs no manifest fetch (C4).
import { createServerFn } from "@tanstack/react-start";
import { loadDatasetDetails } from "@bludhaven/catalog";
import {
  decodeDataset,
  decodeRoot,
  type DatasetManifest,
  type FindingCard,
  type RootManifest,
} from "@bludhaven/schema";
import { NotPublished, serverPubJson } from "./pub.server";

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
   * the server and nothing moves when the page hydrates (CLS). A few hundred bytes.
   */
  lanes: Record<string, CityLane>;
  /** Source name and link of each inlined dataset, so the Sources list needs no catalog chunk. */
  sources: Record<string, { source: string; sourceUrl: string }>;
  /** The Brief's top published findings, from the findings manifest's headline (about 1 KB). */
  found: FindingCard[];
  /** Borough names and where they sit, so the map picture the first view shows carries them. */
  boroughLabels: [string, number, number][];
}

export const CORE = ["rent", "geo", "nycha"];

/** Shown when no overlay is on: the datasets people ask about most, in this order. */
export const PINNED = [
  "hpd",
  "nypd",
  "collisions",
  "evictions",
  "sales",
  "311x",
  "restaurants",
  "dobviol",
  "affordable",
  "dob",
];

async function cityLane(path: string): Promise<CityLane | undefined> {
  const h = (decodeDataset(await serverPubJson(path)).headline ?? {}) as {
    city?: { years: number[]; values: number[] };
    partialYear?: number | null;
    snapshot?: boolean;
  };
  if (!h.city || h.snapshot) return undefined;
  return {
    years: h.city.years,
    values: h.city.values,
    ...(h.partialYear != null ? { partialYear: h.partialYear } : {}),
  };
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
        .map(
          async ([k, d]) =>
            [k, decodeDataset(await serverPubJson(d.manifest))] as const,
        ),
    ).then(async (es) => {
      const labels = es.find(([k]) => k === "geo")?.[1].files?.labels;
      const all = labels
        ? ((await serverPubJson(labels).catch(() => [])) as [
            number,
            string,
            number,
            number,
          ][])
        : [];
      return [
        es,
        all
          .filter((l) => l[0] === 1)
          .map(([, n, x, y]) => [n, x, y] as [string, number, number]),
      ] as const;
    }),
    Promise.all(
      PINNED.filter((k) => root.datasets[k]).map(
        async (k) =>
          [
            k,
            await cityLane(root.datasets[k]!.manifest).catch(() => undefined),
          ] as const,
      ),
    ),
    loadDatasetDetails(),
  ]);
  const found = root.datasets.findings
    ? await serverPubJson(root.datasets.findings.manifest)
        .then((m) =>
          ((decodeDataset(m).headline?.top ?? []) as FindingCard[]).slice(0, 3),
        )
        .catch(() => [])
    : [];
  const sources = Object.fromEntries(
    entries.flatMap(([k]) =>
      details[k]
        ? [[k, { source: details[k].source, sourceUrl: details[k].sourceUrl }]]
        : [],
    ),
  );
  const boot: Boot = {
    root,
    datasets: Object.fromEntries(entries),
    lanes: Object.fromEntries(
      lanes.filter((l): l is readonly [string, CityLane] => !!l[1]),
    ),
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
    return {
      ok: false as const,
      error: String(e),
      missing: e instanceof NotPublished,
    };
  }
});
