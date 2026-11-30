// "Is 1 Stuyvesant Oval a good building to rent in?" (QA-74): a plain verdict first, then the evidence.
// Each tenant-facing record (housing-code violations and complaints, housing court, bedbugs,
// evictions) over the last three years, per 100 homes, against the other homes on the tax block over
// the same years. A record counts against the building only when it is clearly worse than its
// neighbors (half again their rate) and not a stray one or two. Pure: the panel loads the block file.
import type { Lot } from "@bludhaven/schema/building";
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
const BORO = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];

/** The building's size band in its borough, in words and as the file's key. */
export function peerGroup(file: PeerFile, bbl: string, units: number) {
  let i = -1;
  for (let j = 0; j < file.bands.length; j++) if (units >= file.bands[j]!) i = j;
  if (i < 0) return undefined;
  const lo = file.bands[i]!, hi = file.bands[i + 1];
  const size = hi == null ? `${lo} or more homes` : `${lo} to ${hi - 1} homes`;
  return { key: `${bbl[0]}:${lo}`, words: `${BORO[Number(bbl[0])] ?? "city"} buildings with ${size}` };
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
  yes: "Mostly yes",
  mixed: "Mixed",
  no: "Think twice",
  thin: "Hard to say",
};
export const LANE_WORDS: Record<VerdictLane, string> = {
  hpdviol: "housing-code violations",
  hpdcomp: "complaints to the city's housing agency",
  litig: "housing court cases",
  "bedbug.units": "apartments reported with bedbugs",
  evict: "evictions",
};

const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** The reasons, in one sentence after the call: what was worse, then what was none or fewer. */
export function reasons(v: Verdict): string {
  if (v.call === "thin") {
    return v.units
      ? "the rest of its block has too few homes on record to compare it with."
      : "the city's records list no homes on this lot, so its records can't be read per home.";
  }
  // Against its block, or against buildings its size when the block is only this one (QA-126).
  const them = v.peers ? v.peers : "the rest of its block";
  const span = `in ${v.years[0]}–${v.years.at(-1)}`;
  const none = v.lanes.filter((l) => l.n === 0 && l.side !== "unknown").map((l) => `no ${LANE_WORDS[l.lane]}`);
  const fewer = v.lanes.filter((l) => l.n > 0 && l.side === "better").map((l) => LANE_WORDS[l.lane]);
  const good = [...none, ...(fewer.length ? [`fewer ${list(fewer)} per home than ${them}`] : [])];
  const worse = v.lanes.filter((l) => l.side === "worse").map((l) => LANE_WORDS[l.lane]);
  if (!worse.length)
    return good.length
      ? `${list(good)} ${span}, and nothing clearly worse than ${v.peers ? them : "its neighbors"}.`
      : `its records per home are about the same as ${v.peers ? `those of ${them}` : "the rest of its block's"} ${span}.`;
  return `more ${list(worse)} per home than ${them} ${span}${good.length ? `, though ${list(good)}` : ""}.`;
}

/** A row's comparison in words: "about 3 times its block, per home", never only a rate. */
export function versusWords(l: LaneRead): string {
  const them = l.vs === "peers" ? "buildings its size" : "its block";
  if (l.side === "unknown") return l.per100 == null ? "no homes on record to compare" : "too few neighbors to compare";
  if (l.side === "worse")
    return !l.block100
      ? `where ${l.vs === "peers" ? "buildings its size have" : "the rest of its block has"} none`
      : l.per100! / l.block100 >= 1.95
        ? `about ${Math.round(l.per100! / l.block100)} times ${them}, per home`
        : `about ${Math.round((l.per100! / l.block100 - 1) * 100)}% more than ${them}, per home`;
  if (l.side === "better") return l.n === 0 ? `none, where ${them} ${l.vs === "peers" ? "have" : "has"} some` : `fewer than ${them}, per home`;
  return l.n === 0 ? (l.vs === "peers" ? "none here or in buildings its size" : "none here or on its block") : `about the same as ${them}, per home`;
}
