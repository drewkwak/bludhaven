// The landlords index: every owner network (ADR 0013) with its housing-code record over the last
// 36 months, summed from the building files, so Ask can answer "worst landlords in NYC" and "does
// this landlord have a lot of violations?" against every other landlord of a similar size.
// Derived only from published files (owners lot shards and building block files).
//
//   files.top    measure -> the 100 networks with the highest rate per 100 homes (MIN_HOMES or more)
//   files.boros  <borough digit>.json: { top } as files.top, over each network's lots in that borough
//                alone ("worst landlords in the Bronx" counts their Bronx homes and records)
//   files.stats  <2 hex>.json: network id -> [homes, lots, ...counts in MEASURES order]
//   files.dist   measure -> quantiles 0..100 of the rate among networks with MIN_HOMES or more
//   files.worst  <2 hex>.json: network id -> its worst building on HPD violations per home [bbl, address, homes, violations]
//   files.lots   <2 hex>.json: network id -> { bbl: HPD violations over the window }, lots with one or more, for its page
//   files.names  <name key>.json: NameRow[] for every network's name and the organizations it links,
//                filed under the first two letters of each name word (as businesses' names are), so
//                typing "Pinnacle" or "Acme Management" reads one small file and lands on the network
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { blockOf, laneSum, monthIndex, type BlockFile } from "@bludhaven/schema/building";
import type { NetworkFile, NetworkIndex } from "@bludhaven/schema/owners";
import { nameKeys } from "@bludhaven/schema/businesses";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";
import { pool } from "../publish/pool";
import type { Store } from "../publish/store";

/** Building lanes counted, in the order of the stats rows. */
export const LANDLORD_MEASURES = ["hpdviol", "hpdcomp", "litig", "evict", "dobviol", "ecb", "heat"] as const;
type Measure = (typeof LANDLORD_MEASURES)[number];
/** The building lanes each measure sums: heat is HPD's heat complaints under both of its category names. */
const LANES: Record<Measure, string[]> = {
  hpdviol: ["hpdviol"],
  hpdcomp: ["hpdcomp"],
  litig: ["litig"],
  evict: ["evict"],
  dobviol: ["dobviol"],
  ecb: ["ecb"],
  heat: ["hpdcomp:HEAT/HOT WATER", "hpdcomp:HEATING"],
};
/** A lot's count on one measure over the window. */
export const measureSum = (e: Record<string, number[] | undefined>, m: Measure, from: number, to: number) =>
  LANES[m].reduce((n, k) => n + laneSum(e[k], from, to), 0);
/** Networks smaller than this are ranked by nobody: one bad building is not a pattern. */
export const MIN_HOMES = 50;
export const WINDOW_MONTHS = 36;
export const TOP_N = 100;

/** [id, name, lots, homes, count, per 100 homes, 1 when the network is named after its office] */
export type TopRow = [id: string, name: string, lots: number, homes: number, count: number, per100: number, office?: 1];

export { pool } from "../publish/pool";

/** [name as shown, network id, lots, homes, 1 when the name is an organization the network links, not its own]. */
export type NameRow = [name: string, id: string, lots: number, homes: number, org?: 1];

/**
 * The names files: each network under its own name, and under each organization on its lots (a
 * landlord is often searched by one of its LLCs or its management company). An office network's own
 * name is a business address, which names nobody, so only its organizations are filed.
 */
export function nameFiles(nets: Map<string, NetTotals>, orgs: Map<string, string[]>, office: Set<string>) {
  const files = new Map<string, NameRow[]>();
  const put = (row: NameRow) => {
    for (const k of nameKeys(row[0])) {
      const list = files.get(k);
      if (list) list.push(row);
      else files.set(k, [row]);
    }
  };
  for (const [id, t] of nets) {
    if (!office.has(id)) put([t.name, id, t.lots, t.homes]);
    for (const o of orgs.get(id) ?? []) if (o !== t.name) put([o, id, t.lots, t.homes, 1]);
  }
  for (const list of files.values()) list.sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0]));
  return files;
}

export interface NetTotals { name: string; lots: number; homes: number; counts: number[]; worst?: WorstRow; perLot?: Record<string, number> }

/** The network's worst building on HPD violations per home over the window (3 homes or more): [bbl, address, homes, violations]. */
export type WorstRow = [bbl: string, address: string | null, homes: number, n: number];
/** Smaller lots are never "the worst building": one violation on a two-family is not a pattern. */
export const WORST_MIN_HOMES = 3;

/** Is `b` worse than `a` (rate first, then count)? */
export const worse = (a: WorstRow | undefined, b: WorstRow) => !a || b[3] / b[2] > a[3] / a[2] || (b[3] / b[2] === a[3] / a[2] && b[3] > a[3]);

/** Quantiles 0..100 of a sorted array, linear between ranks. */
export function quantiles(sorted: readonly number[]): number[] {
  if (!sorted.length) return [];
  return Array.from({ length: 101 }, (_, p) => {
    const x = (p / 100) * (sorted.length - 1), i = Math.floor(x), f = x - i;
    const v = sorted[i]! + (sorted[Math.min(i + 1, sorted.length - 1)]! - sorted[i]!) * f;
    return Math.round(v * 1000) / 1000;
  });
}

/** A network's totals in one borough, made on first use. */
function boroTotals(byBoro: Map<string, Map<string, NetTotals>>, boro: string, id: string, name: string): NetTotals {
  let m = byBoro.get(boro);
  if (!m) byBoro.set(boro, (m = new Map<string, NetTotals>()));
  let t = m.get(id);
  if (!t) m.set(id, (t = { name, lots: 0, homes: 0, counts: LANDLORD_MEASURES.map(() => 0) }));
  return t;
}

/** Adds one lot's homes and counts to a network's totals. */
function addLot(t: NetTotals, homes: number, counts: number[]) {
  t.homes += homes;
  t.counts = t.counts.map((n, i) => n + (counts[i] ?? 0));
}

/** One lot into its network's totals, citywide and in its borough, with its HPD violations for the network's page. */
function tallyLot([t, b]: [city: NetTotals, boro: NetTotals], bbl: string, lot: BlockFile["lots"][string] | undefined, { from, to }: { from: number; to: number }) {
  t.lots++;
  b.lots++;
  if (!lot) return;
  const counts = LANDLORD_MEASURES.map((m) => measureSum(lot.e, m, from, to));
  addLot(t, lot.u ?? 0, counts);
  addLot(b, lot.u ?? 0, counts);
  const n = laneSum(lot.e.hpdviol, from, to), u = lot.u ?? 0;
  if (n > 0) (t.perLot ??= {})[bbl] = n;
  if (n > 0 && u >= WORST_MIN_HOMES) {
    const row: WorstRow = [bbl, lot.a ?? null, u, n];
    if (worse(t.worst, row)) t.worst = row;
  }
}

/** Top lists and distributions from per-network totals. */
export function rankNetworks(nets: Map<string, NetTotals>) {
  const big = [...nets].filter(([, t]) => t.homes >= MIN_HOMES);
  const top: Record<string, TopRow[]> = {}, dist: Record<string, number[]> = {};
  LANDLORD_MEASURES.forEach((m, i) => {
    const rows = big.map(([id, t]): TopRow => [id, t.name, t.lots, t.homes, t.counts[i]!, Math.round((t.counts[i]! / t.homes) * 10000) / 100]);
    dist[m] = quantiles(rows.map((r) => r[5]).sort((a, b) => a - b));
    top[m] = rows.filter((r) => r[4] > 0).sort((a, b) => b[5] - a[5] || b[4] - a[4]).slice(0, TOP_N);
  });
  return { top, dist, ranked: big.length };
}

export async function buildLandlords(store: Store = openStore(), now = new Date()) {
  const json = async <T>(p: string) => { const b = await store.get(PUB + p); return b ? (JSON.parse(new TextDecoder().decode(b)) as T) : undefined; };
  const root = decodeRoot(await json("manifest.json"));
  if (!root.datasets.owners || !root.datasets.buildings) return log("landlords: needs the owners and buildings datasets");
  const owners = decodeDataset(await json(root.datasets.owners.manifest));
  const buildings = decodeDataset(await json(root.datasets.buildings.manifest));
  const lotShards = owners.files?.lots, blocks = buildings.files?.lots;
  if (!lotShards || !blocks) return log("landlords: owners or buildings files missing");

  // Every lot in a network, by tax block: the shards are the borough and first three block digits.
  const byBlock = new Map<string, [bbl: string, net: string][]>();
  const nets = new Map<string, NetTotals>();
  const shardIds = Array.from({ length: 5000 }, (_, i) => `${Math.floor(i / 1000) + 1}${String(i % 1000).padStart(3, "0")}`);
  const shardFiles = await pool(shardIds, (sh) => json<NetworkIndex>(`${lotShards}${sh}.json`));
  for (const idx of shardFiles)
    for (const [bbl, [id, name]] of Object.entries(idx ?? {})) {
      (byBlock.get(blockOf(bbl)) ?? byBlock.set(blockOf(bbl), []).get(blockOf(bbl))!).push([bbl, id]);
      if (!nets.has(id)) nets.set(id, { name, lots: 0, homes: 0, counts: LANDLORD_MEASURES.map(() => 0) });
    }
  const byBoro = new Map<string, Map<string, NetTotals>>();
  // The window ends with the last full month: a month two days old would make "to Dec" overstate it.
  const to = monthIndex(now.getFullYear(), now.getMonth() + 1) - 1, from = to - WINDOW_MONTHS + 1;
  // Each block file is read, summed and dropped, so memory stays flat.
  await pool([...byBlock], async ([block, lots]) => {
    const f = await json<BlockFile>(`${blocks}${block}.json`);
    for (const [bbl, id] of lots) {
      const t = nets.get(id)!;
      tallyLot([t, boroTotals(byBoro, bbl[0] ?? "", id, t.name)], bbl, f?.lots[bbl], { from, to });
    }
  });
  const { top, dist, ranked } = rankNetworks(nets);
  const boroTop = new Map([...byBoro].map(([b, m]) => [b, rankNetworks(m).top]));
  // Name a network the way its page does: an office network by its address.
  const tops = [top, ...boroTop.values()];
  const ids = [...new Set(tops.flatMap((x) => Object.values(x).flat().map((r) => r[0])))];
  const office = new Set((await pool(ids, async (id) => ((await json<{ office?: boolean }>(`${owners.files!.networks}${id}.json`))?.office ? id : null))).filter(Boolean));
  for (const x of tops) for (const rows of Object.values(x)) for (const r of rows) if (office.has(r[0])) r[6] = 1;
  // Every organization of a network of two or more lots, from its own file, and whether an office names it.
  const networksDir = owners.files.networks ?? "";
  const multi = [...nets].filter(([, t]) => t.lots >= 2).map(([id]) => id);
  const orgs = new Map<string, string[]>();
  const offices = new Set<string>();
  await pool(multi, async (id) => {
    const f = await json<Pick<NetworkFile, "orgs" | "office">>(`${networksDir}${id}.json`);
    if (f?.office === true) offices.add(id);
    if (f !== undefined && f.orgs.length > 0) orgs.set(id, f.orgs.map(([o]) => o));
  });
  const base = `landlords/v-${now.toISOString().slice(0, 10)}-${Date.now().toString(36)}/`;
  const names = nameFiles(nets, orgs, offices);
  await pool([...names], ([k, rows]) => store.put(`${PUB}${base}names/${k}.json`, JSON.stringify(rows), "application/json"));
  const shards = new Map<string, Record<string, number[]>>();
  for (const [id, t] of nets) (shards.get(id.slice(0, 2)) ?? shards.set(id.slice(0, 2), {}).get(id.slice(0, 2))!)[id] = [t.homes, t.lots, ...t.counts];
  for (const [sh, rows] of shards) await store.put(`${PUB}${base}stats/${sh}.json`, JSON.stringify(rows), "application/json");
  const worst = new Map<string, Record<string, WorstRow>>();
  for (const [id, t] of nets) if (t.worst) (worst.get(id.slice(0, 2)) ?? worst.set(id.slice(0, 2), {}).get(id.slice(0, 2))!)[id] = t.worst;
  await pool([...worst], ([sh, rows]) => store.put(`${PUB}${base}worst/${sh}.json`, JSON.stringify(rows), "application/json"));
  const perLot = new Map<string, Record<string, Record<string, number>>>();
  for (const [id, t] of nets) if (t.perLot) (perLot.get(id.slice(0, 2)) ?? perLot.set(id.slice(0, 2), {}).get(id.slice(0, 2))!)[id] = t.perLot;
  await pool([...perLot], ([sh, rows]) => store.put(`${PUB}${base}lots/${sh}.json`, JSON.stringify(rows), "application/json"));
  await store.put(`${PUB}${base}top.json`, JSON.stringify({ v: 1, measures: LANDLORD_MEASURES, min_homes: MIN_HOMES, window_months: WINDOW_MONTHS, from, to, top }), "application/json");
  for (const [b, t] of boroTop) await store.put(`${PUB}${base}boro/${b}.json`, JSON.stringify({ v: 1, top: t }), "application/json");
  await store.put(`${PUB}${base}dist.json`, JSON.stringify({ v: 1, min_homes: MIN_HOMES, dist }), "application/json");
  log(`landlords: ${nets.size.toLocaleString()} networks, ${ranked.toLocaleString()} with ${MIN_HOMES}+ homes ranked, ${names.size} names files`);
  await publishDataset(store, {
    dataset: "landlords",
    refreshed_at: now.toISOString(),
    source_updated_at: {},
    watermark: null,
    inputs: { owners: root.datasets.owners.version, buildings: root.datasets.buildings.version },
    years: {},
    breaks: {},
    cubes: {},
    files: { top: `${base}top.json`, dist: `${base}dist.json`, stats: `${base}stats/`, worst: `${base}worst/`, lots: `${base}lots/`, names: `${base}names/`, boros: `${base}boro/` },
    headline: { networks: nets.size, ranked, measures: [...LANDLORD_MEASURES], min_homes: MIN_HOMES, window_months: WINDOW_MONTHS },
    changes: { kind: "publish", summary: `Landlords ranked: ${ranked.toLocaleString("en-US")} owner networks with ${MIN_HOMES} or more homes, by housing-code record over ${WINDOW_MONTHS} months` },
  } as never);
}
