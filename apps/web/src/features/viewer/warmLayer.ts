// A map layer button starts fetching its layer when the pointer reaches it, a finger lands on it or
// it takes focus, so the press finds the layer's code and first file already on their way. Without
// this a press waits on three requests in a row: the layer's code, its set's manifest, then the
// manifest's first file. Each layer warms once per page; everything here is cached where it lands
// (module imports, loadManifest, pubJson), so the press reuses it.
import type { Boot } from "../../lib/boot";
import { loadManifest } from "../../lib/data";
import { pubJson } from "../../lib/pub";

export type WarmLayer = "trafficcams" | "asp" | "subwaymap" | "help";

const warmed = new Set<WarmLayer>();
const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);

export function warmLayer(boot: Boot, layer: WarmLayer): void {
  if (warmed.has(layer)) return;
  warmed.add(layer);
  if (layer === "trafficcams") quiet(import("../traffic/TrafficCams"));
  else if (layer === "asp") {
    quiet(import("../park/Curbs"));
    quiet(import("../park/load").then((m) => m.curbsAsOf(boot)));
  } else if (layer === "subwaymap") {
    quiet(import("../subway/SubwayMap"));
    quiet(
      loadManifest(boot.root, boot.datasets, "subwayfacts").then((m) =>
        m?.files?.map ? pubJson(m.files.map) : undefined,
      ),
    );
  } else {
    quiet(import("../help/Help"));
    for (const id of ["restrooms", "help"])
      if (boot.root.datasets[id]) quiet(loadManifest(boot.root, boot.datasets, id));
  }
}

/** Props for a layer button: warm the layer on hover, touch or focus. */
export const warmOn = (boot: Boot, layer: WarmLayer) => {
  const go = () => warmLayer(boot, layer);
  return { onPointerEnter: go, onTouchStart: go, onFocus: go };
};
