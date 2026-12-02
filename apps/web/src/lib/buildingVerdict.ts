// "Is 1 Stuyvesant Oval a good building to rent in?" (QA-74): a plain verdict first, then the evidence.
// Each tenant-facing record (housing-code violations and complaints, housing court, bedbugs,
// evictions) over the last three years, per 100 homes, against the other homes on the tax block over
// the same years. A record counts against the building only when it is clearly worse than its
// neighbors (half again their rate) and not a stray one or two. Pure: the panel loads the block file.
import type { Lot } from "@bludhaven/schema/building";
import { m } from "../paraglide/messages.js";
import { andList } from "./andList";
import { laneYears } from "./lotLane";

// Bedbugs read the apartments owners reported infested ("bedbug.units"), not the filings: every
// building with three or more homes files once a year, infested or not.
export const VERDICT_LANES = ["hpdviol", "hpdcomp", "litig", "bedbug.units", "evict"] as const;
export type VerdictLane = (typeof VERDICT_LANES)[number];
/** Fewer records than this at one building is noise, whatever its neighbors had. */
export const MIN_RECORDS = 3;
/** Fewer homes than this on the rest of the block is too few neighbors to compare with. */
export const MIN_BLOCK_HOMES = 20;
/** "Clearly" worse or better: half again the block's rate, or two thirds of it. */
const RATIO = 1.5;

export type Side = "worse" | "better" | "same" | "unknown";
export interface LaneRead {
  lane: VerdictLane;
  n: number;
  per100: number | null;
  block100: number | null;
  side: Side;
  byYear: number[];
  blockByYear: number[];
  /** What the building is compared with: its tax block, or buildings its size in its borough (QA-126). */
  vs: "block" | "peers";
  /** The homes the comparison counts: the rest of the block's, or the peers'. */
  cmpHomes: number;
}
export type Call = "yes" | "mixed" | "no" | "thin";
export interface Verdict {
  call: Call;
  address: string | null;
  units: number | null;
  years: number[];
  lanes: LaneRead[];
  blockHomes: number;
  blockLots: number;
  /** Set when a lane was read against buildings its size: "Manhattan buildings with 100 or more homes". */
  peers?: string;
}

/** The buildings pipeline's peers file (files.peers): each borough and size band's lots, homes and lane counts by year. */
export interface PeerFile {
  v: number;
  years: number[];
  bands: number[];
  rows: Record<string, { lots: number; homes: number; n: Record<string, number[]> }>;
}
/** Fewer peers than this and the comparison isn't made. */
export const MIN_PEER_LOTS = 20;
/** The borough as the peer group's words name it ("Bronx buildings", "edificios del Bronx"), by the BBL's first digit. */
const BORO: (() => string)[] = [
  () => m.tpl_building_boro_city(),
  () => m.tpl_building_boro_1(),
  () => m.tpl_building_boro_2(),
  () => m.tpl_building_boro_3(),
  () => m.tpl_building_boro_4(),
  () => m.tpl_building_boro_5(),
];

/** The building's size band in its borough, in words and as the file's key. */
export function peerGroup(file: PeerFile, bbl: string, units: number) {
  let i = -1;
  for (let j = 0; j < file.bands.length; j++) if (units >= file.bands[j]!) i = j;
  if (i < 0) return undefined;
  const lo = file.bands[i]!, hi = file.bands[i + 1];
  const boro = (BORO[Number(bbl[0])] ?? BORO[0]!)();
  const words = hi == null ? m.tpl_building_peers_open({ boro, lo }) : m.tpl_building_peers_band({ boro, lo, hi: hi - 1 });
  return { key: `${bbl[0]}:${lo}`, words };
}

/** The peers' count by year (the building's own taken out) and their homes, for one lane over `years`. */
export function peerYears(file: PeerFile, bbl: string, units: number, lane: string, years: number[], own: number[]) {
  const g = peerGroup(file, bbl, units);
  const r = g && file.rows[g.key];
  if (!g || !r || r.lots - 1 < MIN_PEER_LOTS) return undefined;
  const homes = r.homes - units;
  if (homes <= 0) return undefined;
  const n = years.map((y, i) => {
    const j = file.years.indexOf(y);
    return j < 0 ? NaN : Math.max(0, (r.n[lane]?.[j] ?? 0) - (own[i] ?? 0));
  });
  return n.some((x) => Number.isNaN(x)) ? undefined : { n, homes, lots: r.lots - 1, words: g.words };
}

export function readLane(
  lots: Record<string, Lot>,
  bbl: string,
  lane: VerdictLane,
  from: number,
  to: number,
  peers?: PeerFile | null,
): LaneRead | undefined {
  const y = laneYears(lots, bbl, lane, from, to);
  if (!y) return undefined;
  const per100 = y.units && y.units > 0 ? (y.total * 100) / y.units : null;
  // Too few homes on the rest of the block (one big complex on its own block): buildings its size instead.
  const p = y.blockUnits < MIN_BLOCK_HOMES && peers && y.units ? peerYears(peers, bbl, y.units, lane, y.years, y.here) : undefined;
  const vs = p ? "peers" : "block";
  const blockByYear = p ? p.n : y.block;
  const blockN = blockByYear.reduce((a, b) => a + b, 0);
  const block100 = p ? (blockN * 100) / p.homes : y.blockUnits >= MIN_BLOCK_HOMES ? (blockN * 100) / y.blockUnits : null;
  let side: Side = "unknown";
  if (per100 != null && block100 != null) {
    if (y.total >= MIN_RECORDS && per100 >= Math.max(block100 * RATIO, block100 + 1e-9)) side = "worse";
    else if (per100 <= block100 / RATIO && block100 > 0) side = "better";
    else side = "same";
  }
  return { lane, n: y.total, per100, block100, side, byYear: y.here, blockByYear, vs, cmpHomes: p ? p.homes : y.blockUnits };
}

/** Each lane read, and the call: no lane clearly worse is "yes", one is "mixed", two or more "no". */
export function verdictOf(
  lots: Record<string, Lot>,
  bbl: string,
  from: number,
  to: number,
  peers?: PeerFile | null,
): Verdict | undefined {
  const me = lots[bbl];
  if (!me) return undefined;
  const lanes = VERDICT_LANES.map((l) => readLane(lots, bbl, l, from, to, peers)).filter((x): x is LaneRead => !!x);
  const peerWords = lanes.some((l) => l.vs === "peers") && me.u && peers ? peerGroup(peers, bbl, me.u)?.words : undefined;
  const base = laneYears(lots, bbl, "hpdviol", from, to)!;
  const worse = lanes.filter((l) => l.side === "worse").length;
  const known = lanes.filter((l) => l.side !== "unknown").length;
  const call: Call = !me.u || known < 3 ? "thin" : worse === 0 ? "yes" : worse === 1 ? "mixed" : "no";
  return {
    call,
    address: me.a ?? null,
    units: me.u ?? null,
    years: base.years,
    lanes,
    blockHomes: base.blockUnits,
    blockLots: base.blockLots,
    ...(peerWords ? { peers: peerWords } : {}),
  };
}

export const VERDICT_WORDS: Record<Call, string> = {
  get yes() { return m.tpl_building_call_yes(); },
  get mixed() { return m.tpl_building_call_mixed(); },
  get no() { return m.tpl_building_call_no(); },
  get thin() { return m.tpl_building_call_thin(); },
};
export const LANE_WORDS: Record<VerdictLane, string> = {
  get hpdviol() { return m.tpl_building_lane_hpdviol(); },
  get hpdcomp() { return m.tpl_building_lane_hpdcomp(); },
  get litig() { return m.tpl_building_lane_litig(); },
  get "bedbug.units"() { return m.tpl_building_lane_bedbugs(); },
  get evict() { return m.tpl_building_lane_evict(); },
};

const list = andList;

/** The reasons, in one sentence after the call: what was worse, then what was none or fewer. */
export function reasons(v: Verdict): string {
  if (v.call === "thin") return v.units ? m.tpl_building_thin_few() : m.tpl_building_thin_no_homes();
  // Against its block, or against buildings its size when the block is only this one (QA-126).
  const by = { vs: v.peers ? "peers" : "block", peers: v.peers ?? "" };
  const span = m.tpl_building_span({ from: v.years[0]!, to: v.years.at(-1)! });
  const none = v.lanes.filter((l) => l.n === 0 && l.side !== "unknown").map((l) => m.tpl_building_none({ lane: LANE_WORDS[l.lane] }));
  const fewer = v.lanes.filter((l) => l.n > 0 && l.side === "better").map((l) => LANE_WORDS[l.lane]);
  const good = [...none, ...(fewer.length ? [m.tpl_building_fewer({ ...by, lanes: list(fewer) })] : [])];
  const worse = v.lanes.filter((l) => l.side === "worse").map((l) => LANE_WORDS[l.lane]);
  if (!worse.length)
    return good.length ? m.tpl_building_good({ ...by, good: list(good), span }) : m.tpl_building_same({ ...by, span });
  return good.length
    ? m.tpl_building_worse_though({ ...by, worse: list(worse), span, good: list(good) })
    : m.tpl_building_worse({ ...by, worse: list(worse), span });
}

/** A row's comparison in words: "about 3 times its block, per home", never only a rate. */
export function versusWords(l: LaneRead): string {
  const vs = l.vs;
  if (l.side === "unknown") return l.per100 == null ? m.tpl_building_row_no_homes() : m.tpl_building_row_few();
  if (l.side === "worse")
    return !l.block100
      ? m.tpl_building_row_they_none({ vs })
      : l.per100! / l.block100 >= 1.95
        ? m.tpl_building_row_times({ vs, times: Math.round(l.per100! / l.block100) })
        : m.tpl_building_row_more({ vs, pct: Math.round((l.per100! / l.block100 - 1) * 100) });
  if (l.side === "better") return l.n === 0 ? m.tpl_building_row_none_they_some({ vs }) : m.tpl_building_row_fewer({ vs });
  return l.n === 0 ? m.tpl_building_row_none_both({ vs }) : m.tpl_building_row_same({ vs });
}
