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

type Lot = BlockFile[string];

/**
 * The lot's records in either layout. v1: one file per block under files.lots. v2: files.maps names,
 * per block, a "past" file (earlier years, weekly) and a "now" file (this year, daily); their rows are
 * merged per lane, newest first, and cut to per_lane, and their totals added.
 */
type Read = <T>(path: string) => Promise<T>;
async function lotOf(
  files: { index: string; lots?: string; maps?: string },
  bbl: string,
  perLane: number,
  read: Read = pubJson,
): Promise<Lot | undefined> {
  const block = bbl.slice(0, 6);
  if (files.lots) return (await read<BlockFile>(`${files.lots}${block}.json`).catch(() => ({}) as BlockFile))[bbl];
  if (!files.maps) return undefined;
  const map = await read<Record<string, { past?: string; now?: string }>>(
    `${files.maps}${bbl.slice(0, 4)}.json`,
  ).catch(() => ({}) as Record<string, { past?: string; now?: string }>);
  const paths = [map[block]?.past, map[block]?.now].filter((x): x is string => !!x);
  const parts = (await Promise.all(paths.map((p) => read<BlockFile>(p).catch(() => ({}) as BlockFile))))
    .map((f) => f[bbl])
    .filter((x): x is Lot => !!x);
  return parts.length ? mergeLots(parts, perLane) : undefined;
}

/** Merge a lot's layers: rows concatenated newest first (date, then id), cut to perLane; totals added. */
export function mergeLots(parts: readonly Lot[], perLane: number): Lot {
  const out: Lot = { records: {}, total: {} };
  for (const p of parts) {
    for (const [k, rows] of Object.entries(p.records)) (out.records[k] ??= []).push(...rows);
    for (const [k, n] of Object.entries(p.total)) out.total[k] = (out.total[k] ?? 0) + n;
  }
  for (const k of Object.keys(out.records))
    out.records[k] = out.records[k]!.sort((a, b) =>
      a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : (a[1] ?? "") < (b[1] ?? "") ? -1 : (a[1] ?? "") > (b[1] ?? "") ? 1 : 0,
    ).slice(0, perLane);
  return out;
}

/** One lane's records at a lot, newest first; class C only for "hpdviol:C". Undefined when not published. */
export async function laneRecords(bbl: string, lane: string): Promise<LaneRecords | undefined> {
  const [key, cls] = lane.split(":") as [string, string | undefined];
  if (!RECORD_LANES.has(key) || !/^\d{10}$/.test(bbl)) return undefined;
  const root = await pubJson<{ datasets?: Record<string, { manifest: string }> }>("manifest.json");
  const entry = root.datasets?.lotrecords;
  if (!entry) return undefined;
  const m = await pubJson<{ files?: { index?: string; lots?: string; maps?: string } }>(entry.manifest);
  if (!m.files?.index || !(m.files.lots || m.files.maps)) return undefined;
  const index = await pubJson<{ from: string; per_lane?: number }>(m.files.index);
  const lot = await lotOf({ index: m.files.index, lots: m.files.lots, maps: m.files.maps }, bbl, index.per_lane ?? 50);
  let rows = (lot?.records[key] ?? []).map(recordOf);
  if (cls) rows = rows.filter((r) => r.type === cls);
  return { rows, total: cls ? rows.length : (lot?.total[key] ?? rows.length), from: index.from };
}

/**
 * Every lane's records at a lot, newest first, read with `read` (the server passes its own reader).
 * Undefined when the set is not published or the lot has none.
 */
export async function lotRecordsWith(read: Read, bbl: string): Promise<Record<string, LotRecord[]> | undefined> {
  if (!/^\d{10}$/.test(bbl)) return undefined;
  const root = await read<{ datasets?: Record<string, { manifest: string }> }>("manifest.json");
  const entry = root.datasets?.lotrecords;
  if (!entry) return undefined;
  const m = await read<{ files?: { index?: string; lots?: string; maps?: string } }>(entry.manifest);
  if (!m.files?.index || !(m.files.lots || m.files.maps)) return undefined;
  const index = await read<{ per_lane?: number }>(m.files.index);
  const lot = await lotOf({ index: m.files.index, lots: m.files.lots, maps: m.files.maps }, bbl, index.per_lane ?? 50, read);
  return lot ? Object.fromEntries(Object.entries(lot.records).map(([k, rows]) => [k, rows.map(recordOf)])) : undefined;
}
