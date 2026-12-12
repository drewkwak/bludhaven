// Shoreline-clipped boundaries from NYC City Planning (DCP) on NYC Open Data. TIGER tracts run
// out into the rivers, which would draw the city the wrong shape, so tiles use DCP's clipped
// versions and join to Census GEOIDs. Raw pulls are kept exactly as they arrived, plus .sha256.
import { paths } from "../config";
import { pullSocrataFile } from "../io/fetch";
import { log } from "../log";

export const BOUNDARIES = {
  tract2020: { id: "63ge-mke6", name: "2020 Census Tracts (clipped to shoreline)" },
  borough: { id: "gthc-hcne", name: "Borough Boundaries (clipped to shoreline)" },
} as const;

export async function fetchBoundaries() {
  const out: Record<string, string> = {};
  for (const [key, b] of Object.entries(BOUNDARIES)) {
    const { file, stamp } = await pullSocrataFile(b.id, "geojson", { $limit: "50000" }, { dir: paths.raw("dcp", b.id) });
    log(`have ${b.name} (source updated ${stamp})`);
    out[key] = file;
  }
  await Bun.write(paths.raw("dcp", "latest.json"), JSON.stringify(out, null, 1));
  return out;
}

export async function latestBoundaries(): Promise<Record<keyof typeof BOUNDARIES, string>> {
  return JSON.parse(await Bun.file(paths.raw("dcp", "latest.json")).text());
}
