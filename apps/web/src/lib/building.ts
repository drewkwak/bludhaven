// An address's building page: the address index carries the building's BIN, and the "binbbl" index
// (one small shard per BIN prefix) gives its tax lot, so the building page is /b/{BBL}.
import { networkShard, type NetworkIndex } from "@bludhaven/schema/owners";
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { pubJson } from "./pub";

/** The address searched last, shown over the tract when it has no building page to open. */
export interface Building { label: string; bbl?: string; /** The question that found it, when it wasn't the address alone. */ q?: string }

export async function bblForBin(boot: Boot, bin: string): Promise<string | undefined> {
  if (!/^[1-5]\d{6}$/.test(bin)) return undefined;
  const m = await loadManifest(boot.root, boot.datasets, "binbbl");
  if (!m?.profiles) return undefined;
  const shard = await pubJson<Record<string, string>>(`${m.profiles}${bin.slice(0, 4)}.json`).catch(() => null);
  return shard?.[bin.slice(4)];
}

/** The tax lot at an address, through the address index (/api/v1/search) and the BIN index. */
export async function bblOfAddress(boot: Boot, address: string, signal?: AbortSignal): Promise<string | undefined> {
  const hit = (await addressHits(address, signal))[0];
  return hit?.bin ? bblForBin(boot, hit.bin) : undefined;
}

interface Hit { label: string; house: string; street: string; boro: number; bin?: string | null }
async function addressHits(address: string, signal?: AbortSignal): Promise<Hit[]> {
  const r = await fetch(`/api/v1/search?q=${encodeURIComponent(address)}`, { signal });
  return r.ok ? (((await r.json()) as { data?: Hit[] }).data ?? []) : [];
}

/**
 * The same house number and street in more than one borough ("444 Lexington Ave" is in Manhattan and
 * Brooklyn): each borough's address, for Ask to ask which (QA-85). Empty when there is one, or none.
 */
export async function boroughsOfAddress(address: string, signal?: AbortSignal): Promise<string[]> {
  const hits = await addressHits(address, signal);
  const first = hits[0];
  if (!first) return [];
  const by = new Map<number, string>();
  for (const h of hits) if (h.house === first.house && h.street === first.street && !by.has(h.boro)) by.set(h.boro, h.label);
  return by.size > 1 ? [...by.values()] : [];
}

/** The landlord network a lot belongs to (ADR 0013), from the owners lot shards. */
export async function networkOfLot(boot: Boot, bbl: string): Promise<{ id: string; name: string } | undefined> {
  const m = await loadManifest(boot.root, boot.datasets, "owners");
  if (!m?.files?.lots) return undefined;
  const hit = (await pubJson<NetworkIndex>(`${m.files.lots}${networkShard(bbl)}.json`).catch(() => null))?.[bbl];
  return hit ? { id: hit[0], name: hit[1] } : undefined;
}
