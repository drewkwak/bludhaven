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
}
export type Call = "yes" | "mixed" | "no" | "thin";
/**
 * Who the building is compared with: the rest of its tax block, or, when the block has too few
 * homes (a complex that is the whole block, like Stuyvesant Town), the blocks around it as well.
 */
export type Scope = "block" | "nearby";
export interface Verdict {
  call: Call;
  address: string | null;
  units: number | null;
  years: number[];
  lanes: LaneRead[];
  blockHomes: number;
  blockLots: number;
  scope: Scope;
}

/** Up to `n` block files on each side of this lot's block, in the same borough (lib's blockOf ids). */
export function nearbyBlocks(bbl: string, n = 3): string[] {
  const boro = bbl[0]!, block = Number(bbl.slice(1, 6));
  const out: string[] = [];
  for (let d = 1; d <= n; d++)
    for (const b of [block - d, block + d]) if (b > 0 && b < 100000) out.push(`${boro}${String(b).padStart(5, "0")}`);
  return out;
}

/** "the rest of its block" or "the buildings around it", as the comparison was made. */
export const theirs = (scope: Scope) => (scope === "nearby" ? "the buildings around it" : "the rest of its block");
const its = (scope: Scope) => (scope === "nearby" ? "nearby buildings" : "its block");

export function readLane(
  lots: Record<string, Lot>,
  bbl: string,
  lane: VerdictLane,
  from: number,
  to: number,
): LaneRead | undefined {
  const y = laneYears(lots, bbl, lane, from, to);
  if (!y) return undefined;
  const blockN = y.block.reduce((a, b) => a + b, 0);
  const per100 = y.units && y.units > 0 ? (y.total * 100) / y.units : null;
  const block100 = y.blockUnits >= MIN_BLOCK_HOMES ? (blockN * 100) / y.blockUnits : null;
  let side: Side = "unknown";
  if (per100 != null && block100 != null) {
    if (y.total >= MIN_RECORDS && per100 >= Math.max(block100 * RATIO, block100 + 1e-9)) side = "worse";
    else if (per100 <= block100 / RATIO && block100 > 0) side = "better";
    else side = "same";
  }
  return { lane, n: y.total, per100, block100, side, byYear: y.here, blockByYear: y.block };
}

/** Each lane read, and the call: no lane clearly worse is "yes", one is "mixed", two or more "no". */
export function verdictOf(lots: Record<string, Lot>, bbl: string, from: number, to: number, scope: Scope = "block"): Verdict | undefined {
  const me = lots[bbl];
  if (!me) return undefined;
  const lanes = VERDICT_LANES.map((l) => readLane(lots, bbl, l, from, to)).filter((x): x is LaneRead => !!x);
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
    scope,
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
  // Each reads after "{address} has".
  if (v.call === "thin") {
    return v.units
      ? "too few homes around it on record to compare it with."
      : "no homes in the city's records, so its records can't be read per home.";
  }
  const them = theirs(v.scope);
  const span = `in ${v.years[0]}–${v.years.at(-1)}`;
  const none = v.lanes.filter((l) => l.n === 0 && l.side !== "unknown").map((l) => `no ${LANE_WORDS[l.lane]}`);
  const fewer = v.lanes.filter((l) => l.n > 0 && l.side === "better").map((l) => LANE_WORDS[l.lane]);
  const good = [...none, ...(fewer.length ? [`fewer ${list(fewer)} per home than ${them}`] : [])];
  const worse = v.lanes.filter((l) => l.side === "worse").map((l) => LANE_WORDS[l.lane]);
  if (!worse.length)
    return good.length
      ? `${list(good)} ${span}, and nothing clearly worse than its neighbors.`
      : `about as many records per home as ${them} ${span}.`;
  return `more ${list(worse)} per home than ${them} ${span}${good.length ? `, though ${list(good)}` : ""}.`;
}

/** A row's comparison in words: "about 3 times its block, per home", never only a rate. */
export function versusWords(l: LaneRead, scope: Scope = "block"): string {
  const b = its(scope);
  if (l.side === "unknown") return l.per100 == null ? "no homes on record to compare" : "too few neighbors to compare";
  if (l.side === "worse")
    return !l.block100
      ? `where ${theirs(scope)} ${scope === "nearby" ? "have" : "has"} none`
      : l.per100! / l.block100 >= 1.95
        ? `about ${Math.round(l.per100! / l.block100)} times ${b}, per home`
        : `about ${Math.round((l.per100! / l.block100 - 1) * 100)}% more than ${b}, per home`;
  if (l.side === "better") return l.n === 0 ? `none, where ${b} ${scope === "nearby" ? "have" : "has"} some` : `fewer than ${b}, per home`;
  return l.n === 0 ? (scope === "nearby" ? "none here or nearby" : "none here or on its block") : `about the same as ${b}, per home`;
}
