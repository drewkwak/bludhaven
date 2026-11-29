// bun pipeline placeviews: every tract, neighborhood and ZIP page's data, built once a night from the
// published files with the app's own code (apps/web features/dossier), one small file per place,
// published as the "placeviews" dataset. A first visit to a place page then reads one file instead of
// a dozen cubes (about 2.9 MB). The app serves a view only when it was built by the same code
// (viewcode.ts) from the data published now; otherwise it builds the page itself, as before.
// Runs after the standouts, the last thing a place page reads.
import { resolve } from "node:path";
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { config } from "../config";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";
import type { Store } from "../publish/store";

const WEB = resolve(config.root, "apps/web");
const LEVELS = ["tract", "nta", "zip"] as const;
const AT_ONCE = 16;

/** The app reads published files from its R2 binding; here that binding is the store. */
export function bucketOf(store: Store) {
  return {
    async get(key: string) {
      const b = await store.get(key);
      return b
        ? { size: b.byteLength, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
        : null;
    },
  };
}

/** Load the app's place code with its Workers environment pointed at the store. */
export async function placeCode(store: Store) {
  const env = { PUB: bucketOf(store) };
  Bun.plugin({
    name: "workers-env",
    setup: (b) => void b.module("cloudflare:workers", () => ({ exports: { env }, loader: "object" })),
  });
  const [data, vc] = await Promise.all([
    import("../../../../apps/web/src/features/dossier/data.server"),
    import("../../../../apps/web/src/features/dossier/viewcode"),
  ]);
  return { ...data, code: vc.viewCode(WEB) };
}

export async function buildPlaceViews() {
  const store = openStore();
  const json = async (p: string) => JSON.parse(new TextDecoder().decode(await store.get(PUB + p)));
  const root = decodeRoot(await json("manifest.json"));
  if (!root.datasets.geo) throw new Error("placeviews: geo is not published");
  const geo = decodeDataset(await json(root.datasets.geo.manifest));
  const places = (await json(geo.files!.places!)) as {
    tract: Record<string, unknown>;
    nta: Record<string, unknown>;
    zip?: Record<string, unknown>;
  };
  const { buildPlace, PLACE_VIEW_INPUTS, code } = await placeCode(store);
  const inputs = Object.fromEntries(PLACE_VIEW_INPUTS.map((ds) => [ds, root.datasets[ds]?.version ?? null]));

  const version = `v-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`;
  const dir = `profiles/placeviews/${version}`;
  const counts: Record<string, number> = {};
  let bytes = 0;
  const t0 = performance.now();
  for (const level of LEVELS) {
    const ids = Object.keys(places[level] ?? {});
    let n = 0,
      next = 0;
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        while (next < ids.length) {
          const id = ids[next++]!;
          const v = await buildPlace(level, id);
          if ("missing" in v) continue;
          const body = JSON.stringify(v);
          bytes += body.length;
          await store.put(`${PUB}${dir}/${level}/${id}.json`, body, "application/json");
          n++;
        }
      }),
    );
    counts[level] = n;
    log(`placeviews: ${level}: ${n} of ${ids.length} places`);
  }
  // Published data does not change under a run (refresh runs one at a time); check it anyway.
  const after = decodeRoot(await json("manifest.json"));
  const moved = PLACE_VIEW_INPUTS.filter((ds) => (after.datasets[ds]?.version ?? null) !== inputs[ds]);
  if (moved.length)
    log(
      `placeviews: ${moved.join(", ")} changed during the run; the app will build those pages itself until the next run`,
    );
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  log(
    `placeviews: ${total} views, ${Math.round(bytes / 1024)} KB, in ${Math.round((performance.now() - t0) / 1000)} s (code ${code})`,
  );
  await publishDataset(store, {
    dataset: "placeviews",
    refreshed_at: new Date().toISOString(),
    source_updated_at: {},
    watermark: null,
    inputs: Object.fromEntries(Object.entries(inputs).filter((e): e is [string, string] => e[1] != null)),
    years: {},
    breaks: {},
    cubes: {},
    profiles: dir + "/",
    headline: { code, inputs, counts },
    changes: { kind: "publish", summary: `Place pages: ${total} precomputed` },
  } as never);
}
