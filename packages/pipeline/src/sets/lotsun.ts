// The lotsun set: every lot's direct sun on the shortest and longest day, floor by floor, worked out
// ahead with the building page's own code (apps/web .../hologram/lotsun.ts), so the home report's sun
// line shows at once instead of after the browser downloads the 3D view and works it out.
//
// Inputs are two published sets, buildings (the lots and their points) and footprints (the buildings
// around them); the output is one file per tax block, like the buildings set. About 25 ms a lot, so
// the city takes about half an hour across a laptop's cores: run it on the Mac after sets:footprints.
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import {
  LOTSUN_FORMAT,
  type LotSun,
  type LotSunDays,
} from "../../../../apps/web/src/features/dossier/stage/hologram/lotsun";
import type { WorkIn, WorkOut } from "./lotsun.work";

/** Block files handed to a worker at a time: neighbors, so its cell cache keeps hitting. */
const CHUNK = 40;

/** The days the set works out: this year's shortest and longest, as the page's sun view names them. */
export const lotSunDays = (now = new Date()): LotSunDays => {
  const y = now.getUTCFullYear();
  return { winter: `${y}-12-21`, summer: `${y}-06-21` };
};

export async function buildLotSun(opts: { force?: boolean; limit?: number } = {}) {
  const store = openStore();
  const J = <T>(b: Uint8Array | undefined) => (b ? (JSON.parse(new TextDecoder().decode(b)) as T) : undefined);
  const root = J<{ datasets: Record<string, { version: string; manifest: string }> }>(
    await store.get(`${PUB}manifest.json`),
  );
  const inputs = { buildings: root?.datasets.buildings, footprints: root?.datasets.footprints };
  if (!inputs.buildings || !inputs.footprints)
    throw new Error("lotsun: needs the buildings and footprints sets published first");
  const files = async (m: { manifest: string }) =>
    J<{ files: Record<string, string> }>(await store.get(PUB + m.manifest))!.files;
  const lotsDir = (await files(inputs.buildings)).lots!;
  const cellsDir = (await files(inputs.footprints)).cells!;
  const days = lotSunDays();
  // The buildings set is rebuilt daily but lots rarely move, so only new footprints (or a new year's
  // days) rebuild this; a lot added since is worked out live on its page.
  const key = `${LOTSUN_FORMAT}|${inputs.footprints.version}|${days.winter.slice(0, 4)}`;

  const last = root?.datasets.lotsun
    ? J<{ inputs?: Record<string, string> }>(await store.get(PUB + root.datasets.lotsun.manifest))
    : undefined;
  if (!opts.force && last?.inputs?.key === key) {
    log(`lotsun: buildings and footprints unchanged since the last build; nothing to do (--force rebuilds)`);
    return;
  }

  const names = (await store.list(`${PUB}${lotsDir}`))
    .map((p) => p.split("/").pop()!)
    .filter((n) => /^\d{6}\.json$/.test(n))
    .sort()
    .slice(0, opts.limit ?? Infinity);
  const chunks: string[][] = [];
  for (let i = 0; i < names.length; i += CHUNK) chunks.push(names.slice(i, i + CHUNK));

  const base = `lotsun/${hash8(key)}/`;
  const n = Math.max(1, Math.min(chunks.length, cpus().length - 1));
  let lots = 0,
    none = 0,
    blocks = 0,
    floors = 0;
  const t0 = Date.now();
  const writes: Promise<void>[] = [];
  await Promise.all(
    Array.from({ length: n }, () => {
      // Child processes, not Workers: on macOS, Bun crashed the whole process when a Worker thread
      // ended (pthread_exit freeing an unallocated pointer), after the work and before the publish.
      // A child exits as a process does, on its own once told there is no more work.
      let finished = false;
      let onMessage: (m: WorkOut) => void = () => {};
      const w = Bun.spawn(
        ["bun", "--env-file=/dev/null", fileURLToPath(new URL("./lotsun.work.ts", import.meta.url))],
        {
          stdio: ["ignore", "inherit", "inherit"],
          env: process.env,
          ipc: (m: WorkOut) => onMessage(m),
        },
      );
      w.send({ t: "init", lotsDir, cellsDir, days } satisfies WorkIn);
      return new Promise<void>((done, fail) => {
        const next = () => {
          const c = chunks.shift();
          if (c) w.send({ t: "blocks", names: c } satisfies WorkIn);
          else {
            finished = true;
            w.send({ t: "stop" } satisfies WorkIn);
          }
        };
        void w.exited.then((code) =>
          finished && code === 0 ? done() : fail(new Error(`lotsun worker exited with ${code}`)),
        );
        onMessage = (m: WorkOut) => {
          if (m.t === "done") return next();
          const got = Object.keys(m.lots).length;
          lots += got;
          none += m.none;
          for (const x of Object.values(m.lots) as LotSun[]) floors += x.w.length;
          if (got) {
            blocks++;
            writes.push(
              store.put(
                `${PUB}${base}lots/${m.name}`,
                JSON.stringify({ v: LOTSUN_FORMAT, lots: m.lots }),
                "application/json",
              ),
            );
          }
          if ((lots + none) % 20_000 < got + m.none)
            log(`lotsun: ${lots.toLocaleString("en-US")} lots, ${Math.round((Date.now() - t0) / 1000)} s`);
        };
        next();
      });
    }),
  );
  await Promise.all(writes);

  const v = await publishDataset(store, {
    dataset: "lotsun",
    refreshed_at: new Date().toISOString(),
    source_updated_at: {},
    watermark: null,
    inputs: { key, buildings: inputs.buildings.version, footprints: inputs.footprints.version },
    years: {},
    breaks: {},
    cubes: {},
    files: { lots: `${base}lots/` },
    headline: { lots, blocks, floors, noBuilding: none, winter: days.winter, summer: days.summer },
    changes: {
      kind: "publish",
      summary: last
        ? "Sunlight per floor refreshed"
        : `Direct sun on each floor on the shortest and longest day, for ${lots.toLocaleString("en-US")} tax lots`,
    },
  });
  log(
    `lotsun: ${lots.toLocaleString()} lots in ${blocks.toLocaleString()} blocks (${none.toLocaleString()} with no building), ${Math.round((Date.now() - t0) / 1000)} s on ${n} workers; ${v}`,
  );
}
