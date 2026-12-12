// "Is that a lot?" under a count for a neighborhood (QA-232 / QA-263). Lazy-loaded so the main dossier skips ACS.
import { acsValue, count, type AcsSet } from "@bludhaven/schema";
import { DATASET_INDEX, LAYER_INFO } from "@bludhaven/catalog";
import { getLocale } from "../../lib/i18n";
import type { Boot } from "../../lib/boot";
import type { EventFrame } from "../../lib/eventFrame";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { loadAcs } from "../../lib/rates";
import { isBusy, MIN_DENOMINATOR, perFor, rateText, type Per } from "../../lib/per";
import { countStanding, readCount, readMeasure, standing, versusCity, type RateIn } from "../../lib/placeVerdict";
import { isResidentialNta } from "../../lib/view";
import { lowerName } from "../../lib/lowerName";
import { pubJson } from "../../lib/pub";
import { nearestStation, type SubwayMapFile } from "../../lib/subwayMap";
import { m as msg } from "../../paraglide/messages.js";

const AT_STATIONS = new Set(["subway", "citibike"]);

export function noStationLine(name: string, at: [number, number], stations: SubwayMapFile["stations"]): string | null {
  const best = nearestStation(at, stations);
  return best ? msg.pl_typical_no_station({ name, station: best.name, lines: best.lines, walk: String(best.walk) }) : null;
}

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

export function rateRows(acs: AcsSet, by: ReadonlyMap<string, number>, per: Per): RateIn[] {
  const field = per === "homes" ? "housing_units" : "population", out: RateIn[] = [];
  for (const [id, n] of by) {
    if (!isResidentialNta(id) || (per === "residents" && isBusy(acs, "nta", id))) continue;
    const den = acsValue(acs, acs.nta[id], field).e;
    if (den != null && den >= MIN_DENOMINATOR[per]) out.push({ id, n, den });
  }
  return out;
}

export function typicalLine(acs: AcsSet, by: ReadonlyMap<string, number>, ids: readonly string[], per: Per, words: string): string | null {
  const m = readMeasure("q", words, rateRows(acs, by, per), ids);
  if (m) {
    const v = versusCity(m), st = standing(m);
    const parts = { versus: `${v[0]!.toUpperCase()}${v.slice(1)}`, rate: rateText(m.rate), city: rateText(m.city), standing: `${st[0]!.toUpperCase()}${st.slice(1)}` };
    return (per === "homes" ? msg.pl_typical_rate_homes : msg.pl_typical_rate_residents)(parts);
  }
  const c = readCount("q", words, by, ids);
  return c ? msg.pl_typical_count({ typical: count(c.typical), standing: countStanding(c) }) : null;
}

export function EventTypical({ ev, ids, boot, places }: { ev: EventFrame; ids: readonly string[]; boot: Boot; places: Places }) {
  const line = useAsync(async () => {
    if (ev.change || (ev.level !== "tract" && ev.level !== "nta")) return null;
    if (AT_STATIONS.has(ev.dataset)) {
      const by = ntaCounts(ev, places), nta = ids.length === 1 ? places.nta[ids[0]!] : undefined;
      if (ev.dataset !== "subway" || !nta || (by.get(ids[0]!) ?? 0) > 0) return null;
      const m = await loadManifest(boot.root, boot.datasets, "subwayfacts").catch(() => null);
      const f = m?.files?.map ? await pubJson<SubwayMapFile>(m.files.map).catch(() => null) : null;
      return f ? noStationLine(nta[0], [nta[2], nta[3]], f.stations) : null;
    }
    const acs = await loadAcs(boot).catch(() => null);
    if (!acs) return null;
    const per = perFor(DATASET_INDEX.find((d) => d.id === ev.dataset)?.domain ?? ""), en = getLocale() === "en";
    const name = ev.catLabel ?? (en ? DATASET_INDEX.find((d) => d.id === ev.dataset)?.name : LAYER_INFO[ev.dataset]?.name) ?? ev.dataset;
    return typicalLine(acs, ntaCounts(ev, places), ids, per, en ? lowerName(name) : name.charAt(0).toLowerCase() + name.slice(1));
  }, [ev, ids.join("+")]).data;
  return line ? <> {line}</> : null;
}
