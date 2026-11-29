// Shoreline-clipped boundaries from NYC City Planning (DCP) on NYC Open Data. TIGER tracts run
// out into the rivers, which would draw the city the wrong shape, so tiles use DCP's clipped
// versions and join to Census GEOIDs. Raw pulls are kept exactly as they arrived, plus .sha256.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { log } from "../log";

export const BOUNDARIES = {
  tract2020: {
    id: "63ge-mke6",
    name: "2020 Census Tracts (clipped to shoreline)",
  },
  borough: {
    id: "gthc-hcne",
    name: "Borough Boundaries (clipped to shoreline)",
  },
} as const;

export async function fetchBoundaries() {
  const out: Record<string, string> = {};
  for (const [key, b] of Object.entries(BOUNDARIES)) {
    const dir = paths.raw("dcp", b.id);
    await mkdir(dir, { recursive: true });
    const meta = (await (
      await fetch(`${config.socrata.domain}/api/views/${b.id}.json`)
    ).json()) as { rowsUpdatedAt: number };
    const stamp = new Date(meta.rowsUpdatedAt * 1000)
      .toISOString()
      .slice(0, 10);
    const file = `${dir}/${stamp}.geojson`;
    if (!(await Bun.file(file).exists())) {
      const headers: Record<string, string> = config.socrata.appToken
        ? { "X-App-Token": config.socrata.appToken }
        : {};
      const res = await fetch(
        `${config.socrata.domain}/resource/${b.id}.geojson?$limit=50000`,
        { headers },
      );
      if (!res.ok) throw new Error(`${b.id}: HTTP ${res.status}`);
      const body = new Uint8Array(await res.arrayBuffer());
      await Bun.write(file, body);
      await Bun.write(
        `${file}.sha256`,
        createHash("sha256").update(body).digest("hex") + "\n",
      );
      log(
        `fetched ${b.name}: ${(body.byteLength / 1e6).toFixed(1)} MB (source updated ${stamp})`,
      );
    } else log(`have ${b.name} (source updated ${stamp})`);
    out[key] = file;
  }
  await Bun.write(
    paths.raw("dcp", "latest.json"),
    JSON.stringify(out, null, 1),
  );
  return out;
}

export async function latestBoundaries(): Promise<
  Record<keyof typeof BOUNDARIES, string>
> {
  return JSON.parse(await Bun.file(paths.raw("dcp", "latest.json")).text());
}
