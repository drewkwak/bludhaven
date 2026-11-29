// Lot standouts (ADR 0020): every lot with six homes or more, on every problem lane, against buildings
// like it (same borough, size band and era). The scan is ADR 0018's (scan.ts), run with the peer
// group where a place uses its borough. Every lane counts a problem, so each reads as "worse".
// Pure apart from `lotStandouts`, which reads the warehouse.
import { STANDOUT_MIN_HOMES, type Standout, type StandoutBlock } from "@bludhaven/schema";
import { blockOf } from "@bludhaven/schema/building";
import type { Duck } from "../duck";
import { bandOf, eraOf, loadLots, measureOf, widenGroups, type LotData } from "../lots/peers";
import { scanLevel, type MeasureIn, type Place } from "./scan";

export const BORO_NAME: Record<string, string> = { "1": "Manhattan", "2": "Bronx", "3": "Brooklyn", "4": "Queens", "5": "Staten Island" };

/** Every lot's standouts from loaded lot data, as block files (only blocks with at least one). */
export function scanLots(data: LotData, nowYear: number): StandoutBlock[] {
  const lots = widenGroups(data.lots.filter((l) => l.homes >= STANDOUT_MIN_HOMES));
  const byBbl = new Map(lots.map((l) => [l.bbl, l]));
  // The peer group stands in for the borough: robust z, rank and the pooled rate are all within it.
  const places: Place[] = lots.map((l) => ({ id: l.bbl, borough: l.group, homes: l.homes }));
  const measures: MeasureIn[] = [];
  for (const [key, byYear] of data.counts) {
    const year = data.latest.get(key);
    const cur = year == null ? undefined : byYear.get(year);
    if (year == null || !cur || year < nowYear - 3) continue;
    const me = data.measures.get(key) ?? measureOf(key);
    const prev = byYear.get(year - 1);
    measures.push({ m: key, dataset: me.lane, label: me.label, polarity: "worse", relevance: me.relevance, year, cur, ...(prev ? { prev } : {}) });
  }
  const out = scanLevel(places, measures, STANDOUT_MIN_HOMES);
  const blocks = new Map<string, StandoutBlock>();
  for (const [bbl, items] of out) {
    const l = byBbl.get(bbl)!;
    const homes = bandOf(l.homes)!;
    const fixed: Standout[] = items.map((s) => ({ ...s, borough: BORO_NAME[l.boro] ?? s.borough, peer: { homes, built: l.era ? eraOf(l.built) : [null, null] } }));
    const blk = blockOf(bbl);
    const b = blocks.get(blk) ?? blocks.set(blk, { level: "lot", id: blk, lots: {} }).get(blk)!;
    b.lots[bbl] = fixed;
  }
  return [...blocks.values()];
}

/** Reads the lot warehouse and scans it; null when buildings:build has not written it. */
export async function lotStandouts(d: Duck, nowYear: number): Promise<{ blocks: StandoutBlock[]; lots: number; measures: number } | null> {
  const data = await loadLots(d);
  return { blocks: scanLots(data, nowYear), lots: data.lots.filter((l) => l.homes >= STANDOUT_MIN_HOMES).length, measures: data.counts.size };
}
