// "Is that a lot?" under a count for a neighborhood (QA-232: "241 heat/hot water in 2025" for Stuy
// Town, with nothing to say whether that is common). The count becomes a rate per 1,000 homes for
// housing records or per 1,000 residents otherwise, against the typical neighborhood's, with where it
// stands among the others. Where a rate per resident would mislead (a business district, too few
// residents), the count is set against the typical neighborhood's count instead. Loaded on its own so
// the answer panel doesn't carry the ACS reader.
import { acsValue, count, type AcsSet } from "@bludhaven/schema";
import { DATASET_INDEX } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import type { EventFrame } from "../../lib/eventFrame";
import { useAsync, type Places } from "../../lib/data";
import { loadAcs } from "../../lib/rates";
import { isBusy, MIN_DENOMINATOR, perFor, rateText, type Per } from "../../lib/per";
import { countStanding, readCount, readMeasure, standing, versusCity, type RateIn } from "../../lib/placeVerdict";
import { isResidentialNta } from "../../lib/view";
import { lowerName } from "../../lib/lowerName";
import { loadManifest } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { DETOUR } from "../../lib/transit";
import type { SubwayMapFile } from "../../lib/subwayMap";

/** Counted at stations, not where people live: a rate per resident means nothing (QA-263). */
const AT_STATIONS = new Set(["subway", "citibike"]);
const WALK_M_PER_MIN = 80;

/**
 * Ridership is summed over the stations inside an area, so an area with none inside reads "0", which
 * says "no subway here" to anyone (QA-263: Stuy Town, with the L at its edge). Say why, and name the
 * nearest station to the area's middle with the walk.
 */
export function noStationLine(name: string, at: [number, number], stations: SubwayMapFile["stations"]): string | null {
  let best: { n: string; r: string; m: number } | null = null;
  const k = Math.cos((at[1] * Math.PI) / 180);
  for (const s of stations) {
    const dx = (s[3] - at[0]) * 111_320 * k;
    const dy = (s[4] - at[1]) * 110_540;
    const m = Math.hypot(dx, dy);
    if (!best || m < best.m) best = { n: s[1], r: s[2], m };
  }
  if (!best) return null;
  const walk = Math.max(1, Math.round((best.m * DETOUR) / WALK_M_PER_MIN));
  return `No station sits inside ${name}'s boundary, so its ridership counts none. That doesn't mean no train: the nearest station to its middle is ${best.n} (${best.r}), about a ${walk}-minute walk.`;
}

/** Each neighborhood's count in the frame: the frame's own when it is by neighborhood, else its tracts summed. */
export function ntaCounts(ev: Pick<EventFrame, "level" | "frame">, places: Pick<Places, "tract">): Map<string, number> {
  const by = new Map<string, number>();
  ev.frame.ids.forEach((id, i) => {
    const v = ev.frame.areas[i]!.value;
    if (v == null) return;
    const nta = ev.level === "nta" ? id : ev.level === "tract" ? places.tract[id]?.[1] : undefined;
    if (nta) by.set(nta, (by.get(nta) ?? 0) + v);
  });
  return by;
}

/** Neighborhoods that can carry a rate per 1,000: lived in, big enough, not a business district. */
export function rateRows(acs: AcsSet, by: ReadonlyMap<string, number>, per: Per): RateIn[] {
  const field = per === "homes" ? "housing_units" : "population";
  const out: RateIn[] = [];
  for (const [id, n] of by) {
    if (!isResidentialNta(id) || (per === "residents" && isBusy(acs, "nta", id))) continue;
    const den = acsValue(acs, acs.nta[id], field).e;
    if (den != null && den >= MIN_DENOMINATOR[per]) out.push({ id, n, den });
  }
  return out;
}

/** The sentence, or null when there's nothing fair to compare with. */
export function typicalLine(
  acs: AcsSet,
  by: ReadonlyMap<string, number>,
  ids: readonly string[],
  per: Per,
  words: string,
): string | null {
  const m = readMeasure("q", words, rateRows(acs, by, per), ids);
  if (m) {
    const v = versusCity(m);
    return `Is that a lot? ${v[0]!.toUpperCase()}${v.slice(1)}: ${rateText(m.rate)} per 1,000 ${per} here against ${rateText(m.city)} for the typical neighborhood, ${standing(m)}.`;
  }
  const c = readCount("q", words, by, ids);
  if (!c) return null;
  return `Is that a lot? The typical neighborhood had ${count(c.typical)}, so this is ${countStanding(c)} (compared by count, since a rate per resident would mislead here).`;
}

export function EventTypical({
  ev,
  ids,
  boot,
  places,
}: {
  ev: EventFrame;
  ids: readonly string[];
  boot: Boot;
  places: Places;
}) {
  const line = useAsync(async () => {
    if (ev.change || (ev.level !== "tract" && ev.level !== "nta")) return null;
    if (AT_STATIONS.has(ev.dataset)) {
      const by = ntaCounts(ev, places);
      const nta = ids.length === 1 ? places.nta[ids[0]!] : undefined;
      if (ev.dataset !== "subway" || !nta || (by.get(ids[0]!) ?? 0) > 0) return null;
      const m = await loadManifest(boot.root, boot.datasets, "subwayfacts").catch(() => null);
      const f = m?.files?.map ? await pubJson<SubwayMapFile>(m.files.map).catch(() => null) : null;
      return f ? noStationLine(nta[0], [nta[2], nta[3]], f.stations) : null;
    }
    const acs = await loadAcs(boot).catch(() => null);
    if (!acs) return null;
    const per = perFor(DATASET_INDEX.find((d) => d.id === ev.dataset)?.domain ?? "");
    const words = lowerName(ev.catLabel ?? DATASET_INDEX.find((d) => d.id === ev.dataset)?.name ?? ev.dataset);
    return typicalLine(acs, ntaCounts(ev, places), ids, per, words);
  }, [ev, ids.join("+")]).data;
  return line ? <> {line}</> : null;
}
