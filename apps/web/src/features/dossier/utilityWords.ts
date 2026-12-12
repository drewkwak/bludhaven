// Internet (FCC broadband) and energy (LL84/LL33) wording for building pages.
import { getLocale, intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { upperFirst } from "../../lib/titleCase";

export const UTILITIES_LIVE = true, WIDE_PCT = 25, MOST_PCT = 50, PREVIEW = "utilities";
export const utilitiesOn = (preview?: string) => UTILITIES_LIVE || preview === PREVIEW;

export type Offer = [brand: string, tech: number, down: number, up: number, pct: number];
export interface BlockInternet { as_of: string | null; offers: Offer[]; near?: boolean }
export type TechWord = "fiber" | "cable" | "fixed wireless" | "DSL" | "other";
export interface InternetRow { brand: string; tech: TechWord; down: number; up: number; pct: number }
export interface InternetView { as_of: string | null; best: { tech: TechWord; down: number } | null; rows: InternetRow[]; fewer: number; fiber: "most" | "some" | "none"; near: boolean }
export interface ProviderRow { brand: string; techs: InternetRow[] }
export interface EnergyFact { year?: string | null; score?: number | null; grade?: string | null; shared?: number }
export interface EnergyView { grade: "A" | "B" | "C" | "D"; score: number; year: string | null; line: string; shared: number | null }

export const techWord = (code: number): TechWord => (code === 50 ? "fiber" : code === 40 ? "cable" : code >= 70 && code <= 72 ? "fixed wireless" : code === 10 ? "DSL" : "other");
export const techLabel = (t: TechWord) =>
  t === "fiber" ? m.bld_ut_fiber() : t === "cable" ? m.bld_ut_cable() : t === "fixed wireless" ? m.bld_ut_wireless() : t === "DSL" ? "DSL" : m.bld_ut_other();
const TECH_RANK: Record<TechWord, number> = { fiber: 0, cable: 1, "fixed wireless": 2, DSL: 3, other: 4 };

export function speed(mbps: number) {
  if (mbps < 1000) return `${mbps} Mbps`;
  const g = mbps / 1000;
  return `${Number.isInteger(g) ? g : g.toFixed(1).replace(/\.0$/, "")} Gbps`;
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

export const brandWord = (brand: string) =>
  brand.replace(/,?\s+(inc\.?|llc|l\.l\.c\.|corp\.?|corporation|co\.?|ltd\.?)$/i, "").trim() || brand;

export function internetView(b: BlockInternet): InternetView {
  const merged = new Map<string, InternetRow>();
  for (const [raw, code, down, up, pct] of b.offers) {
    if (down <= 0) continue;
    const brand = brandWord(raw), tech = techWord(code), k = `${brand}\t${tech}`, was = merged.get(k);
    merged.set(k, was ? { brand, tech, down: Math.max(was.down, down), up: Math.max(was.up, up), pct: Math.max(was.pct, pct) } : { brand, tech, down, up, pct });
  }
  const all = [...merged.values()].sort((a, c) => TECH_RANK[a.tech] - TECH_RANK[c.tech] || c.down - a.down || c.pct - a.pct || a.brand.localeCompare(c.brand));
  const rows = all.filter((r) => r.pct >= WIDE_PCT), most = all.filter((r) => r.pct >= MOST_PCT && r.tech !== "other"), top = most[0];
  const best = top ? { tech: top.tech, down: Math.max(...most.filter((r) => r.tech === top.tech).map((r) => r.down)) } : null;
  const fiber = all.some((r) => r.tech === "fiber" && r.pct >= MOST_PCT) ? "most" : all.some((r) => r.tech === "fiber") ? "some" : "none";
  return { as_of: b.as_of, best, rows, fewer: new Set(all.map((r) => r.brand)).size - new Set(rows.map((r) => r.brand)).size, fiber, near: !!b.near };
}

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function asOfWords(d: string | null) {
  const x = d ? /^(\d{4})-(\d{2})/.exec(d) : null;
  if (!x) return null;
  return getLocale() === "en" ? `${MONTH[Number(x[2]) - 1]} ${x[1]}` : new Date(Date.UTC(Number(x[1]), Number(x[2]) - 1, 15)).toLocaleDateString(intlLocale(), { month: "long", year: "numeric", timeZone: "UTC" });
}

export const shareWords = (pct: number) => (pct >= 95 ? m.bld_ut_whole_block() : pct >= 50 ? m.bld_ut_most_block() : m.bld_ut_part_block());

export function internetCell(v: InternetView | null) {
  if (!v || !v.rows.length) return { v: m.bld_ut_cell_none(), sub: m.bld_ut_cell_internet() };
  if (!v.best) return { v: m.bld_ut_cell_varies(), sub: m.bld_ut_cell_on_block() };
  return {
    v: m.bld_ut_cell_best({ tech: v.best.tech === "DSL" ? "DSL" : upperFirst(techLabel(v.best.tech)), speed: speed(v.best.down) }),
    sub: v.near ? m.bld_ut_cell_best_nearby() : m.bld_ut_cell_best_block(),
  };
}

const GRADE_WORDS: Record<EnergyView["grade"], () => string> = { A: m.bld_ut_grade_a, B: m.bld_ut_grade_b, C: m.bld_ut_grade_c, D: m.bld_ut_grade_d };
export function energyView(e: EnergyFact | null | undefined): EnergyView | null {
  const g = e?.grade;
  if (!e || (g !== "A" && g !== "B" && g !== "C" && g !== "D") || e.score == null) return null;
  return { grade: g, score: e.score, year: e.year ?? null, line: GRADE_WORDS[g](), shared: e.shared && e.shared > 1 ? e.shared : null };
}
export const energyCell = (v: EnergyView) => ({ v: m.bld_ut_grade({ grade: v.grade }), sub: v.year ? m.bld_ut_grade_sub_year({ year: v.year }) : m.bld_ut_grade_sub() });
