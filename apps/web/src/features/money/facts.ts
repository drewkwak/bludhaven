// What the donate page shows about the site itself, read from the published root manifest on the
// server: how many datasets are live, when the newest was refreshed, and the last few refreshed.
// Ask's pool is read live in the browser from /api/v1/ask/status (lib/pool), which is public.
import { createServerFn } from "@tanstack/react-start";
import { indexEntry } from "@bludhaven/catalog";
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { serverPubJson } from "../../lib/pub.server";
import { cityDots, factsOf, type CityDots, type DonateFacts } from "./gift";

export type { DonateFacts };

/** The city's tracts as dots, from the geo dataset's places file. */
async function dotsOf(manifest: string | undefined): Promise<CityDots | undefined> {
  if (!manifest) return undefined;
  const files = (decodeDataset(await serverPubJson(manifest)) as { files?: Record<string, string> }).files;
  if (!files?.places) return undefined;
  const p = (await serverPubJson(files.places)) as { tract?: Record<string, unknown[]>; nta?: Record<string, unknown[]> };
  return p.tract ? cityDots(p.tract, p.nta ?? {}) : undefined;
}

export const getDonateFacts = createServerFn({ method: "GET" }).handler(async (): Promise<DonateFacts> => {
  try {
    const root = decodeRoot(await serverPubJson("manifest.json"));
    const facts = factsOf(root.datasets, (id) => indexEntry(id)?.name);
    const dots = await dotsOf(root.datasets.geo?.manifest).catch(() => undefined);
    return dots ? { ...facts, dots } : facts;
  } catch {
    return { datasets: 0, recent: [] };
  }
});
