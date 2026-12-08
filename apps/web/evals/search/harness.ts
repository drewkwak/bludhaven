// Runs typed searches through the real search code with no browser and no network: published files
// come from a folder (PUB_DIR), the address index from a small table, and nothing else answers.
// What a search did is read back as one answer kind, which the golden list compares to what it should be.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SEARCH, type ViewSearch } from "@bludhaven/schema";
import type { Boot } from "../../src/lib/boot";
import type { Places } from "../../src/lib/data";

export interface Env {
  boot: Boot;
  places: Places;
}
/** Paths a run asked for that the folder doesn't hold: the fixture needs them. */
export const missing = new Set<string>();
/** Paths a run read: what a committed fixture must hold. */
export const used = new Set<string>();
/** Address index answers by the address typed, lower case: what /api/v1/search returns first. */
export type Addresses = Record<
  string,
  { id: number; label: string; lon: number; lat: number; tract: string | null; nta: string | null; bin?: string | null }
>;

export function stubFetch(pubDir: string, addresses: Addresses = {}) {
  const json = (v: unknown, status = 200) =>
    new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (u.startsWith("/pub/")) {
      const path = decodeURIComponent(u.slice(5).split("?")[0]!);
      const f = join(pubDir, path);
      if (!existsSync(f)) {
        missing.add(path);
        return new Response("", { status: 404 });
      }
      used.add(path);
      return new Response(readFileSync(f));
    }
    if (u.startsWith("/api/v1/search")) {
      const q = new URL(u, "http://x").searchParams.get("q")?.toLowerCase().trim() ?? "";
      const hit = addresses[q] ?? addresses[q.split(",")[0]!.trim()];
      return json({ data: hit ? [hit] : [] });
    }
    // The city's geocoder and every other host: nothing, as offline.
    return new Response("", { status: 503 });
  }) as typeof fetch;
}

export async function loadEnv(pubDir: string): Promise<Env> {
  const read = <T>(p: string) => JSON.parse(readFileSync(join(pubDir, p), "utf8")) as T;
  const root = read<Boot["root"]>("manifest.json");
  const datasets: Boot["datasets"] = {};
  for (const id of ["rent", "geo", "nycha"]) if (root.datasets[id]) datasets[id] = read(root.datasets[id].manifest);
  const boot = { root, datasets, lanes: {}, sources: {}, found: [], boroughLabels: [], listed: 0 } as unknown as Boot;
  const places = read<Places>(datasets.geo!.files!.places!);
  return { boot, places };
}

export const freshSearch = (over: Partial<ViewSearch> = {}): ViewSearch => ({ ...DEFAULT_SEARCH, ...over });
