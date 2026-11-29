// An owner network on the workspace map: loaded only when the URL names one (/?net=), so the first
// view carries none of it.
import type { NetworkFile } from "@bludhaven/schema/owners";
import type { Boot } from "../../lib/boot";
import { loadManifest } from "../../lib/data";
import { pubJson } from "../../lib/pub";

interface RingMap {
  setOverlay(points: [number, number, number][] | null): void;
  rescaleOverlay(max: number): void;
  fitBox(b: [number, number, number, number]): void;
}

/** Draws the network's lots as rings sized by homes and frames them; returns what the caption needs. */
export async function showNetwork(
  boot: Boot,
  id: string,
  m: RingMap,
  live: () => boolean,
) {
  const ds = await loadManifest(boot.root, boot.datasets, "owners");
  const f = ds?.files?.networks
    ? await pubJson<NetworkFile>(`${ds.files.networks}${id}.json`).catch(
        () => null,
      )
    : null;
  if (!live() || !f) return null;
  const pts = f.at
    .filter((p) => p[0] !== 0)
    .map(([x, y, u]) => [x, y, Math.max(1, u)] as [number, number, number]);
  if (!pts.length) return null;
  m.setOverlay(pts);
  m.rescaleOverlay(Math.max(...pts.map((p) => p[2])));
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  m.fitBox([
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ]);
  const name = f.name
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b(llc|lp|inc)\b/gi, (w) => w.toUpperCase());
  return {
    id: f.id,
    n: f.n,
    caption: `Rings: the ${f.n.toLocaleString("en-US")} lots of the owner network ${f.office ? "at" : "around"} ${name}, sized by homes.`,
  };
}
