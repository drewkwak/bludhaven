// What the donate page shows about the site itself, read from the published root manifest on the
// server: how many datasets are live, when the newest was refreshed, and the last few refreshed.
// Ask's pool is read live in the browser from /api/v1/ask/status (lib/pool), which is public.
import { createServerFn } from "@tanstack/react-start";
import { indexEntry } from "@bludhaven/catalog";
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { footCellKey, type FootCell } from "@bludhaven/schema/footprints";
import { serverPubJson } from "../../lib/pub.server";
import { downtownCells, skylineOf } from "./liberty";
import { factsOf, type DonateFacts } from "./gift";

export type { DonateFacts };

export const getDonateFacts = createServerFn({ method: "GET" }).handler(async (): Promise<DonateFacts> => {
  try {
    const root = decodeRoot(await serverPubJson("manifest.json"));
    return factsOf(root.datasets, (id) => indexEntry(id)?.name);
  } catch {
    return { datasets: 0, recent: [] };
  }
});

/** The last skyline worked out by this isolate, and the cells folder it came from. */
let kept: { dir: string; sky: number[][] } | undefined;

/**
 * Lower Manhattan's towers for the donate page's hologram, from the footprints set's cells (about 40
 * reads, once per isolate): [height, x0, y0, ...] in metres from the statue.
 */
export const getSkyline = createServerFn({ method: "GET" }).handler(async (): Promise<number[][]> => {
  try {
    const root = decodeRoot(await serverPubJson("manifest.json"));
    const at = root.datasets.footprints?.manifest;
    if (!at) return [];
    const dir = (decodeDataset(await serverPubJson(at)) as { files?: Record<string, string> }).files?.cells;
    if (!dir) return [];
    if (kept?.dir === dir) return kept.sky;
    const cells = await Promise.all(
      downtownCells().map(([ix, iy]) => serverPubJson(`${dir}${footCellKey(ix, iy)}.json`).then((c) => c as FootCell).catch(() => undefined)),
    );
    const sky = skylineOf(cells.filter((c): c is FootCell => !!c?.b));
    kept = { dir, sky };
    return sky;
  } catch {
    return [];
  }
});
