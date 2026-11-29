// An address's building page: the address index carries the building's BIN, and the "binbbl" index
// (one small shard per BIN prefix) gives its tax lot, so the building page is /b/{BBL}.
import { networkShard, type NetworkIndex } from "@bludhaven/schema/owners";
import type { Boot } from "./boot";
import { loadManifest } from "./data";
import { pubJson } from "./pub";
import { geocodeAll, type GeoCandidate } from "./parse";
import { boroughNamed, perBorough, sameAddress } from "./addressMatch";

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
  if (hit?.bin) return bblForBin(boot, hit.bin);
  // Not in our address index ("444 Lexington Ave, Manhattan" on a copy that holds only Brooklyn's):
  // the city's geocoder, when its answer is this very address (QA-85).
  // Only when a borough is named (a "Which one" pick): an unknown address stays a quick "not found".
  return boroughNamed(address) ? (await cityHits(address))[0]?.place.bbl : undefined;
}

const BORO_NAME = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];
const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
/** The city's geocoder's candidates that are this very address (house number and street), one per borough. */
async function cityHits(address: string): Promise<GeoCandidate[]> {
  const geo = await geocodeAll(address).catch(() => []);
  const boro = boroughNamed(address);
  return perBorough(geo.filter((c) => !!c.place.bbl && sameAddress(address, c.house, c.street) && (!boro || c.borough === boro)));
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
  const by = new Map<string, string>();
  if (first) for (const h of hits) if (h.house === first.house && h.street === first.street && !by.has(BORO_NAME[h.boro] ?? "")) by.set(BORO_NAME[h.boro] ?? "", h.label);
  // Our index may hold one borough's copy of an address the city has in two: the geocoder knows the rest.
  if (by.size === 1) for (const c of await cityHits(address)) if (c.borough && !by.has(c.borough)) by.set(c.borough, `${c.house} ${titleCase(c.street ?? "")}, ${c.borough}`);
  return by.size > 1 ? [...by.values()] : [];
}

/** The landlord network a lot belongs to (ADR 0013), from the owners lot shards. */
export async function networkOfLot(boot: Boot, bbl: string): Promise<{ id: string; name: string } | undefined> {
  const m = await loadManifest(boot.root, boot.datasets, "owners");
  if (!m?.files?.lots) return undefined;
  const hit = (await pubJson<NetworkIndex>(`${m.files.lots}${networkShard(bbl)}.json`).catch(() => null))?.[bbl];
  return hit ? { id: hit[0], name: hit[1] } : undefined;
}
