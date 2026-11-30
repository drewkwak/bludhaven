// The home report's headlines (direction A, Nov 30): the few things about one home a person living
// there is least likely to know, each in one plain sentence with a link to the records behind it.
// Every fact the page already has becomes a scored candidate; the page shows the top ones. Pure, so
// the ranking is tested without a page.
//
// Scores are on one scale: what someone should act on now (open hazards, rats this season) above
// what to know before signing (a flood zone, a tower going up next door, stabilized apartments lost)
// above good news and curiosities. A tone says which way the fact cuts for someone living there.
import { CLASS_C_MEANS, STABILIZED_MEANS, taxBreakIs } from "./plain";
import { count } from "@bludhaven/schema/format";
import { laneSum, monthIndex, type Lot } from "@bludhaven/schema/building";
import { lastBedbug, openCounts, rodents, stabilized, youngPeak } from "./card";
import { saleWatch } from "./afterSale";
import { landlordName } from "../owners/words";
import type { Basics } from "./HomeReport";
import type { OpenViolation } from "./openviol";
import type { BuildingView, PlanNear, NetworkRecord } from "./types";
import type { SaleWatch } from "./afterSale";
import { monthOf } from "@bludhaven/schema/building";
import { pickHeadlines, sunHeadline } from "./headlineSun";
import { subwayCandidates } from "./headlineSubway";
import type { SubwayFacts } from "../../lib/subway";
import { betterNearby, type Better, type BetterVs, type NearbyRow } from "./betterNearby";
import { coopClass, prettyAddress } from "./format";
import { partialSale } from "./card";
import type { LotDeeds } from "./life";
export { pickHeadlines, sunHeadline };

// Kept here rather than imported from compare/flood and lib/heatSeason, so the building page's first
// view doesn't pull those modules' chunks (G15). Same rules: FEMA tiers worst first (V 0, A 1, 0.2% 2,
// outside 3); the mildest of DEP's four rainfall scenarios that floods the lot, null when unknown.
const femaRank = (z: string | null) => (z == null ? 3 : z === "0.2%" ? 2 : z.startsWith("V") ? 0 : 1);
const STORMS = ["a limited downpour today", "a moderate downpour today"];
function stormRank(st: (number | null)[] | null): number | null {
  if (!st) return 4;
  for (let i = 0; i < st.length; i++) if (st[i] != null && st[i]! > 0) return i;
  return st.length && st[st.length - 1] != null ? 4 : null;
}
const HEAT_CAT = "hpdcomp:HEAT/HOT WATER";
/**
 * Marshal evictions per 100 homes in three years that few apartment buildings reach. In a citywide sample
 * (6+ homes, Dec 2023 to Nov 2026) 4 in 5 buildings had none, 1 in 10 had 5 or more and 1 in 20 had 10 or more.
 */
const EVICT_MANY = 5;
/** "An" before a number said with a vowel sound: an 8-story, an 11-story, an 18-story, an 80-story. */
export const aOrAn = (n: number) => (/^(8|11|18)(\d{3})*$|^8/.test(String(Math.round(n))) ? "An" : "A");
/**
 * Heat complaints per 100 homes in one winter that read as "a lot". In a citywide sample of apartment
 * buildings (6+ homes, winter 2025-26) the median was 0, a quarter had 10 or more, and about 1 in 6 had 20 or more.
 */
const HEAT_A_LOT = 20;
/** The heat season (October to May) a month falls in, named by its starting year; null in summer. */
const seasonOf = (m: number) => {
  const { year, month } = monthOf(m);
  return month >= 10 ? year : month <= 5 ? year - 1 : null;
};
/** Heat complaints in one heat season. Packed is [month, n, month, n, ...]. */
function seasonCount(packed: readonly number[], season: number, last: number) {
  let n = 0;
  for (let i = 0; i < packed.length; i += 2)
    if (packed[i]! <= last && seasonOf(packed[i]!) === season) n += packed[i + 1]!;
  return n;
}

/**
 * What kind of place the lot is, from PLUTO's owner and building class: the report's wording and
 * which facts apply depend on it (accuracy audit, Nov 30). NYCHA's repairs go through NYCHA, not
 * HPD; a co-op or condo has owners, not one landlord; a lot with no homes has no home to report on.
 */
export type HousingKind = "none" | "public" | "coop" | "condo" | "rental";
const USE: Record<string, string> = {
  E: "a warehouse",
  F: "a factory",
  G: "a garage",
  H: "a hotel",
  I: "a hospital or health building",
  J: "a theater",
  K: "a store building",
  L: "a loft building",
  M: "a religious building",
  N: "an institution",
  O: "an office building",
  P: "a place of assembly or culture",
  Q: "a park or sports site",
  T: "a transport site",
  U: "a utility site",
  V: "a vacant lot",
  W: "a school or college",
  Y: "a government building",
  Z: "a special-use lot",
};
export function housingKind(lot: Pick<Lot, "o" | "c" | "u">): HousingKind {
  if (/HOUSING AUTHORITY|^NYCHA\b/i.test(lot.o ?? "")) return "public";
  const c = (lot.c ?? "").toUpperCase();
  if (!(lot.u ?? 0) || USE[c[0] ?? ""] || /^R[5-8BGHKPSTW]/.test(c)) return "none";
  if (coopClass(c)) return "coop";
  if (/^R[0-49DM]/.test(c)) return "condo";
  return "rental";
}
/** HPD violations in two years that mark a NYCHA lot as privately managed. */
const PACT_HPD = 3;
/**
 * A NYCHA-owned lot where HPD writes violations: HPD doesn't inspect NYCHA-run buildings, so this is
 * one handed to a private manager (PACT/RAD), where HPD enforces the housing code (spot-check, Nov 30:
 * about a quarter of NYCHA's lots).
 */
export const privatelyRun = (lot: Pick<Lot, "e">, end: number) => laneSum(lot.e.hpdviol, end - 23, end) >= PACT_HPD;
/** Who answers for repairs, as the report's sentences say it. */
const ownerWord = (k: HousingKind) => (k === "public" ? "NYCHA" : k === "coop" || k === "condo" ? "the owner" : "the landlord");
/** An open record this many years old is a record nobody closed, not news. */
export const OLD_RECORD_YEARS = 10;
/** A stabilized count from a tax bill older than this isn't the building today. */
export const STAB_STALE_YEARS = 5;
/** A condo with fewer than this share of its homes ever sold on their own is rented out by an owner. */
const CONDO_SOLD_SHARE = 0.25;
/** A deed at or under this is a nominal transfer, not a sale (lotdeeds NOMINAL): "sold for $0" (spot-check, Nov 30). */
const NOMINAL_DEED = 1000;
/** A whole-building sale this recent is a headline. */
const WHOLE_SALE_YEARS = 10;
/** A buyer is a "new owner" for this long after the sale. */
const NEW_OWNER_YEARS = 3;
/** "$870 million", "$4.1 million", "$650,000". */
const usdWords = (v: number) =>
  v >= 1e9 ? `$${+(v / 1e9).toFixed(2)} billion` : v >= 1e6 ? `$${+(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)} million` : `$${count(Math.round(v))}`;

export type Tone = "worse" | "typical" | "better";

export interface Headline {
  key: string;
  tone: Tone;
  /** A short tag above the sentence: "right now", "flood", "sun". */
  tag: string;
  title: string;
  body: string;
  /** Where the records behind it are: a lane on this page, a section, or another page. */
  href: string;
  go: string;
  score: number;
  /** Subway lines the headline is about, drawn as route bullets beside its tag (ADR 0033). */
  routes?: string[];
}

/** What the home report knows about one lot. Everything but the lot is optional: a build without a set leaves its headline out. */
export interface HomeFacts {
  bbl: string;
  lot: Lot;
  /** Last month with data (months since 2000-01). */
  end: number;
  open?: { all: number; c: number } | null;
  worst?: OpenViolation[] | null;
  /** Rat inspections over the last 36 months. */
  rat?: { n: number; rats: number; lastRats: number | null } | null;
  bed?: { m: number; units: number } | null;
  stab?: {
    first: { year: number; units: number };
    last: { year: number; units: number };
    peak: { year: number; units: number };
  } | null;
  planned?: PlanNear | null;
  sale?: SaleWatch | null;
  /** sandy: true when the lot's point was inside Sandy's surge, "part" when only some of its buildings were. */
  flood?: { fema: string | null; storm: (number | null)[] | null; sandy?: boolean | "part" | null } | null;
  school?: { name: string; ela?: [number, number | null]; math?: [number, number | null] } | null;
  station?: { name: string; routes: string; m: number } | null;
  network?: { n: number; units: number; record?: NetworkRecord | null } | null;
  /** Direct sun on the shortest day, once the 3D worker has it: top and ground floor hours, and hours the sun is up. */
  sun?: { top: number; ground: number; up: number } | null;
  /** The building's standing with the city (the lotstatus set): one sparse object per lot. */
  status?: LotStatus | null;
  /** The subway from this address (subway set). */
  subway?: SubwayFacts | null;
  /** Deeds from the city's property records (lotdeeds): whole-building sales, and a condo's unit sales. */
  deeds?: LotDeeds | null;
}

/** One lot's facts from the lotstatus set, as the pipeline writes them; every field may be missing. */
export interface LotStatus {
  energy?: { year?: string; score?: number | null; grade?: string | null; type?: string | null; shared?: number };
  landmark?: { landmark?: string | null; district?: string | null; built?: string | null; style?: string | null };
  /** What people call a residential complex (Stuyvesant Town), from the city's CommonPlace file. */
  named?: { name?: string | null };
  /** A housing complex's name from its energy benchmarking filings (Lefrak City), where CommonPlace has none. */
  complex?: { name?: string | null };
  vacate?: {
    open?: number;
    open_units?: number;
    orders?: [string | null, string | null, string | null, number | null, string | null][];
    total?: number;
  };
  /** DOB's live shed permits: since is the first permit of the oldest shed still up. */
  shed?: { since?: string | null; jobs?: number; expires?: string | null };
  facade?: { cycle?: number | null; filed?: string | null; status?: string | null; prior?: string | null };
  boiler?: { boilers?: number; latest?: string | null; defects?: number };
  aep?: { start?: string | null; status?: string | null; end?: string | null };
  ucp?: { issued?: string | null; status?: string | null };
  heat?: { start?: string | null; status?: string | null; end?: string | null };
  watch?: { deed?: string | null; price?: number | null; cap_rate?: number | null; boro_cap_rate?: number | null };
  conh?: { added?: string | null };
  lead?: { class?: string | null; lines?: number };
  /** DOF's J-51 and 421-a exemptions: [program, code, label, first year, last year, units] and the last benefit year. */
  taxbreak?: { year?: number; programs?: [string, string, string, number | null, number | null, number | null][]; ends?: number | null };
  trees?: { trees?: number; good?: number; fair?: number; poor?: number; dead?: number; species?: string | null; widest?: number | null };
  /** HPD's yearly registration: the latest end date on the lot. */
  reg?: { end?: string | null };
}

const MON = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const when = (m: number, end: number) => {
  const x = monthOf(m);
  if (m === end) return "this month";
  if (end - m === 1) return "last month";
  return `in ${MON[x.month - 1]} ${x.year}`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
/** Walking minutes at 80 m a minute, straight-line distance stretched by a quarter for streets. */
export const walkMin = (m: number) => Math.max(1, Math.round((m * 1.25) / 80));

/** Ordered sentence words for HPD's order text: what the violation is about, for the headline. */
function hazardTopic(
  worst: OpenViolation[] | null | undefined,
): "hot water" | "heat" | "fire" | "lead" | "mold" | null {
  const c = (worst ?? []).filter((w) => w.cls === "C").map((w) => w.text.toLowerCase());
  if (c.some((t) => /hot water/.test(t))) return "hot water";
  if (c.some((t) => /\bheat|heating/.test(t))) return "heat";
  if (c.some((t) => /lead/.test(t))) return "lead";
  if (c.some((t) => /mold/.test(t))) return "mold";
  if (c.some((t) => /fire|smoke detector|carbon monoxide/.test(t))) return "fire";
  return null;
}

const TOPIC = {
  "hot water": "no hot water",
  heat: "no heat",
  fire: "a fire safety hazard",
  lead: "lead paint",
  mold: "mold",
} as const;

/** "January 2026" from an ISO day. */
const monthYear = (d: string) => `${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
/** Whole years from an ISO day to the month with data. */
const yearsTo = (d: string, end: number) => {
  const e = monthOf(end);
  return (e.year * 12 + e.month - (Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)))) / 12;
};
/** NYC Open Data ids for the city records behind the status headlines. */
const SRC = {
  vacate: "tb8q-a3ar",
  shed: "w9ak-ipjd",
  facade: "xubg-57si",
  boiler: "52dp-yji6",
  aep: "hcir-3275",
  ucp: "xpbf-ithr",
  heat: "h4mf-f24e",
  watch: "adax-9mit",
  conh: "bzxi-2tsw",
  lead: "jqfp-uff7",
  landmark: "gpmc-yuvp",
  taxbreak: "muvi-b6kx",
  trees: "uvpi-gqnh",
  reg: "tesw-yqqr",
} as const;
const src = (k: keyof typeof SRC) => `https://data.cityofnewyork.us/d/${SRC[k]}`;
/**
 * Years a registration may be past its end before it is news: every registration ends on September 1
 * and many are renewed weeks late, so only one still lapsed half a year on is said (spot-check, Nov 30).
 */
const REG_GRACE_YEARS = 0.5;
/** Years after leaving HPD's worst-buildings program that it still makes a headline. */
const AEP_RECENT_YEARS = 5;
/** Open class C violations per 100 homes at which they lead the report, and the building size below which any do. */
const HAZARD_DENSE = 2;
const HAZARD_SMALL = 50;
/** A city program still running: no discharge date and no closed wording. */
const running = (p: { status?: string | null; end?: string | null } | undefined) =>
  !!p && !p.end && !/discharg|closed|rescind|complete|inactive|removed/i.test(p.status ?? "");

/** Headlines from the building's standing with the city, only where a renter would care: orders, programs, an unsafe facade, lead pipes, a years-old shed, a landmark. Routine inspections and energy grades stay out. */
export function statusCandidates(st: LotStatus, end: number, homes = 0, kind: HousingKind = "rental"): Headline[] {
  const out: Headline[] = [];
  const now = monthOf(end).year;
  const owned = kind === "coop" || kind === "condo";
  // A tax break that keeps the rentals stabilized: news when it is ending, good news while it runs.
  const tb = st.taxbreak;
  if (tb?.ends && homes >= 6 && tb.ends >= now - 1 && kind !== "public") {
    const prog = tb.programs?.find((p) => p[4] === tb.ends)?.[0] ?? tb.programs?.[0]?.[0] ?? "tax";
    const name = prog === "tax" ? "tax break" : `${prog} tax break`;
    if (tb.ends <= now + 2)
      out.push({
        key: "taxbreak-end",
        tone: "worse",
        tag: "rent",
        title: tb.ends < now ? `The building's ${name} ran out in ${tb.ends}.` : `The building's ${name} runs out in ${tb.ends}.`,
        body: `${taxBreakIs(prog)}Rentals stay stabilized until it ends, then may not. Check your lease rider.`,
        href: src("taxbreak"),
        go: "See the tax break records",
        score: 79,
      });
    else
      out.push({
        key: "taxbreak",
        tone: "better",
        tag: "rent",
        title: owned
          ? `A ${name} runs here until ${tb.ends}; rentals it covers must stay rent-stabilized while it does.`
          : `A ${name} runs here until ${tb.ends}, and the rentals must stay rent-stabilized while it does.`,
        body: `${taxBreakIs(prog)}In exchange, rents are stabilized. Your lease should have a rider.`,
        href: src("taxbreak"),
        go: "See the tax break records",
        score: 58,
      });
  }
  // A rental whose landlord let its HPD registration lapse: it can't evict for unpaid rent until it registers.
  const regEnd = st.reg?.end;
  if (regEnd && homes >= 3 && kind === "rental" && yearsTo(regEnd, end) >= REG_GRACE_YEARS)
    out.push({
      key: "reg",
      tone: "worse",
      tag: "landlord",
      title: `The landlord's registration with the city ran out in ${monthYear(regEnd)}.`,
      body: "Owners of 3+ homes must register yearly. Until they do, they can't evict a tenant for unpaid rent.",
      href: src("reg"),
      go: "See the registrations",
      score: 62,
    });
  // Street trees (the 2015 census) are no headline: on 6 of 10 phone reports they filled a slot with
  // something nobody needed (home report audit, Nov 30). They stay in the lot's facts.
  const v = st.vacate;
  // An order with no rescind date from over ten years ago is one HPD never closed (Stuy Town's 2015
  // order), not one in force.
  const listed = (v?.orders ?? []).filter((o) => !o[4] && o[0]);
  const open = listed.filter((o) => yearsTo(o[0]!, end) <= OLD_RECORD_YEARS);
  if (v?.open && open.length) {
    const [day, type, reason] = open[0]!;
    const why = reason ? ` after ${reason.toLowerCase()}` : "";
    const nOpen = open.length === listed.length ? v.open : open.length;
    const units = open.length === listed.length ? (v.open_units ?? 0) : open.reduce((a, o) => a + (o[3] ?? 0), 0);
    // In a big complex a few vacated apartments are someone else's problem; in a small building it's the building.
    const few = homes >= 20 && units > 0 && units <= homes * 0.05;
    out.push({
      key: "vacate",
      tone: "worse",
      tag: few ? "vacate orders" : "right now",
      title: few
        ? `${units === 1 ? "An apartment here is" : `${count(units)} apartments here are`} under an order to vacate, the latest${why} in ${monthYear(day!)}.`
        : nOpen === 1
          ? `An order to vacate${why} is still in force here, from ${monthYear(day!)}.`
          : `${count(nOpen)} orders to vacate are in force here, the latest${why} in ${monthYear(day!)}.`,
      body: `The city ordered ${units ? plural(units, "home") : `${(type ?? "part").toLowerCase()} of the building`} emptied as unsafe to live in, and shows no date the ${nOpen === 1 ? "order was" : "orders were"} lifted. ${count(v.total ?? v.open)} on record in all.`,
      href: src("vacate"),
      go: "See the city's vacate orders",
      score: few ? 66 : 90 + Math.min(nOpen, 5),
    });
  }
  // Let out of the program in the last few years: still a recent mark against how it's kept.
  const aepEnd = st.aep?.end;
  if (st.aep?.start && !running(st.aep) && aepEnd && yearsTo(aepEnd, end) <= AEP_RECENT_YEARS) {
    out.push({
      key: "aep",
      tone: "worse",
      tag: "worst buildings",
      title: `The city had this building in its program for the worst-kept buildings until ${monthYear(aepEnd)}.`,
      body: `The city's housing agency (HPD) listed it for serious violations in ${monthYear(st.aep.start)}, then released it. Check repairs held.`,
      href: src("aep"),
      go: "See the program list",
      score: 70,
    });
  }
  if (running(st.aep) && st.aep!.start) {
    out.push({
      key: "aep",
      tone: "worse",
      tag: "worst buildings",
      title: `The city put this building in its program for the worst-kept buildings in ${monthYear(st.aep!.start)}.`,
      body: "The city's housing agency (HPD) picks the worst buildings; it can make repairs and bill the owner.",
      href: src("aep"),
      go: "See the program list",
      score: 91,
    });
  }
  const fs = st.facade?.status ?? "";
  if (/unsafe/i.test(fs)) {
    out.push({
      key: "facade",
      tone: "worse",
      tag: "facade",
      // The set keeps the lot's latest filing, which in a complex may be another of its buildings, and
      // an unsafe facade is often unsafe the cycle before too (Patterson since 2019).
      title: `A facade here was filed as unsafe${st.facade!.filed ? ` in ${monthYear(st.facade!.filed)}` : ""}.`,
      body: `An engineer's inspection found a condition that could hurt someone on the street. ${/unsafe/i.test(st.facade!.prior ?? "") ? "Unsafe at the last inspection too. " : ""}The owner must shed and fix it.`,
      href: src("facade"),
      go: "See the facade filings",
      score: 86,
    });
  }
  const ld = st.lead?.class;
  if (ld === "lead" || ld === "galvanized") {
    out.push({
      key: "lead",
      tone: "worse",
      tag: "water",
      title:
        ld === "lead"
          ? "The water pipe from the street into this building is lead."
          : "The water pipe into this building is galvanized steel, which can carry lead.",
      body: "From the city's map of service lines. Run the tap cold for a minute before drinking, and ask 311 for a free lead test kit.",
      href: src("lead"),
      go: "See the service line map",
      score: ld === "lead" ? 80 : 62,
    });
  }
  if (running(st.heat) && st.heat!.start) {
    out.push({
      key: "heat-sensor",
      tone: "worse",
      tag: "winter heat",
      title: `The owner had to put heat sensors in apartments here in ${monthYear(st.heat!.start)}.`,
      body: "The city's housing agency (HPD) orders sensors after repeated no-heat complaints, and they're still required.",
      href: src("heat"),
      go: "See the program list",
      score: 78,
    });
  }
  if (running(st.ucp) && st.ucp!.issued) {
    out.push({
      key: "ucp",
      tone: "worse",
      tag: "leaks and mold",
      title: `The city ordered the owner to fix the cause of leaks or mold here in ${monthYear(st.ucp!.issued)}.`,
      body: "The city's housing agency (HPD) ordered a root-cause repair after patches failed. Still open.",
      href: src("ucp"),
      go: "See the program list",
      score: 76,
    });
  }
  if (st.watch?.deed) {
    const w = st.watch;
    out.push({
      key: "watch",
      tone: "typical",
      tag: "new owner",
      title: `The city put this building on its Speculation Watch List after a sale in ${monthYear(w.deed!)}.`,
      body:
        w.cap_rate != null && w.boro_cap_rate != null
          ? `The price implied a ${w.cap_rate}% return against ${w.boro_cap_rate}% for the borough: a buyer paying that much expects rents to rise.`
          : "The price suggested the buyer expects rents to rise. The list flags buildings where tenants may be pushed out.",
      href: src("watch"),
      go: "See the watch list",
      score: 72,
    });
  }
  if (st.conh?.added) {
    out.push({
      key: "conh",
      tone: "typical",
      tag: "landlord",
      title: "Before major work here, the owner has to prove it didn't harass tenants.",
      body: `The city's housing agency (HPD) listed it in ${monthYear(st.conh.added)} : before demolishing or rebuilding, the owner must prove it didn't push tenants out.`,
      href: src("conh"),
      go: "See the program list",
      score: 58,
    });
  }
  if ((st.boiler?.defects ?? 0) > 0) {
    const b = st.boiler!;
    out.push({
      key: "boiler",
      tone: "worse",
      tag: "winter heat",
      title:
        (b.boilers ?? 1) > 1
          ? `${count(b.defects!)} of ${count(b.boilers!)} boilers had defects at their last inspection.`
          : "The boiler had defects at its last inspection.",
      body: `Boilers are inspected every year${b.latest ? `; the newest report is from ${monthYear(b.latest)}` : ""}.`,
      href: src("boiler"),
      go: "See the boiler inspections",
      score: 54,
    });
  }
  const since = st.shed?.since;
  if (since && yearsTo(since, end) >= 1) {
    const y = Math.floor(yearsTo(since, end));
    out.push({
      key: "shed",
      tone: "typical",
      tag: "sidewalk shed",
      title: `A sidewalk shed has been up here since ${monthYear(since)}.`,
      body: `${y >= 2 ? `About ${y} years. ` : ""}Sheds often stay because renting one costs less than the repair.`,
      href: src("shed"),
      go: "See the shed permits",
      score: 44 + Math.min(y, 8),
    });
  }
  const lm = st.landmark;
  if (lm?.landmark) {
    out.push({
      key: "landmark",
      tone: "typical",
      tag: "history",
      title: `This is an official city landmark: ${lm.landmark}.`,
      body: `${[lm.style, lm.built ? `built ${lm.built.replace(/\s*-\s*/, "–")}` : null].filter(Boolean).join(", ")}${lm.style || lm.built ? ". " : ""}Exterior changes need Landmarks approval.`,
      href: src("landmark"),
      go: "See the landmark record",
      score: 46,
    });
  } else if (lm?.district && !/individual landmark/i.test(lm.district)) {
    out.push({
      key: "landmark",
      tone: "typical",
      tag: "history",
      title: `This building is in the ${lm.district.replace(/\s+historic district$/i, "")} Historic District.`,
      body: `${lm.style ? `${lm.style}${lm.built ? `, built ${lm.built.replace(/\s*-\s*/, "–")}` : ""}. ` : ""}Exterior changes need Landmarks approval.`,
      href: src("landmark"),
      go: "See the landmark record",
      score: 42,
    });
  }
  return out;
}

/** Every candidate this home has, unsorted. */
/** A link into this page stays in the page: reloading /b/{bbl} drops ?a= and renames it (QA-143, QA-180). */
export function inPage(bbl: string, hs: Headline[]): Headline[] {
  const self = `/b/${bbl}#`;
  return hs.map((h) => (h.href.startsWith(self) ? { ...h, href: h.href.slice(self.length - 1) } : h));
}

/** Homes on one tax lot that make it a complex of many buildings, not one building. */
const COMPLEX_HOMES = 1000;

export function candidates(f: HomeFacts): Headline[] {
  const out: Headline[] = [];
  const { lot, bbl, end } = f;
  const homes = lot.u ?? 0;
  const kind = housingKind(lot);
  const who = ownerWord(kind);
  // The report sits on the building page, so its own sections are plain anchors: a full /b/ link drops ?a= (QA-143).
  const b = (h: string) => h;

  // What kind of place this is, when it changes how to read everything below.
  if (kind === "none") {
    const use = USE[(lot.c ?? "").toUpperCase()[0] ?? ""] ?? "not an apartment building";
    out.push({
      key: "kind",
      tone: "typical",
      tag: "this lot",
      title: homes
        ? `This lot is mainly ${use.replace(/^not /, "")}, with ${plural(homes, "home")}.`
        : `No one lives here: the city lists this lot as ${use}.`,
      body: "So the facts below are about this lot and the streets around it. To check an apartment, search its own address.",
      href: b("#facts"),
      go: "See the tax lot facts",
      score: 99,
    });
  } else if (kind === "public" && privatelyRun(lot, end)) {
    out.push({
      key: "kind",
      tone: "typical",
      tag: "public housing",
      title: "This is public housing, managed by a private company for NYCHA (PACT).",
      body: "Rent stays about 30% of income. Repairs go to the managing company, and the city's housing agency (HPD) inspects here, so its records below count.",
      href: "https://www.nyc.gov/site/nycha/about/pact.page",
      go: "About PACT",
      score: 95,
    });
  } else if (kind === "public") {
    out.push({
      key: "kind",
      tone: "typical",
      tag: "public housing",
      title: "This is public housing, run by the city's Housing Authority (NYCHA).",
      body: "Rent is about 30% of income; apply through NYCHA. Repairs go to NYCHA (718-707-7771), so city records here are partial.",
      href: "https://www.nyc.gov/site/nycha/residents/mynycha.page",
      go: "See NYCHA's repair line",
      score: 95,
    });
  } else if (kind === "coop" && homes >= 6) {
    out.push({
      key: "kind",
      tone: "typical",
      tag: "ownership",
      title: "This is a co-op: residents own shares, not apartments.",
      body: "Renting here means subletting from a shareholder, and the co-op board has to approve it, often for only a year or two at a time.",
      href: b("#facts"),
      go: "See the tax lot facts",
      score: 52,
    });
  } else if (kind === "condo" && homes >= 6 && !(homes >= 20 && f.deeds?.units?.sold != null && f.deeds.units.sold < homes * CONDO_SOLD_SHARE)) {
    // Few of its apartments ever sold on their own (Via 57 West: 33 of 709 since 2003): a condo on paper
    // that one owner rents out, so "a lease with that apartment's owner" would be wrong.
    out.push({
      key: "kind",
      tone: "typical",
      tag: "ownership",
      title: "The apartments here are condos, each owned on its own.",
      body: "Renting one means a lease with that apartment's owner. The condo board sets house rules, but not your rent.",
      href: b("#facts"),
      go: "See the tax lot facts",
      score: 50,
    });
  }

  // Hazards open right now.
  const c = f.open?.c ?? 0;
  if (c > 0) {
    const topic = hazardTopic(f.worst);
    // The named list is capped, so it speaks for every open class C only when it holds them all
    // (Parkchester's "5 issued in the last two months" was 243).
    const named = (f.worst ?? []).filter((w) => w.cls === "C");
    const all = named.length >= c;
    const recent = all ? named.filter((w) => w.issued && Date.now() - Date.parse(w.issued) < 62 * 864e5).length : 0;
    const years = named.map((w) => Number(w.issued?.slice(0, 4))).filter((y) => y > 1900);
    // Every one of them over ten years old: records HPD never closed (Queensbridge's from 1982 and 1988), not live hazards.
    const stale = all && years.length === named.length && years.length > 0 && Math.max(...years) <= monthOf(end).year - OLD_RECORD_YEARS;
    // In a big complex a handful is a small share; say so, so the first line doesn't read as a crisis (QA-139).
    const few = homes >= 200 && c * 200 < homes;
    // A lot this big is a whole complex (Parkchester's condo lot: 3,857 homes in many buildings), so a
    // count for the lot says it is for all of them, not for one building (home report audit, Nov 30).
    const complex = !few && homes >= COMPLEX_HOMES;
    // How many for the building's size: a few open in a big building is routine, and the surprise
    // there is elsewhere; one in a small building, or many for the size, leads.
    const per100 = homes ? (c * 100) / homes : HAZARD_DENSE;
    const dense = homes < HAZARD_SMALL || per100 >= HAZARD_DENSE;
    const what = topic
      ? c === 1
        ? `An immediately hazardous violation is open here: ${TOPIC[topic]}`
        : `${count(c)} immediately hazardous violations are open here, including ${TOPIC[topic]}`
      : `${plural(c, "immediately hazardous violation")} ${c === 1 ? "is" : "are"} still open here`;
    const lo = Math.min(...years), hi = Math.max(...years);
    if (stale)
      out.push({
        key: "hazard",
        tone: "typical",
        tag: "old records",
        title: `${c === 1 ? "An immediately hazardous violation" : `${count(c)} immediately hazardous violations`} from ${lo === hi ? lo : `${lo} to ${hi}`} ${c === 1 ? "is" : "are"} still open on paper.`,
        body: `The city's housing agency (HPD) never closed ${c === 1 ? "it" : "them"}. Often fixed but never reinspected; ask ${who}. ${count(f.open!.all)} open in all.`,
        href: b("#card"),
        go: `See the ${count(f.open!.all)} open violations`,
        score: 48,
      });
    else
      out.push({
        key: "hazard",
        tone: "worse",
        tag: "right now",
        title: few || complex ? `${what}, across ${count(homes)} homes.` : `${what}.`,
        body: `Open: ${who} hasn't fixed ${c === 1 ? "it" : "them"} yet${recent ? `; ${count(recent)} in the last two months` : ""}. ${few ? `That's about 1 for every ${count(Math.round(homes / c))} homes. ` : complex ? `Counted across every building on this lot, about 1 for every ${count(Math.max(1, Math.round(homes / c)))} homes. ` : `${CLASS_C_MEANS} `}${count(f.open!.all)} open in all.`,
        href: b("#card"),
        go: `See the ${count(f.open!.all)} open violations`,
        score: few ? 70 + Math.min(c, 10) : dense ? 92 + Math.min(c, 10) + (topic ? 4 : 0) : 78 + (topic ? 4 : 0),
      });
  }

  // Heat complaints: the last full heat season, per home.
  const hp = lot.e[HEAT_CAT];
  if (hp?.length) {
    const cur = seasonOf(end);
    const last = (cur ?? monthOf(end).year - 1) - (cur != null ? 1 : 0);
    const n = seasonCount(hp, last, end);
    const nowN = cur != null ? seasonCount(hp, cur, end) : 0;
    const per100 = homes ? (n * 100) / homes : n;
    if (n >= 3 && per100 >= 5) {
      out.push({
        key: "heat",
        tone: "worse",
        tag: "winter heat",
        title: `Tenants made ${plural(n, "heat or hot-water complaint")} last winter.`,
        body: `${per100 >= HEAT_A_LOT ? "That's a lot for a building this size" : "About one for every " + Math.max(2, Math.round(100 / per100)) + " homes; most apartment buildings had none"}${nowN ? `, and ${count(nowN)} so far this winter` : ""}. Required: 68°F by day, Oct–May.`,
        href: b("#lane-hpdcomp"),
        go: "See the complaints by month",
        // Below HEAT_A_LOT it is true but not news, so it ranks under the building's other facts.
        score: per100 >= HEAT_A_LOT ? 70 + Math.min(per100, 40) / 2 : 52 + per100,
      });
    }
  }

  // Evictions: city marshals' executed residential evictions here in the last three years, per home.
  const ev = lot.e.evict;
  if (ev?.length && homes >= 3 && kind !== "none") {
    const n = laneSum(ev, end - 35, end);
    const per100 = (n * 100) / homes;
    let last = -Infinity;
    for (let i = 0; i < ev.length; i += 2) if (ev[i + 1]! > 0 && ev[i]! <= end) last = Math.max(last, ev[i]!);
    if (n >= 2 && per100 >= EVICT_MANY) {
      out.push({
        key: "evict",
        tone: "worse",
        tag: "evictions",
        title: `City marshals evicted ${plural(n, "household")} here in three years, the latest ${when(last, end)}.`,
        body: `${per100 >= EVICT_MANY * 2 ? "About 19 in 20" : "About 9 in 10"} apartment buildings had fewer for their size. Tenants sued for eviction may get a free lawyer: call 311.`,
        href: b("#lane-evict"),
        go: "See the evictions",
        score: per100 >= EVICT_MANY * 2 ? 82 : 72,
      });
    }
  }

  // Rats.
  // One or two inspections years ago ("1 of the last 1, in December 2023") is too thin to lead with.
  const ratAgo = f.rat?.lastRats != null ? end - f.rat.lastRats : Infinity;
  if (f.rat && f.rat.rats > 0 && f.rat.lastRats != null && (f.rat.n >= 3 || ratAgo <= 6)) {
    const ago = ratAgo;
    out.push({
      key: "rats",
      tone: "worse",
      tag: "pests",
      title: `Rats were found on ${count(f.rat.rats)} of the last ${plural(f.rat.n, "inspection")}, most recently ${when(f.rat.lastRats, end)}.`,
      body: f.bed?.units
        ? `And ${plural(f.bed.units, "apartment")} reported bedbugs in the owner's last yearly filing.`
        : "From the Health Department's inspections of this lot over three years.",
      href: b("#lane-rodent"),
      go: "See the inspections",
      score: ago <= 6 ? 84 : ago <= 18 ? 64 : 48,
    });
  } else if (f.bed && f.bed.units > 0 && homes) {
    const share = f.bed.units / homes;
    out.push({
      key: "bedbugs",
      tone: "worse",
      tag: "pests",
      title: `${plural(f.bed.units, "apartment")} reported bedbugs in the owner's last yearly filing.`,
      body: `Owners must report bedbugs to the city every year; this filing was ${when(f.bed.m, end)}.`,
      href: b("#lane-bedbug"),
      go: "See the filings",
      score: 50 + Math.min(share * 200, 20),
    });
  }

  // Rent stabilization: what was lost, or that it's there.
  // Not for public housing (NYCHA rent isn't stabilized), and not from a tax bill years out of date.
  if (f.stab && kind !== "public" && kind !== "none" && f.stab.last.year >= monthOf(end).year - STAB_STALE_YEARS) {
    const { peak, last } = f.stab;
    const lost = peak.units - last.units;
    const shown = homes ? Math.min(last.units, homes) : last.units;
    // A new building whose first bills listed the most (Via 57 West: every home in 2017, four years after
    // it was built): how those bills counted is unclear, so say the numbers, not "lost".
    const young = youngPeak(f.stab, lot.y);
    if (lost >= 5 && last.units <= peak.units * 0.8 && young) {
      out.push({
        key: "stab-lost",
        tone: "typical",
        tag: "rent",
        title: `${plural(Math.min(last.units, homes || last.units), "apartment")} here ${last.units === 1 ? "is" : "are"} rent-stabilized on the ${last.year} tax bill, down from ${count(peak.units)} on its first bills in ${peak.year}.`,
        body: `${STABILIZED_MEANS} New buildings' first bills can miscount; get your free rent history.`,
        href: b("#stabilized"),
        go: "See it year by year",
        score: 62,
      });
    } else if (lost >= 5 && last.units <= peak.units * 0.8) {
      out.push({
        key: "stab-lost",
        tone: "worse",
        tag: "rent",
        title:
          last.units === 0
            ? `This building had ${plural(peak.units, "rent-stabilized apartment")} in ${peak.year}. The latest tax bill lists none.`
            : `This building has lost ${plural(lost, "rent-stabilized apartment")} since ${peak.year}.`,
        body: `${count(peak.units)} on the ${peak.year} tax bill, ${count(last.units)} on the ${last.year} bill. Yours may still be stabilized; get your free rent history.`,
        href: b("#stabilized"),
        go: "See it year by year",
        score: 80 + Math.min(lost / Math.max(peak.units, 1), 1) * 10,
      });
    } else if (last.units > 0 && homes >= 6) {
      const most = shown >= homes * 0.9;
      out.push({
        key: "stab",
        tone: "better",
        tag: "rent",
        title:
          shown >= homes
            ? "Every apartment here is rent-stabilized."
            : most
              ? "Nearly every apartment here is rent-stabilized."
              : shown >= homes / 2
                ? "Most apartments here are rent-stabilized."
                : `${plural(shown, "apartment")} here ${shown === 1 ? "is" : "are"} rent-stabilized.`,
        body: `${count(shown)} of ${count(homes)} homes on the ${last.year} tax bill. ${STABILIZED_MEANS}`,
        href: b("#stabilized"),
        go: "How to check yours",
        score: 56 + (shown / homes) * 10,
      });
    }
  }

  // A sale in the last two years, when stabilized apartments were on the bill.
  if (f.sale && kind !== "public" && kind !== "coop" && kind !== "condo") {
    out.push({
      key: "sale",
      tone: "typical",
      tag: "new owner",
      title: `The building sold ${f.sale.ago <= 1 ? "last month" : `${f.sale.ago} months ago`}.`,
      body: `About ${Math.round(f.sale.odds * 10)} in 10 similar stabilized buildings lost stabilized units within two years of a sale${f.sale.construction ? `; ${plural(f.sale.construction, "construction complaint")} came in since this one sold` : ""}.`,
      href: b("#sold"),
      go: "What to watch for",
      score: 74,
    });
  }

  // The whole building sold in the last ten years (Starrett City in 2018, with 14 other lots): a new owner
  // a renter may not know about. Not for a co-op or condo, where deeds are apartments.
  // Only where renters live (three homes or more): a one-family house's sale is its owner's own.
  const whole =
    f.sale || kind === "public" || kind === "coop" || kind === "condo" || homes < 3
      ? undefined
      : f.deeds?.sales?.find(([d, usd, , pct]) => (pct == null || pct >= 100) && usd > NOMINAL_DEED && !partialSale(usd, homes) && yearsTo(d, end) <= WHOLE_SALE_YEARS);
  if (whole) {
    const [d, usd, lots] = whole;
    const recent = yearsTo(d, end) <= WHOLE_SALE_YEARS / 2;
    // Past about three years the buyer is no longer new: the sale says who owns it, not what may change.
    const fresh = yearsTo(d, end) <= NEW_OWNER_YEARS;
    out.push({
      key: "sold",
      tone: "typical",
      tag: fresh ? "new owner" : "owner",
      title: `This building sold in ${monthYear(d)} for ${usdWords(usd)}${lots > 1 ? `, together with ${count(lots - 1)} other ${lots === 2 ? "property" : "properties"}` : ""}.`,
      body: fresh
        ? "A new owner can bring new plans for rents and repairs. The deed and any loans since are in the building's timeline."
        : "The deed and any loans since are in the building's timeline.",
      href: b("#life"),
      go: "See the deeds and loans",
      score: recent ? 66 : 58,
    });
  }

  // A tower going up next door.
  if (f.planned && f.planned.distM <= 250) {
    const p = f.planned;
    const lower = lot.f != null && p.stories <= lot.f;
    // "lower than this building's 6" for a 6-story plan read wrong (spot-check, Nov 30).
    const than = lot.f != null && p.stories === lot.f ? `the same height as this building` : `lower than this building's ${count(lot.f ?? 0)}`;
    out.push({
      key: "planned",
      tone: "typical",
      tag: "next door",
      title: `${aOrAn(p.stories)} ${count(p.stories)}-story building is ${p.status === "permitted" ? "permitted" : "approved"} ${count(p.distM)} m to the ${p.side}.`,
      body:
        kind === "none"
          ? "Expect construction nearby."
          : lower
            ? `Expect construction nearby. At ${count(p.stories)} stories it's ${than}, so it's the noise more than the light.`
            : "Expect construction nearby, and check what it would do to your light.",
      href: b("#sunlight"),
      go: "See what it would take",
      // No taller than this building: construction noise, not lost light (Lefrak's 4 stories next to its 16).
      score: 86 - p.distM / 10 - (lower ? 25 : 0),
    });
  }

  // Flooding.
  if (f.flood) {
    const r = femaRank(f.flood.fema);
    const sr = stormRank(f.flood.storm);
    const sandy = !!f.flood.sandy;
    // A campus the surge reached at its edge (QA-207): said as part of the complex, not the whole lot.
    const part = f.flood.sandy === "part";
    if (r <= 1) {
      out.push({
        key: "flood",
        tone: "worse",
        tag: "flood",
        title:
          r === 0
            ? "This building is in FEMA's coastal high-hazard flood zone."
            : "This building is in the 100-year floodplain.",
        body: `A 1% chance of flooding in any year${sandy ? part ? ", and Hurricane Sandy's water reached some of its buildings in 2012" : ", and Hurricane Sandy's water reached it in 2012" : ""}. Renters' insurance excludes floods.`,
        href: `/compare?e=lot:${bbl}&at=flood`,
        go: "See the flood maps",
        score: sandy ? 84 : 82,
      });
    } else if (sandy) {
      out.push({
        key: "sandy",
        tone: "worse",
        tag: "flood",
        title: part ? "Hurricane Sandy's flood water reached part of this complex in 2012." : "Hurricane Sandy's flood water reached this lot in 2012.",
        body: `${r === 2 ? "It's in the 500-year floodplain" : "FEMA's flood map leaves it out"}, but the surge came ${part ? "to some of its buildings" : "here"} anyway. Renters' insurance excludes floods.`,
        href: `/compare?e=lot:${bbl}&at=flood`,
        go: "See the flood maps",
        score: 80,
      });
    } else if (sr != null && sr <= 1) {
      out.push({
        key: "storm",
        tone: "worse",
        tag: "flood",
        title: `The street here floods in ${STORMS[sr]}.`,
        body: `${r === 2 ? "It's also in the 500-year floodplain. " : "FEMA maps the sea, not rain. "}Low floors flood first.`,
        href: `/compare?e=lot:${bbl}&at=flood`,
        go: "See the flood maps",
        score: 72,
      });
    }
  }

  const sun = f.sun ? sunHeadline(bbl, f.sun) : null;
  if (sun) out.push(sun);

  // The landlord's record across its buildings.
  const rec = f.network?.record;
  if (rec?.ranked && rec.pct != null && f.network!.n >= 3) {
    if (rec.pct >= 80)
      out.push({
        key: "landlord",
        tone: "worse",
        tag: "landlord",
        title: `The landlord's ${count(f.network!.n)} buildings get more violations than ${rec.pct}% of big landlords'.`,
        body: `${count(rec.violations)} housing-code violations across ${count(rec.homes)} homes in three years.`,
        href: b("#network"),
        go: "See the landlord's buildings",
        score: 60 + (rec.pct - 80) / 2,
      });
    else if (rec.pct <= 15)
      out.push({
        key: "landlord",
        tone: "better",
        tag: "landlord",
        title: `The landlord's buildings get fewer violations than ${100 - rec.pct}% of big landlords'.`,
        body: `${count(f.network!.n)} buildings and ${count(f.network!.units)} homes under one network of owners.`,
        href: b("#network"),
        go: "See the landlord's buildings",
        score: 38,
      });
  }

  // The zoned elementary school, when DOE's scores clear similar schools on both.
  const s = f.school;
  if (kind !== "none" && s?.ela && s.math && s.ela[1] != null && s.math[1] != null) {
    const up = s.ela[0] - s.ela[1] >= 0.1 && s.math[0] - s.math[1] >= 0.1;
    const down = s.ela[1] - s.ela[0] >= 0.1 && s.math[1] - s.math[0] >= 0.1;
    if (up || down)
      out.push({
        key: "school",
        tone: up ? "better" : "typical",
        tag: "school",
        title: `Zoned for ${s.name}, ${up ? "above" : "below"} similar schools in reading and math.`,
        body: "From the Department of Education's latest School Quality Report, against schools that serve similar students.",
        href: `/compare?e=lot:${bbl}&at=schools`,
        go: "See the school zones",
        score: up ? 36 : 40,
      });
  }

  // How old it is, when it's older than the subway (1904) or the five-borough city (1898).
  // PLUTO's year is sometimes a placeholder (1900 at Snug Harbor, built 1831–1880): a landmark record
  // that says older wins, and the line stays off.
  const lmYear = Number(/\d{4}/.exec(f.status?.landmark?.built ?? "")?.[0]);
  if (kind !== "none" && lot.y && lot.y >= 1700 && lot.y < 1904 && !(lmYear && lmYear < lot.y)) {
    out.push({
      key: "age",
      tone: "typical",
      tag: "history",
      title:
        lot.y < 1898
          ? `Built in ${lot.y}, before the five boroughs were one city.`
          : `Built in ${lot.y}, before the first subway opened.`,
      body: `${monthOf(end).year - lot.y} years old. Ask about lead paint and wiring.`,
      href: b("#facts"),
      go: "See the tax lot facts",
      score: 34,
    });
  }

  // A quiet record is news too.
  // Every agency's lane, not just HPD's: a building with buildings-department complaints and ECB
  // violations read as "no complaints or violations" (spot-check, Nov 30).
  const recent = (["hpdviol", "hpdcomp", "ecb", "dobcomp"] as const).reduce((a, k) => a + laneSum(lot.e[k], end - 11, end), 0);
  // NYCHA repairs go through NYCHA, so HPD's quiet there means nothing (Red Hook).
  if (homes >= 3 && kind !== "public" && kind !== "none" && recent === 0 && !f.open?.all) {
    out.push({
      key: "quiet",
      tone: "better",
      tag: "record",
      title: "No housing complaints or violations here in the last year.",
      body: "No housing or buildings filings, nothing open. Still, ask current tenants.",
      href: b("#strip"),
      go: "See every record",
      score: 44,
    });
  }
  if (f.status) out.push(...statusCandidates(f.status, end, homes, kind));
  if (f.subway) out.push(...subwayCandidates(f.bbl, f.subway));
  return inPage(f.bbl, out);
}

/** A second headline on a topic already shown counts this much less: the first few lines cover different things. */
const REPEAT_TOPIC = 20;
const URGENT = 90;
/** Best first, a topic's second line ranked below the next topic's first (two "rent" lines at the top read as one). */
export function diverse(sorted: Headline[]): Headline[] {
  const seen: Record<string, number> = {};
  // Something to act on now (a vacate order beside open hazards) keeps its place whatever its topic.
  const at = (h: Headline) => {
    const k = (seen[h.tag] = (seen[h.tag] ?? -1) + 1);
    return h.score >= URGENT ? h.score : h.score - REPEAT_TOPIC * k;
  };
  return sorted.map((h) => [h, at(h)] as const).sort((a, b) => b[1] - a[1]).map(([h]) => h);
}
/** Candidates in the order the page shows them: by score, a topic's repeats held back (diverse). On the server, so the page's JS stays small (G15). */
export const bestFirst = (hs: Headline[]) => diverse([...hs].sort((a, b) => b.score - a.score));

/** The headlines to show, best first (see pickHeadlines). */
export function homeHeadlines(f: HomeFacts, n = 6, maxWorse = 4): Headline[] {
  return pickHeadlines(bestFirst(candidates(f)), n, maxWorse);
}

/**
 * The home report for a building view, worked out on the server so headlines.ts stays out of the
 * page's first-view JS (G15): every candidate but sunlight, best first, and the basics row.
 */
export function homeOf(
  v: Omit<BuildingView, "home">,
  nearby: NearbyRow[] | null = null,
  deeds: LotDeeds | null = null,
): { pool: Headline[]; basics: Basics; better?: { here: number; list: Better[]; vs?: BetterVs } | null } {
  const { lot } = v;
  const end = Math.max(...v.meta.lanes.map((l) => l.last ?? 0), monthIndex(2011, 1));
  const near = v.near;
  const es = near?.schools.find((z) => z.level === "es")?.info[0];
  const all = candidates({
    bbl: v.bbl,
    lot,
    end,
    open: openCounts(lot, v.openViol?.open),
    worst: v.openViol?.worst ?? null,
    rat: rodents(lot, end - 35, end),
    bed: lastBedbug(lot),
    stab: stabilized(lot),
    planned: v.planned?.[0] ?? null,
    sale: saleWatch(lot, end),
    flood: near?.flood ?? null,
    school: es
      ? { name: es.name, ...(es.m.ela ? { ela: es.m.ela } : {}), ...(es.m.math ? { math: es.m.math } : {}) }
      : null,
    station: near?.station ?? null,
    network: v.network ? { n: v.network.n, units: v.network.units, record: v.network.record ?? null } : null,
    status: v.status ?? null,
    subway: v.subway ?? null,
    deeds,
  });
  // Enough for every group on the page to find its own headlines (glance.ts), not only the top few.
  const pool = bestFirst(all).slice(0, 24);
  const diff =
    es?.m.ela && es.m.math && es.m.ela[1] != null && es.m.math[1] != null
      ? es.m.ela[0] - es.m.ela[1] + (es.m.math[0] - es.m.math[1])
      : null;
  const st = stabilized(lot);
  const better =
    nearby && lot.lon != null && lot.lat != null
      ? betterNearby(
          {
            bbl: v.bbl,
            at: [lot.lon, lot.lat],
            homes: lot.u ?? 0,
            hpd: laneSum(lot.e.hpdviol, end - 35, end),
            openC: openCounts(lot, v.openViol?.open).c,
            rats: rodents(lot, end - 35, end).rats,
            stabilized: (st?.last.units ?? 0) > 0,
          },
          nearby,
        )
      : null;
  return {
    pool,
    better: better?.list.length
      ? {
          here: better.here,
          vs: better.vs,
          list: better.list.map((b) => ({ ...b, address: prettyAddress(b.address) ?? b.address })),
        }
      : null,
    basics: {
      station: near?.station ?? null,
      // No school zone on a lot with no homes (the Empire State Building, Yankee Stadium).
      school: es && housingKind(lot) !== "none" ? { name: es.name, above: diff == null || Math.abs(diff) < 0.2 ? null : diff > 0 } : null,
      landlord: v.network
        ? {
            // This lot's own owner of record first (audit M), the network only for the group's size.
            name: landlordName(lot.o, v.network) ?? "",
            href: `/o/${v.network.id}`,
            sub: `landlord · part of a group of ${count(v.network.n)} buildings, ${count(v.network.units)} homes`,
          }
        : null,
    },
  };
}
