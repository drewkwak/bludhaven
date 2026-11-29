// BIN -> BBL, so an address picked in search (the address index carries the building's BIN) can open
// its building page at /b/{BBL}. Sharded by the BIN's first four digits: one small file per shard,
// so a lookup costs one request of a few kilobytes. Built from the points:refs BIN/BBL table.
import { existsSync } from "node:fs";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";
import { refPath } from "../sources/points/refs";

export async function buildBinBbl() {
  const src = refPath("bin_bbl");
  if (!existsSync(src))
    throw new Error("no BIN/BBL table: run `bun pipeline points:refs` first");
  const d = await Duck.open();
  let rows: { bin: string; bbl: string }[];
  try {
    // Placeholder BINs (x000000, the borough's "no building" code) map to many lots: leave them out.
    rows = await d.all(`SELECT bin, bbl FROM read_parquet(${q(src)})
      WHERE regexp_matches(bin, '^[1-5][0-9]{6}$') AND substr(bin, 2) <> '000000' AND regexp_matches(bbl, '^[1-5][0-9]{9}$')`);
  } finally {
    d.close();
  }
  const shards = new Map<string, Record<string, string>>();
  for (const r of rows) {
    const k = r.bin.slice(0, 4);
    (shards.get(k) ?? shards.set(k, {}).get(k)!)[r.bin.slice(4)] = r.bbl;
  }
  const store = openStore();
  const version = `v-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
  const dir = `profiles/binbbl/${version}`;
  for (const [k, m] of shards)
    await store.put(
      `${PUB}${dir}/${k}.json`,
      JSON.stringify(m),
      "application/json",
    );
  log(`binbbl: ${rows.length} buildings in ${shards.size} shards`);
  await publishDataset(store, {
    dataset: "binbbl",
    refreshed_at: new Date().toISOString(),
    source_updated_at: {},
    watermark: null,
    inputs: {},
    years: {},
    breaks: {},
    cubes: {},
    profiles: dir + "/",
    changes: {
      kind: "publish",
      summary: `Building (BIN) to tax lot (BBL) for ${rows.length} buildings`,
    },
  } as never);
}
