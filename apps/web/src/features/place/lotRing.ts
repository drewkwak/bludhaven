// A one-building answer's map (QA-80 follow-up): the building ringed, rent grayed under it and the
// legend naming the question, so the map never stays on citywide rent beside a building's answer.
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { useAnswerMap } from "../../lib/answerPaint";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";

/** Ring the lot on the map while the panel shows, titled with what the panel answers. */
export function useLotRing(boot: Boot, bbl: string, title: string | undefined) {
  const at = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    const block = m?.files?.lots
      ? await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null)
      : null;
    const lot = block?.lots[bbl];
    return lot?.lon != null && lot.lat != null ? ([lot.lon, lot.lat] as const) : null;
  }, [bbl]).data;
  useAnswerMap(at && title ? { kind: "points", points: [[at[0], at[1], 1]], title, unit: "ringed on the map" } : null, [
    at,
    title,
  ]);
}
