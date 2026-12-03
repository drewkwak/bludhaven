// Whether a building has homes, for answers that offer "Is this a good building to rent in?" next:
// an office tower with no apartments gets no rental verdict offered (QA r63).
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";

/** The lot's count of homes from its block file; undefined while loading or when it isn't known. */
export function useLotHomes(boot: Boot, bbl: string): number | undefined {
  return useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    if (!m?.files?.lots) return undefined;
    const block = await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null);
    return block?.lots[bbl]?.u ?? undefined;
  }, [bbl]).data;
}

/** A rental verdict is offered unless the building is known to have no homes. */
export const rentsHomes = (homes: number | undefined) => homes === undefined || homes > 0;
