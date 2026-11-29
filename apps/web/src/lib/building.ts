// An address's building page: the address index carries the building's BIN, and the "binbbl" index
// (one small shard per BIN prefix) gives its tax lot, so the building page is /b/{BBL}.
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { pubJson } from "./pub";

export interface Building { label: string; bbl: string }

export async function bblForBin(boot: Boot, bin: string): Promise<string | undefined> {
  if (!/^[1-5]\d{6}$/.test(bin)) return undefined;
  const m = await loadManifest(boot.root, boot.datasets, "binbbl");
  if (!m?.profiles) return undefined;
  const shard = await pubJson<Record<string, string>>(`${m.profiles}${bin.slice(0, 4)}.json`).catch(() => null);
  return shard?.[bin.slice(4)];
}

/** The tax lot at an address, through the address index (/api/v1/search) and the BIN index. */
export async function bblOfAddress(boot: Boot, address: string, signal?: AbortSignal): Promise<string | undefined> {
  const r = await fetch(`/api/v1/search?q=${encodeURIComponent(address)}`, { signal });
  if (!r.ok) return undefined;
  const hit = ((await r.json()) as { data?: { bin?: string | null }[] }).data?.[0];
  return hit?.bin ? bblForBin(boot, hit.bin) : undefined;
}
