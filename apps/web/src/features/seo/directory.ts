// Every neighborhood and ZIP code, grouped by borough, for the /places directory: one page a
// reader or a crawler can start from and reach every place page in two clicks.
import type { Places } from "../../lib/data";

export interface Directory {
  boroughs: {
    name: string;
    ntas: { id: string; name: string; tracts: number }[];
    zips: string[];
  }[];
  tracts: number;
}

const BORO_ORDER = [
  "Manhattan",
  "Bronx",
  "Brooklyn",
  "Queens",
  "Staten Island",
];

const KX = Math.cos((40.7 * Math.PI) / 180);

export function directoryOf(pl: Places): Directory {
  const tractCount = new Map<string, number>();
  for (const t of Object.values(pl.tract))
    tractCount.set(t[1], (tractCount.get(t[1]) ?? 0) + 1);
  const tracts = Object.values(pl.tract).map((t) => ({
    b: t[2],
    x: t[3],
    y: t[4],
  }));
  // A ZIP belongs to the borough of its nearest tract (ZIPs cross borough lines; this is a directory, not a boundary).
  const zipBoro = (x: number, y: number) => {
    let best = "",
      d = Infinity;
    for (const t of tracts) {
      const e = ((t.x - x) * KX) ** 2 + (t.y - y) ** 2;
      if (e < d) {
        d = e;
        best = t.b;
      }
    }
    return best;
  };
  const by = new Map<string, Directory["boroughs"][number]>();
  const get = (b: string) =>
    by.get(b) ?? (by.set(b, { name: b, ntas: [], zips: [] }), by.get(b)!);
  for (const [id, n] of Object.entries(pl.nta))
    get(n[1]).ntas.push({ id, name: n[0], tracts: tractCount.get(id) ?? 0 });
  for (const [id, z] of Object.entries(pl.zip ?? {}))
    get(zipBoro(z[0], z[1])).zips.push(id);
  const boroughs = [...by.values()]
    .filter((b) => b.name)
    .sort((a, b) => BORO_ORDER.indexOf(a.name) - BORO_ORDER.indexOf(b.name));
  for (const b of boroughs) {
    b.ntas.sort((a, c) => a.name.localeCompare(c.name));
    b.zips.sort();
  }
  return { boroughs, tracts: Object.keys(pl.tract).length };
}
