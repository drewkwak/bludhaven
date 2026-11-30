// Street cleaning curbs near a point, from the asp set's 1 km tiles (@bludhaven/schema/asp). Server
// only: a lookup reads at most four tiles (each kept in the isolate, they never change) and sends
// the few blocks near the point, not the tiles.
import { aspTilesNear, type AspIndex, type AspTile } from "@bludhaven/schema/asp";
import { blocksNear, type Block } from "../../lib/asp";
import { immutable, json, manifest } from "../dossier/data.server";

/** How far a lookup reaches, metres: a block's length, so both curbs of the nearest blocks come back. */
export const ASP_REACH_M = 150;

export interface AspNear {
  blocks: Block[];
  /** The day DOT's sign table was last updated. */
  asOf: string | null;
}

/** The blocks with cleaning signs near a point, or null when the set isn't published. */
export async function aspNear(lon: number, lat: number, max = 4): Promise<AspNear | null> {
  const m = await manifest("asp").catch(() => undefined);
  const dir = m?.files?.tiles;
  const ixPath = m?.files?.index;
  if (!dir) return null;
  const keys = aspTilesNear(lon, lat, ASP_REACH_M);
  const [ix, ...tiles] = await Promise.all([
    ixPath ? immutable(ixPath, () => json<AspIndex>(ixPath)).catch(() => undefined) : undefined,
    ...keys.map((k) => immutable(`${dir}${k}.json`, () => json<AspTile>(`${dir}${k}.json`)).catch(() => undefined)),
  ]);
  const sides = tiles.flatMap((t) => (t as AspTile | undefined)?.sides ?? []);
  return { blocks: blocksNear(sides, lon, lat, ASP_REACH_M, max), asOf: (ix as AspIndex | undefined)?.as_of ?? null };
}
