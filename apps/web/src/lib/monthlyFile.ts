// A dataset's file in the monthly set, read only when the set's index lists it: a dataset published by
// year alone (311 requests by type) has no file there, and asking for it anyway is a 404 in the console.
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { pubJson } from "./pub";
import type { MonthlyFile, MonthlyIndex } from "./monthly";

export async function monthlyFile(boot: Boot, dataset: string): Promise<MonthlyFile | null> {
  const m = await loadManifest(boot.root, boot.datasets, "monthly");
  if (!m?.files?.ds) return null;
  // An index that can't be read leaves the file to answer for itself, as before the index was read.
  const idx = m.files.index ? await pubJson<MonthlyIndex>(m.files.index).catch(() => null) : null;
  if (idx && !idx.datasets.some((d) => d.dataset === dataset)) return null;
  return pubJson<MonthlyFile>(`${m.files.ds}${dataset}.json`).catch(() => null);
}
