// What the donate page shows about the site itself, read from the published root manifest on the
// server: how many datasets are live, when the newest was refreshed, and the last few refreshed.
// Ask's pool is read live in the browser from /api/v1/ask/status (lib/pool), which is public.
import { createServerFn } from "@tanstack/react-start";
import { indexEntry, loadDatasetDetails } from "@bludhaven/catalog";
import { decodeRoot } from "@bludhaven/schema";
import { serverPubJson } from "../../lib/pub.server";
import { factsOf, type DonateFacts } from "./gift";

export type { DonateFacts };

export const getDonateFacts = createServerFn({ method: "GET" }).handler(async (): Promise<DonateFacts> => {
  try {
    const [root, details] = await Promise.all([serverPubJson("manifest.json").then(decodeRoot), loadDatasetDetails()]);
    // Named the way /catalog names them, so the count is the catalog's.
    return factsOf(root.datasets, (id) => details[id]?.name ?? indexEntry(id)?.name);
  } catch {
    return { datasets: 0, recent: [] };
  }
});
