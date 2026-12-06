// One lotsun worker: works out the sun for whole tax-block files handed to it, reading the footprint
// cells it needs from the store and keeping the most recent ones, since neighboring blocks share them.
import type { BlockFile } from "@bludhaven/schema/building";
import { footCellKey, type FootCell } from "@bludhaven/schema/footprints";
import type { LotSun, LotSunDays } from "../../../../apps/web/src/features/dossier/stage/hologram/lotsun";
import { lotSunCells, lotSunOf } from "../../../../apps/web/src/features/dossier/stage/hologram/lotsunOf";
import { openStore, PUB } from "../publish/publish";

export type WorkIn =
  { t: "init"; lotsDir: string; cellsDir: string; days: LotSunDays } | { t: "blocks"; names: string[] } | { t: "stop" };
export type WorkOut = { t: "block"; name: string; lots: Record<string, LotSun>; none: number } | { t: "done" };

/** Cells kept in memory per worker: about the city's busiest few square kilometres. */
const KEEP = 1500;

const store = openStore();
let init: Extract<WorkIn, { t: "init" }> | null = null;
const cells = new Map<string, Promise<FootCell | null>>();
const dec = new TextDecoder();

const cell = (ix: number, iy: number) => {
  const k = footCellKey(ix, iy);
  let c = cells.get(k);
  if (c) {
    cells.delete(k);
    cells.set(k, c);
    return c;
  }
  c = store.get(`${PUB}${init!.cellsDir}${k}.json`).then((b) => (b ? (JSON.parse(dec.decode(b)) as FootCell) : null));
  cells.set(k, c);
  if (cells.size > KEEP) cells.delete(cells.keys().next().value!);
  return c;
};
const some = async (ks: [number, number][]) =>
  (await Promise.all(ks.map((k) => cell(...k)))).filter((c): c is FootCell => !!c);

const send = (m: WorkOut) => process.send!(m);

process.on("message", (m: WorkIn) => void onMessage(m));

async function onMessage(m: WorkIn) {
  if (m.t === "init") {
    init = m;
    return;
  }
  if (m.t === "stop") process.exit(0);
  for (const name of m.names) {
    const raw = await store.get(`${PUB}${init!.lotsDir}${name}`);
    const block = raw ? (JSON.parse(dec.decode(raw)) as BlockFile) : null;
    const lots: Record<string, LotSun> = {};
    let none = 0;
    for (const [bbl, l] of Object.entries(block?.lots ?? {})) {
      if (l.lon == null || l.lat == null) continue;
      const k = lotSunCells(l.lon, l.lat);
      const x = lotSunOf(
        await some(k.inner),
        await some(k.outer),
        { bbl, lon: l.lon, lat: l.lat, floors: l.f },
        init!.days,
      );
      if (x) lots[bbl] = x;
      else none++;
    }
    send({ t: "block", name, lots, none } satisfies WorkOut);
  }
  send({ t: "done" } satisfies WorkOut);
}
