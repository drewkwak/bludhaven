// "Show me the noise complaints from 2016 to 2025": one count, year by year over the years named,
// citywide, in a borough, or in neighborhoods. The city and a borough read features/place/YearPeak
// (every full year in the range, the peak named); neighborhoods and tracts read PlaceTrend.
import type { EntityRef, Query } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadManifest, loadPlaces } from "./data";
import { parseQuestion, type Parsed } from "./parse";

/** A year range on one count named with no change or ranking asked; undefined otherwise. */
export function yearRangeQuery(p: Parsed, now = new Date().getFullYear()): Query | undefined {
  const from = p.patch.from;
  if (from == null || p.patch.lens === "change" || p.patch.rank || p.compare) return undefined;
  const layers = (p.patch.layers ?? []).filter((l) => l !== "boro");
  const ds = layers[0];
  if (layers.length !== 1 || !ds || ds === "rent") return undefined;
  const to = Math.min(p.patch.year ?? now, now);
  if (to <= from) return undefined;
  const pl = p.place;
  const measures = [p.patch.cat ? { dataset: ds, cat: p.patch.cat } : { dataset: ds }];
  if (pl && (pl.kind === "nta" || pl.kind === "tract")) {
    const entities: EntityRef[] = pl.id
      .split("+")
      .slice(0, 4)
      .map((id) => ({ kind: pl.kind as "nta" | "tract", id }));
    return { op: "trend", entities, time: { kind: "series" }, norm: { kind: "raw" }, measures };
  }
  if (pl && pl.kind !== "borough") return undefined;
  const entity: EntityRef = pl ? { kind: "borough", id: pl.id } : { kind: "city", id: "nyc" };
  return { op: "trend", entities: [entity], time: { kind: "span", from, to }, norm: { kind: "raw" }, measures };
}

/** The same for a question ("how many noise complaints were there from 2016 to 2025?"), read with the place names. */
export async function yearRangeOf(q: string, boot: Boot): Promise<Query | undefined> {
  if (!/\b(19|20)\d{2}\b/.test(q)) return undefined;
  const geo = await loadManifest(boot.root, boot.datasets, "geo");
  if (!geo?.files?.places) return undefined;
  const yq = yearRangeQuery(parseQuestion(q, await loadPlaces(geo)));
  const m = yq?.measures[0];
  return m && "dataset" in m && boot.root.datasets[m.dataset] ? yq : undefined;
}
