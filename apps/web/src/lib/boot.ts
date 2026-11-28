// Everything the first view needs, decoded once: the root manifest and the rent and geo dataset
// manifests. Server-rendered into the page, so the first view needs no manifest fetch (C4).
import { createServerFn } from "@tanstack/react-start";
import { decodeDataset, decodeRoot, type DatasetManifest, type RootManifest } from "@bludhaven/schema";
import { NotPublished, serverPubJson } from "./pub.server";

export interface Boot {
  root: RootManifest;
  datasets: Record<string, DatasetManifest>;
}

export const CORE = ["rent", "geo", "nycha"];

let cached: { at: number; boot: Boot } | undefined;

async function load(): Promise<Boot> {
  if (cached && Date.now() - cached.at < 60_000) return cached.boot;
  const root = decodeRoot(await serverPubJson("manifest.json"));
  const entries = await Promise.all(
    // Only what the first view needs is inlined; every other dataset's manifest loads on demand.
    Object.entries(root.datasets)
      .filter(([k]) => CORE.includes(k))
      .map(async ([k, d]) => [k, decodeDataset(await serverPubJson(d.manifest))] as const),
  );
  const boot = { root, datasets: Object.fromEntries(entries) };
  cached = { at: Date.now(), boot };
  return boot;
}

export const getBoot = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return { ok: true as const, boot: await load() };
  } catch (e) {
    return { ok: false as const, error: String(e), missing: e instanceof NotPublished };
  }
});
