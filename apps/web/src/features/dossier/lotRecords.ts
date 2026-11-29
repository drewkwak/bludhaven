// The named records behind a building's counts (the lotrecords set): read in the browser when a
// count is opened, one small file per tax block. Absent until the set is published.
import { pubJson } from "../../lib/pub";

export interface LotRecord {
  date: string;
  id: string | null;
  type: string | null;
  detail: string | null;
  status: string | null;
  apt: string | null;
  amount: number | null;
}
export interface LaneRecords {
  rows: LotRecord[];
  total: number;
  from: string;
}

type Row = [string, string | null, string | null, string | null, string | null, string | null, number | null];
interface BlockFile {
  [bbl: string]: { records: Record<string, Row[]>; total: Record<string, number> };
}

export const RECORD_LANES = new Set([
  "hpdviol",
  "hpdcomp",
  "litig",
  "evict",
  "bedbug",
  "rodent",
  "dobviol",
  "ecb",
  "sales",
]);

export const recordOf = (r: Row): LotRecord => ({
  date: r[0],
  id: r[1],
  type: r[2],
  detail: r[3],
  status: r[4],
  apt: r[5],
  amount: r[6],
});

/** One lane's records at a lot, newest first; class C only for "hpdviol:C". Undefined when not published. */
export async function laneRecords(bbl: string, lane: string): Promise<LaneRecords | undefined> {
  const [key, cls] = lane.split(":") as [string, string | undefined];
  if (!RECORD_LANES.has(key) || !/^\d{10}$/.test(bbl)) return undefined;
  const root = await pubJson<{ datasets?: Record<string, { manifest: string }> }>("manifest.json");
  const entry = root.datasets?.lotrecords;
  if (!entry) return undefined;
  const m = await pubJson<{ files?: { index?: string; lots?: string } }>(entry.manifest);
  if (!m.files?.lots || !m.files.index) return undefined;
  const [index, block] = await Promise.all([
    pubJson<{ from: string }>(m.files.index),
    pubJson<BlockFile>(`${m.files.lots}${bbl.slice(0, 6)}.json`).catch(() => ({}) as BlockFile),
  ]);
  const lot = block[bbl];
  let rows = (lot?.records[key] ?? []).map(recordOf);
  if (cls) rows = rows.filter((r) => r.type === cls);
  return { rows, total: cls ? rows.length : (lot?.total[key] ?? rows.length), from: index.from };
}
