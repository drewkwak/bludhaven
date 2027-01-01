// Every addressed lot by census tract (buildings files.streets): the tract page lists them by
// street, so each building page is linked from a page the place index links to, not only from its
// block neighbours. Written beside the set like the sitemap, so a later build of the same inputs
// adds it; the folder names its format.
import type { Duck } from "../duck";
import { log } from "../log";
import { PUB } from "../publish/publish";
import type { Store } from "../publish/store";

/** One lot a row: [bbl, DOF address, homes], in BBL order within a tract. */
export type StreetLot = [bbl: string, address: string, homes: number];

/** Rows in tract order grouped into one list per tract. */
export function byTract(rows: readonly { t: string; bbl: string; a: string; u: number }[]): Map<string, StreetLot[]> {
  const out = new Map<string, StreetLot[]>();
  for (const r of rows) {
    const lot: StreetLot = [r.bbl, r.a, Number(r.u)];
    const list = out.get(r.t);
    if (list) list.push(lot);
    else out.set(r.t, [lot]);
  }
  return out;
}

/** Writes `<base>streets-v1/tract/<geoid>.json` once per set; returns the folder for the manifest. */
export async function writeTractStreets(d: Duck, store: Store, base: string): Promise<string> {
  const dir = `${base}streets-v1/`;
  if (await store.exists(`${PUB}${dir}done.json`)) return dir;
  const rows = await d.all<{ t: string; bbl: string; a: string; u: number }>(`SELECT t, bbl, a, coalesce(u, 0)::INT u
    FROM lots WHERE a IS NOT NULL AND t IS NOT NULL ORDER BY t, bbl`);
  const tracts = [...byTract(rows)];
  await Promise.all(
    Array.from({ length: 16 }, async (_, w) => {
      for (let i = w; i < tracts.length; i += 16) {
        const [t, lots] = tracts[i] ?? ["", []];
        if (t) await store.put(`${PUB}${dir}tract/${t}.json`, JSON.stringify({ v: 1, lots }), "application/json");
      }
    }),
  );
  await store.put(
    `${PUB}${dir}done.json`,
    JSON.stringify({ at: new Date().toISOString(), tracts: tracts.length, lots: rows.length }),
  );
  log(`buildings: street lists for ${tracts.length.toLocaleString()} tracts, ${rows.length.toLocaleString()} lots`);
  return dir;
}
