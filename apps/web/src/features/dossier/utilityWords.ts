// Internet and energy on the building page, in plain words. Internet comes from the broadband set
// (FCC National Broadband Map, by 2020 census block: "on this block", never "this building is
// wired"); the energy grade from the lotstatus set (Local Law 84 benchmarking, the Local Law 33
// letter worked out from the ENERGY STAR score). Pure, so the server and the tests share it.
//
// Both are held back from the live page until first-time-visitor usability testing passes a round:
// UTILITIES_LIVE turns them on for everyone; ?preview=utilities shows them for checking.

import { getLocale, intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

/** Show internet and the energy grade on building pages. Off until first-time-visitor testing passes a round. */
export const UTILITIES_LIVE = false;

/** [brand, FCC technology code, max down Mbps, max up Mbps, percent of the block's residential locations] */
export type Offer = [brand: string, tech: number, down: number, up: number, pct: number];

/** The lot's block in the broadband set. */
export interface BlockInternet {
  as_of: string | null;
  offers: Offer[];
  /** The FCC lists no homes on this lot's own block: these are the surrounding blocks (its block group). */
  near?: boolean;
}

export type TechWord = "fiber" | "cable" | "fixed wireless" | "DSL" | "other";
export function techWord(code: number): TechWord {
  if (code === 50) return "fiber";
  if (code === 40) return "cable";
  if (code >= 70 && code <= 72) return "fixed wireless";
  if (code === 10) return "DSL";
  return "other";
}
/** A technology as the page names it, in the page's language. */
export function techLabel(t: TechWord) {
  if (t === "fiber") return m.bld_ut_fiber();
  if (t === "cable") return m.bld_ut_cable();
  if (t === "fixed wireless") return m.bld_ut_wireless();
  if (t === "DSL") return "DSL";
  return m.bld_ut_other();
}
/** Better technology first: fiber, then cable, fixed wireless, DSL. */
const TECH_RANK: Record<TechWord, number> = { fiber: 0, cable: 1, "fixed wireless": 2, DSL: 3, other: 4 };

/** A provider reported on at least this share of the block's addresses is listed by name; the rest are counted. */
export const WIDE_PCT = 25;
/** A technology counts as "on this block" from this share of addresses (the best-internet cell). */
export const MOST_PCT = 50;

export function speed(mbps: number) {
  if (mbps >= 1000) {
    const g = mbps / 1000;
    return `${Number.isInteger(g) ? g : g.toFixed(1).replace(/\.0$/, "")} Gbps`;
  }
  return `${mbps} Mbps`;
}

export interface InternetRow {
  brand: string;
  tech: TechWord;
  down: number;
  up: number;
  pct: number;
}

export interface InternetView {
  as_of: string | null;
  /** The best technology most of the block can get, and its fastest advertised download. */
  best: { tech: TechWord; down: number } | null;
  /** Providers on a good share of the block, best technology then fastest first. */
  rows: InternetRow[];
  /** Providers reported on only a small part of the block. */
  fewer: number;
  /** Is there fiber anywhere on the block? */
  fiber: "most" | "some" | "none";
  /** From the surrounding blocks, not the lot's own (see BlockInternet.near). */
  near: boolean;
}

/** One provider with its technologies, best first: "Astound Broadband: cable on nearly every address, fiber on part". */
export interface ProviderRow {
  brand: string;
  techs: InternetRow[];
}
export function byProvider(rows: InternetRow[]): ProviderRow[] {
  const out: ProviderRow[] = [];
  for (const r of rows) {
    const p = out.find((x) => x.brand === r.brand);
    if (p) p.techs.push(r);
    else out.push({ brand: r.brand, techs: [r] });
  }
  return out;
}

export function internetView(b: BlockInternet): InternetView {
  // One row per brand and technology word (the FCC splits fixed wireless into three codes).
  const merged = new Map<string, InternetRow>();
  for (const [raw, code, down, up, pct] of b.offers) {
    const brand = brandWord(raw);
    // Some providers file 0/0 (no advertised speed); a row reading "up to 0 Mbps" helps no one.
    if (down <= 0) continue;
    const tech = techWord(code);
    const k = `${brand}\t${tech}`;
    const was = merged.get(k);
    merged.set(
      k,
      was
        ? { brand, tech, down: Math.max(was.down, down), up: Math.max(was.up, up), pct: Math.max(was.pct, pct) }
        : { brand, tech, down, up, pct },
    );
  }
  const all = [...merged.values()].sort(
    (a, c) =>
      TECH_RANK[a.tech] - TECH_RANK[c.tech] || c.down - a.down || c.pct - a.pct || a.brand.localeCompare(c.brand),
  );
  const rows = all.filter((r) => r.pct >= WIDE_PCT);
  const most = all.filter((r) => r.pct >= MOST_PCT && r.tech !== "other");
  const top = most[0];
  const best = top
    ? { tech: top.tech, down: Math.max(...most.filter((r) => r.tech === top.tech).map((r) => r.down)) }
    : null;
  const fiber = all.some((r) => r.tech === "fiber" && r.pct >= MOST_PCT)
    ? "most"
    : all.some((r) => r.tech === "fiber")
      ? "some"
      : "none";
  return { as_of: b.as_of, best, rows, fewer: new Set(all.map((r) => r.brand)).size - new Set(rows.map((r) => r.brand)).size, fiber, near: !!b.near };
}

const MONTH = [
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
/** "2025-06-30" -> "June 2025". */
export function asOfWords(d: string | null) {
  const x = d ? /^(\d{4})-(\d{2})/.exec(d) : null;
  if (!x) return null;
  if (getLocale() === "en") return `${MONTH[Number(x[2]) - 1]} ${x[1]}`;
  return new Date(Date.UTC(Number(x[1]), Number(x[2]) - 1, 15)).toLocaleDateString(intlLocale(), { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The share of the block's addresses as words a renter reads quickly. */
/** How much of the block a provider reaches, short enough to sit on one phone line with the speeds. */
export function shareWords(pct: number) {
  if (pct >= 95) return m.bld_ut_whole_block();
  if (pct >= 50) return m.bld_ut_most_block();
  return m.bld_ut_part_block();
}

/** A provider's brand without its company suffix ("Starry Inc" reads "Starry"). */
export function brandWord(brand: string) {
  return brand.replace(/,?\s+(inc\.?|llc|l\.l\.c\.|corp\.?|corporation|co\.?|ltd\.?)$/i, "").trim() || brand;
}

/** The basics cell: the best internet most of the block can get, or a plain no-data line. */
export function internetCell(v: InternetView | null) {
  if (!v || !v.rows.length) return { v: m.bld_ut_cell_none(), sub: m.bld_ut_cell_internet() };
  if (!v.best) return { v: m.bld_ut_cell_varies(), sub: m.bld_ut_cell_on_block() };
  return {
    v: m.bld_ut_cell_best({ tech: v.best.tech === "DSL" ? "DSL" : cap(techLabel(v.best.tech)), speed: speed(v.best.down) }),
    sub: v.near ? m.bld_ut_cell_best_nearby() : m.bld_ut_cell_best_block(),
  };
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The energy fact from lotstatus. */
export interface EnergyFact {
  year?: string | null;
  score?: number | null;
  grade?: string | null;
  /** The score was filed for this many tax lots together (a campus or several developments). */
  shared?: number;
}

export interface EnergyView {
  grade: "A" | "B" | "C" | "D";
  score: number;
  year: string | null;
  line: string;
  /** Lots reported together, when more than this one. */
  shared: number | null;
}

const GRADE_WORDS: Record<EnergyView["grade"], () => string> = {
  A: m.bld_ut_grade_a,
  B: m.bld_ut_grade_b,
  C: m.bld_ut_grade_c,
  D: m.bld_ut_grade_d,
};

/** The energy grade in words, or null without a scored report (most small buildings never file). */
export function energyView(e: EnergyFact | null | undefined): EnergyView | null {
  const g = e?.grade;
  if (!e || (g !== "A" && g !== "B" && g !== "C" && g !== "D") || e.score == null) return null;
  return { grade: g, score: e.score, year: e.year ?? null, line: GRADE_WORDS[g](), shared: e.shared && e.shared > 1 ? e.shared : null };
}

export function energyCell(v: EnergyView) {
  return { v: m.bld_ut_grade({ grade: v.grade }), sub: v.year ? m.bld_ut_grade_sub_year({ year: v.year }) : m.bld_ut_grade_sub() };
}

/** The search value that shows internet and energy on a building page before they go live. */
export const PREVIEW = "utilities";
export const utilitiesOn = (preview?: string) => UTILITIES_LIVE || preview === PREVIEW;
