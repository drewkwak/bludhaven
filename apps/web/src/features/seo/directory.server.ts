// Reads the place index for the /places directory.
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { serverPubJson } from "../../lib/pub.server";
import type { Places } from "../../lib/data";

export async function loadPlacesIndex(): Promise<Places | undefined> {
  const root = decodeRoot(await serverPubJson("manifest.json"));
  const geo = root.datasets.geo;
  if (!geo) return undefined;
  const m = decodeDataset(await serverPubJson(geo.manifest));
  const p = m.files?.places;
  return p ? ((await serverPubJson(p)) as Places) : undefined;
}
