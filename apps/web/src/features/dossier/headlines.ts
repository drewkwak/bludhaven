// The home report's headlines: scored, plain-sentence takeaways with record links (server-only for G15).
import { count } from "@bludhaven/schema/format";
import { laneSum, monthIndex, monthOf, type Lot } from "@bludhaven/schema/building";
import { m } from "../../paraglide/messages.js";
import { upperFirst } from "../../lib/titleCase";
import { getLocale, intlLocale, type Locale } from "../../lib/i18n";
import { lastBedbug, openCounts, partialSale, rodents, STAB_STALE_YEARS, stabilized, youngPeak } from "./card";
import { saleWatch, type SaleWatch } from "./afterSale";
import { landlordName } from "../owners/words";
import type { Basics } from "./BuildingCards";
import type { OpenViolation } from "./openviol";
import type { BuildingView, NetworkRecord, PlanNear } from "./types";
import { pickHeadlines, sunHeadline } from "./headlineSun";
import { subwayCandidates } from "./headlineSubway";
import type { SubwayFacts } from "../../lib/subway";
import { betterNearby, type Better, type BetterVs, type NearbyRow } from "./betterNearby";
import { coopClass, monthLong, prettyAddress, sideWord } from "./format";
import type { LotDeeds } from "./life";
export { pickHeadlines, sunHeadline, STAB_STALE_YEARS };

const femaRank = (z: string | null) => (z == null ? 3 : z === "0.2%" ? 2 : z.startsWith("V") ? 0 : 1);
const STORMS = [m.bld_hl_storm_limited, m.bld_hl_storm_moderate];
function stormRank(st: (number | null)[] | null): number | null {
  if (!st) return 4;
  for (let i = 0; i < st.length; i++) if (st[i] != null && st[i]! > 0) return i;
  return st.length && st.at(-1) != null ? 4 : null;
}

const HEAT_CAT = "hpdcomp:HEAT/HOT WATER";
const EVICT_MANY = 5, HEAT_A_LOT = 20, PACT_HPD = 3, CONDO_SOLD_SHARE = 0.25, NOMINAL_DEED = 1000;
const WHOLE_SALE_YEARS = 10, NEW_OWNER_YEARS = 3, REG_GRACE_YEARS = 0.5, AEP_RECENT_YEARS = 5;
const HAZARD_DENSE = 2, HAZARD_SMALL = 50, COMPLEX_HOMES = 1000, REPEAT_TOPIC = 20, URGENT = 90;
export const OLD_RECORD_YEARS = 10;
export const aOrAn = (n: number) => (/^(8|11|18)(\d{3})*$|^8/.test(String(Math.round(n))) ? "An" : "A");

const seasonOf = (mo: number) => {
  const { year, month } = monthOf(mo);
  return month >= 10 ? year : month <= 5 ? year - 1 : null;
};
function seasonCount(packed: readonly number[], season: number, last: number) {
  let n = 0;
  for (let i = 0; i < packed.length; i += 2) if (packed[i]! <= last && seasonOf(packed[i]!) === season) n += packed[i + 1]!;
  return n;
}

export type HousingKind = "none" | "public" | "coop" | "condo" | "rental";
const USE: Record<Locale, Record<string, string>> = {
  en: {
    E: "a warehouse", F: "a factory", G: "a garage", H: "a hotel", I: "a hospital or health building",
    J: "a theater", K: "a store building", L: "a loft building", M: "a religious building", N: "an institution",
    O: "an office building", P: "a place of assembly or culture", Q: "a park or sports site", T: "a transport site",
    U: "a utility site", V: "a vacant lot", W: "a school or college", Y: "a government building",
    Z: "a special-use lot", "": "not an apartment building",
  },
  es: {
    E: "un depósito", F: "una fábrica", G: "un garaje", H: "un hotel", I: "un hospital o edificio de salud",
    J: "un teatro", K: "un edificio de tiendas", L: "un edificio de lofts", M: "un edificio religioso", N: "una institución",
    O: "un edificio de oficinas", P: "un lugar de reunión o de cultura", Q: "un parque o lugar deportivo", T: "un lugar de transporte",
    U: "un lugar de servicios públicos", V: "un terreno vacío", W: "una escuela o universidad", Y: "un edificio del gobierno",
    Z: "un lote de uso especial", "": "algo que no es un edificio de apartamentos",
  },
};

export function housingKind(lot: Pick<Lot, "o" | "c" | "u">): HousingKind {
  if (/HOUSING AUTHORITY|^NYCHA\b/i.test(lot.o ?? "")) return "public";
  const c = (lot.c ?? "").toUpperCase();
  if (!(lot.u ?? 0) || (c[0] && USE.en[c[0]]) || /^R[5-8BGHKPSTW]/.test(c)) return "none";
  if (coopClass(c)) return "coop";
  return /^R[0-49DM]/.test(c) ? "condo" : "rental";
}

export const privatelyRun = (lot: Pick<Lot, "e">, end: number) => laneSum(lot.e.hpdviol, end - 23, end) >= PACT_HPD;
const ownerWord = (k: HousingKind) => (k === "public" ? m.bld_hl_who_nycha() : k === "coop" || k === "condo" ? m.bld_hl_who_owner() : m.bld_hl_who_landlord());
const num = (v: number) => (getLocale() === "en" ? String(v) : v.toLocaleString(intlLocale()));
const usdWords = (v: number) =>
  v >= 1e9 ? m.bld_hl_usd_billion({ n: num(+(v / 1e9).toFixed(2)) })
    : v >= 1e6 ? m.bld_hl_usd_million({ n: num(+(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)) }) : `$${count(Math.round(v))}`;

const TAX_BREAK_IS: Record<string, () => string> = { "J-51": m.bld_hl_tb_is_j51, "421-a": m.bld_hl_tb_is_421a };
const taxBreakIs = (prog: string) => TAX_BREAK_IS[prog]?.() ?? "";

export type Tone = "worse" | "typical" | "better";
export interface Headline {
  key: string; tone: Tone; tag: string; title: string; body: string;
  href: string; go: string; score: number; routes?: string[];
}
export interface HomeFacts {
  bbl: string; lot: Lot; end: number;
  open?: { all: number; c: number } | null; worst?: OpenViolation[] | null;
  rat?: { n: number; rats: number; lastRats: number | null } | null; bed?: { m: number; units: number } | null;
  stab?: { first: { year: number; units: number }; last: { year: number; units: number }; peak: { year: number; units: number } } | null;
  planned?: PlanNear | null; sale?: SaleWatch | null;
  flood?: { fema: string | null; storm: (number | null)[] | null; sandy?: boolean | "part" | null } | null;
  school?: { name: string; ela?: [number, number | null]; math?: [number, number | null] } | null;
  station?: { name: string; routes: string; m: number } | null;
  network?: { n: number; units: number; record?: NetworkRecord | null } | null;
  sun?: { top: number; ground: number; up: number } | null;
  status?: LotStatus | null; subway?: SubwayFacts | null; deeds?: LotDeeds | null;
}
export interface LotStatus {
  energy?: { year?: string; score?: number | null; grade?: string | null; type?: string | null; shared?: number };
  landmark?: { landmark?: string | null; district?: string | null; built?: string | null; style?: string | null };
  named?: { name?: string | null }; complex?: { name?: string | null };
  vacate?: { open?: number; open_units?: number; orders?: [string | null, string | null, string | null, number | null, string | null][]; total?: number };
  shed?: { since?: string | null; jobs?: number; expires?: string | null };
  facade?: { cycle?: number | null; filed?: string | null; status?: string | null; prior?: string | null };
  boiler?: { boilers?: number; latest?: string | null; defects?: number };
  aep?: { start?: string | null; status?: string | null; end?: string | null };
  ucp?: { issued?: string | null; status?: string | null };
  heat?: { start?: string | null; status?: string | null; end?: string | null };
  watch?: { deed?: string | null; price?: number | null; cap_rate?: number | null; boro_cap_rate?: number | null };
  conh?: { added?: string | null }; lead?: { class?: string | null; lines?: number };
  taxbreak?: { year?: number; programs?: [string, string, string, number | null, number | null, number | null][]; ends?: number | null };
  trees?: { trees?: number; good?: number; fair?: number; poor?: number; dead?: number; species?: string | null; widest?: number | null };
  reg?: { end?: string | null };
}

const when = (mo: number, end: number) =>
  mo === end ? m.bld_hl_this_month() : end - mo === 1 ? m.bld_hl_last_month() : m.bld_hl_in_month({ month: monthLong(mo) });
const say = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");
const monthYear = (d: string) => monthLong(monthIndex(Number(d.slice(0, 4)), Number(d.slice(5, 7))));
const yearsTo = (d: string, end: number) => {
  const e = monthOf(end);
  return (e.year * 12 + e.month - (Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)))) / 12;
};

const TOPICS: ["hot water" | "heat" | "fire" | "lead" | "mold", RegExp][] = [
  ["hot water", /hot water/], ["heat", /\bheat|heating/], ["lead", /lead/], ["mold", /mold/], ["fire", /fire|smoke detector|carbon monoxide/],
];
const TOPIC = { "hot water": m.bld_hl_topic_hot_water, heat: m.bld_hl_topic_heat, fire: m.bld_hl_topic_fire, lead: m.bld_hl_topic_lead, mold: m.bld_hl_topic_mold } as const;
const issuedYear = (w: Pick<OpenViolation, "issued">) => Number(w.issued?.slice(0, 4) ?? "");

function hazardTopicOf(worst: OpenViolation[] | null | undefined) {
  const c = (worst ?? []).filter((w) => w.cls === "C");
  for (const [topic, re] of TOPICS) {
    const years = c.filter((w) => re.test(w.text.toLowerCase())).map(issuedYear);
    if (!years.length) continue;
    const dated = years.filter((y) => y > 1900);
    return { topic, year: dated.length ? Math.max(...dated) : null };
  }
  return null;
}

function hazardTitle({ c, homes, across, worst, all }: { c: number; homes: number; across: boolean; worst: OpenViolation[] | null | undefined; all: boolean }): string {
  const hit = hazardTopicOf(worst), years = (worst ?? []).filter((w) => w.cls === "C").map(issuedYear);
  const plain = { count: c, n: count(c), homes: count(homes) };
  if (!years.length || years.some((y) => !(y > 1900))) {
    return hit
      ? (across ? m.bld_hl_hz_topic_across : m.bld_hl_hz_topic)({ ...plain, topic: TOPIC[hit.topic]() })
      : (across ? m.bld_hl_hz_plain_across : m.bld_hl_hz_plain)(plain);
  }
  const lo = Math.min(...years), hi = Math.max(...years);
  const w = !all ? m.bld_hl_hz_issued_newest({ year: hi }) : lo === hi ? m.bld_hl_hz_issued_year({ year: lo }) : m.bld_hl_hz_issued_range({ a: lo, b: hi });
  const dated = { ...plain, when: w, year: hi };
  if (hit?.year != null)
    return (across ? m.bld_hl_hz_topic_across_dated : m.bld_hl_hz_topic_dated)({ ...dated, year: c === 1 ? hi : hit.year, topic: TOPIC[hit.topic]() });
  return (across ? m.bld_hl_hz_plain_across_dated : m.bld_hl_hz_plain_dated)(dated);
}

const SRC = {
  vacate: "tb8q-a3ar", shed: "w9ak-ipjd", facade: "xubg-57si", boiler: "52dp-yji6", aep: "hcir-3275",
  ucp: "xpbf-ithr", heat: "h4mf-f24e", watch: "adax-9mit", conh: "bzxi-2tsw", lead: "jqfp-uff7",
  landmark: "gpmc-yuvp", taxbreak: "muvi-b6kx", trees: "uvpi-gqnh", reg: "tesw-yqqr",
} as const;
const src = (k: keyof typeof SRC) => `https://data.cityofnewyork.us/d/${SRC[k]}`;
const styleBuilt = (style: string | null | undefined, built: string | null | undefined) => {
  const s = `${[style, built ? m.bld_hl_lm_built({ years: built.replace(/\s*-\s*/, "–") }) : null].filter(Boolean).join(", ")}.`;
  return getLocale() === "en" ? s : upperFirst(s);
};
const running = (p: { status?: string | null; end?: string | null } | undefined) =>
  !!p && !p.end && !/discharg|closed|rescind|complete|inactive|removed/i.test(p.status ?? "");

type Add = (key: string, tone: Tone, tag: string, title: string, body: string, href: string, go: string, score: number) => void;
const collector = () => {
  const out: Headline[] = [];
  const add: Add = (key, tone, tag, title, body, href, go, score) => out.push({ key, tone, tag, title, body, href, go, score });
  return { out, add };
};

export function statusCandidates(st: LotStatus, end: number, homes = 0, kind: HousingKind = "rental"): Headline[] {
  const { out, add } = collector();
  const now = monthOf(end).year, owned = kind === "coop" || kind === "condo";

  const tb = st.taxbreak;
  if (tb?.ends && homes >= 6 && tb.ends >= now - 1 && kind !== "public") {
    const prog = tb.programs?.find((p) => p[4] === tb.ends)?.[0] ?? tb.programs?.[0]?.[0] ?? "tax";
    const name = prog === "tax" ? m.bld_hl_tb_generic() : m.bld_hl_tb_named({ prog });
    if (tb.ends <= now + 2)
      add("taxbreak-end", "worse", "rent", (tb.ends < now ? m.bld_hl_tb_ran_out : m.bld_hl_tb_runs_out)({ name, year: tb.ends }), say(taxBreakIs(prog), m.bld_hl_tb_end_body()), src("taxbreak"), m.bld_hl_go_taxbreak(), 79);
    else
      add("taxbreak", "better", "rent", (owned ? m.bld_hl_tb_runs_owned : m.bld_hl_tb_runs)({ name, year: tb.ends }), say(taxBreakIs(prog), m.bld_hl_tb_run_body()), src("taxbreak"), m.bld_hl_go_taxbreak(), 58);
  }
  if (st.reg?.end && homes >= 3 && kind === "rental" && yearsTo(st.reg.end, end) >= REG_GRACE_YEARS)
    add("reg", "worse", "landlord", m.bld_hl_reg_title({ month: monthYear(st.reg.end) }), m.bld_hl_reg_body(), src("reg"), m.bld_hl_go_reg(), 62);

  const v = st.vacate;
  const listed = (v?.orders ?? []).filter((o) => !o[4] && o[0]);
  const open = listed.filter((o) => yearsTo(o[0]!, end) <= OLD_RECORD_YEARS);
  if (v?.open && open.length) {
    const [day, type, reason] = open[0]!;
    const vac = { month: monthYear(day!), reason: reason?.toLowerCase() ?? "" };
    const nOpen = open.length === listed.length ? v.open : open.length;
    const units = open.length === listed.length ? (v.open_units ?? 0) : open.reduce((a, o) => a + (o[3] ?? 0), 0);
    const few = homes >= 20 && units > 0 && units <= homes * 0.05;
    add(
      "vacate", "worse", few ? "vacate orders" : "right now",
      few ? (reason ? m.bld_hl_vac_few_why : m.bld_hl_vac_few)({ count: units, n: count(units), ...vac })
        : (reason ? m.bld_hl_vac_open_why : m.bld_hl_vac_open)({ count: nOpen, n: count(nOpen), ...vac }),
      say(
        units ? (nOpen === 1 ? m.bld_hl_vac_units_one : m.bld_hl_vac_units_many)({ count: units, n: count(units) })
          : (nOpen === 1 ? m.bld_hl_vac_part_one : m.bld_hl_vac_part_many)({ type: (type ?? "part").toLowerCase() }),
        m.bld_hl_vac_total({ n: count(v.total ?? v.open) }),
      ),
      src("vacate"), m.bld_hl_go_vacate(), few ? 66 : 90 + Math.min(nOpen, 5),
    );
  }
  if (st.aep?.start && !running(st.aep) && st.aep.end && yearsTo(st.aep.end, end) <= AEP_RECENT_YEARS)
    add("aep", "worse", "worst buildings", m.bld_hl_aep_until({ month: monthYear(st.aep.end) }), m.bld_hl_aep_until_body({ month: monthYear(st.aep.start) }), src("aep"), m.bld_hl_go_program(), 70);
  if (running(st.aep) && st.aep!.start)
    add("aep", "worse", "worst buildings", m.bld_hl_aep_in({ month: monthYear(st.aep!.start) }), m.bld_hl_aep_in_body(), src("aep"), m.bld_hl_go_program(), 91);
  if (/unsafe/i.test(st.facade?.status ?? ""))
    add("facade", "worse", "facade", st.facade!.filed ? m.bld_hl_facade_title_when({ month: monthYear(st.facade!.filed) }) : m.bld_hl_facade_title(),
      say(m.bld_hl_facade_found(), /unsafe/i.test(st.facade!.prior ?? "") && m.bld_hl_facade_prior(), m.bld_hl_facade_must()), src("facade"), m.bld_hl_go_facade(), 86);
  if (st.lead?.class === "lead" || st.lead?.class === "galvanized")
    add("lead", "worse", "water", st.lead.class === "lead" ? m.bld_hl_lead_lead() : m.bld_hl_lead_galv(), m.bld_hl_lead_body(), src("lead"), m.bld_hl_go_lead(), st.lead.class === "lead" ? 80 : 62);
  if (running(st.heat) && st.heat!.start)
    add("heat-sensor", "worse", "winter heat", m.bld_hl_sensor_title({ month: monthYear(st.heat!.start) }), m.bld_hl_sensor_body(), src("heat"), m.bld_hl_go_program(), 78);
  if (running(st.ucp) && st.ucp!.issued)
    add("ucp", "worse", "leaks and mold", m.bld_hl_ucp_title({ month: monthYear(st.ucp!.issued) }), m.bld_hl_ucp_body(), src("ucp"), m.bld_hl_go_program(), 76);
  if (st.watch?.deed) {
    const w = st.watch;
    add("watch", "typical", "new owner", m.bld_hl_watch_title({ month: monthYear(w.deed!) }),
      w.cap_rate != null && w.boro_cap_rate != null ? m.bld_hl_watch_cap({ cap: num(w.cap_rate), boro: num(w.boro_cap_rate) }) : m.bld_hl_watch_body(), src("watch"), m.bld_hl_go_watch(), 72);
  }
  if (st.conh?.added)
    add("conh", "typical", "landlord", m.bld_hl_conh_title(), m.bld_hl_conh_body({ month: monthYear(st.conh.added) }), src("conh"), m.bld_hl_go_program(), 58);
  if ((st.boiler?.defects ?? 0) > 0) {
    const b = st.boiler!;
    add("boiler", "worse", "winter heat",
      (b.boilers ?? 1) > 1 ? m.bld_hl_boiler_some({ count: b.defects!, n: count(b.defects!), of: count(b.boilers!) }) : m.bld_hl_boiler_one(),
      b.latest ? m.bld_hl_boiler_body_when({ month: monthYear(b.latest) }) : m.bld_hl_boiler_body(), src("boiler"), m.bld_hl_go_boiler(), 54);
  }
  if (st.shed?.since && yearsTo(st.shed.since, end) >= 1) {
    const y = Math.floor(yearsTo(st.shed.since, end));
    add("shed", "typical", "sidewalk shed", m.bld_hl_shed_title({ month: monthYear(st.shed.since) }), say(y >= 2 && m.bld_hl_shed_years({ n: y }), m.bld_hl_shed_body()), src("shed"), m.bld_hl_go_shed(), 44 + Math.min(y, 8));
  }
  const lm = st.landmark;
  if (lm?.landmark)
    add("landmark", "typical", "history", m.bld_hl_lm_title({ name: lm.landmark }), say(lm.style || lm.built ? styleBuilt(lm.style, lm.built) : null, m.bld_hl_lm_body()), src("landmark"), m.bld_hl_go_landmark(), 46);
  else if (lm?.district && !/individual landmark/i.test(lm.district))
    add("landmark", "typical", "history", m.bld_hl_lm_district({ name: lm.district.replace(/\s+historic district$/i, "") }), say(lm.style ? styleBuilt(lm.style, lm.built) : null, m.bld_hl_lm_body()), src("landmark"), m.bld_hl_go_landmark(), 42);
  return out;
}

export function inPage(bbl: string, hs: Headline[]): Headline[] {
  const self = `/b/${bbl}#`;
  return hs.map((h) => (h.href.startsWith(self) ? { ...h, href: h.href.slice(self.length - 1) } : h));
}

export function candidates(f: HomeFacts): Headline[] {
  const { out, add } = collector();
  const { lot, bbl, end } = f, homes = lot.u ?? 0, kind = housingKind(lot), who = ownerWord(kind);

  if (kind === "none") {
    const words = USE[getLocale()], use = words[(lot.c ?? "").toUpperCase()[0] ?? ""] ?? words[""]!;
    add("kind", "typical", "this lot", homes ? m.bld_hl_kind_mainly({ count: homes, n: count(homes), use: use.replace(/^not /, "") }) : m.bld_hl_kind_nobody({ use }), m.bld_hl_kind_body(), "#facts", m.bld_hl_go_facts(), 99);
  } else if (kind === "public" && privatelyRun(lot, end))
    add("kind", "typical", "public housing", m.bld_hl_pact_title(), m.bld_hl_pact_body(), "https://www.nyc.gov/site/nycha/about/pact.page", m.bld_hl_go_pact(), 95);
  else if (kind === "public")
    add("kind", "typical", "public housing", m.bld_hl_nycha_title(), m.bld_hl_nycha_body(), "https://www.nyc.gov/site/nycha/residents/mynycha.page", m.bld_hl_go_nycha(), 95);
  else if (kind === "coop" && homes >= 6)
    add("kind", "typical", "ownership", m.bld_hl_coop_title(), m.bld_hl_coop_body(), "#facts", m.bld_hl_go_facts(), 52);
  else if (kind === "condo" && homes >= 6 && !(homes >= 20 && f.deeds?.units?.sold != null && f.deeds.units.sold < homes * CONDO_SOLD_SHARE))
    add("kind", "typical", "ownership", m.bld_hl_condo_title(), m.bld_hl_condo_body(), "#facts", m.bld_hl_go_facts(), 50);

  const c = f.open?.c ?? 0;
  if (c > 0) {
    const named = (f.worst ?? []).filter((w) => w.cls === "C"), all = named.length >= c;
    const recent = all ? named.filter((w) => w.issued && Date.now() - Date.parse(w.issued) < 62 * 864e5).length : 0;
    const years = named.map((w) => Number(w.issued?.slice(0, 4))).filter((y) => y > 1900);
    const stale = all && years.length === named.length && years.length > 0 && Math.max(...years) <= monthOf(end).year - OLD_RECORD_YEARS;
    const few = homes >= 200 && c * 200 < homes, complex = !few && homes >= COMPLEX_HOMES;
    const dense = homes < HAZARD_SMALL || (homes ? (c * 100) / homes : HAZARD_DENSE) >= HAZARD_DENSE;
    const topic = hazardTopicOf(f.worst)?.topic;
    const newest = named.reduce((a, w) => (w.issued != null && w.issued > a ? w.issued : a), "");
    const fresh = years.length < named.length || newest === "" || yearsTo(newest, end) <= 1;
    const lo = Math.min(...years), hi = Math.max(...years);
    const openAll = m.bld_hl_open_in_all({ count: f.open!.all, n: count(f.open!.all) }), goOpen = m.bld_hl_go_open({ count: f.open!.all, n: count(f.open!.all) });
    if (stale)
      add("hazard", "typical", "old records", m.bld_hl_hz_stale({ count: c, n: count(c), range: lo === hi ? String(lo) : m.bld_hl_years_range({ a: lo, b: hi }) }), say(m.bld_hl_hz_never_closed({ count: c }), m.bld_hl_hz_ask({ who }), openAll), "#card", goOpen, 48);
    else
      add("hazard", "worse", fresh ? "right now" : "still open", hazardTitle({ c, homes, across: few || complex, worst: f.worst, all }),
        say(recent ? m.bld_hl_hz_unfixed_recent({ count: c, who, recent: count(recent) }) : m.bld_hl_hz_unfixed({ count: c, who }),
          few ? m.bld_hl_hz_few({ n: count(Math.round(homes / c)) }) : complex ? m.bld_hl_hz_complex({ n: count(Math.max(1, Math.round(homes / c))) }) : m.bld_hl_class_c_means(), openAll),
        "#card", goOpen, few ? 70 + Math.min(c, 10) : dense ? 92 + Math.min(c, 10) + (topic ? 4 : 0) : 78 + (topic ? 4 : 0));
  }

  const hp = lot.e[HEAT_CAT];
  if (hp?.length) {
    const cur = seasonOf(end), last = (cur ?? monthOf(end).year - 1) - (cur != null ? 1 : 0);
    const n = seasonCount(hp, last, end), nowN = cur != null ? seasonCount(hp, cur, end) : 0, per100 = homes ? (n * 100) / homes : n;
    if (n >= 3 && per100 >= 5)
      add("heat", "worse", "winter heat", m.bld_hl_heat_title({ count: n, n: count(n) }),
        say(per100 >= HEAT_A_LOT ? (nowN ? m.bld_hl_heat_lot_now({ count: nowN, now: count(nowN) }) : m.bld_hl_heat_lot())
          : (nowN ? m.bld_hl_heat_one_in_now : m.bld_hl_heat_one_in)({ count: nowN, x: String(Math.max(2, Math.round(100 / per100))), now: count(nowN) }), m.bld_hl_heat_rule()),
        "#lane-hpdcomp", m.bld_hl_go_heat(), per100 >= HEAT_A_LOT ? 70 + Math.min(per100, 40) / 2 : 52 + per100);
  }

  const ev = lot.e.evict;
  if (ev?.length && homes >= 3 && kind !== "none") {
    const n = laneSum(ev, end - 35, end), per100 = (n * 100) / homes;
    let last = -Infinity;
    for (let i = 0; i < ev.length; i += 2) if (ev[i + 1]! > 0 && ev[i]! <= end) last = Math.max(last, ev[i]!);
    if (n >= 2 && per100 >= EVICT_MANY)
      add("evict", "worse", "evictions", m.bld_hl_evict_title({ count: n, n: count(n), when: when(last, end) }),
        say(per100 >= EVICT_MANY * 2 ? m.bld_hl_evict_19() : m.bld_hl_evict_9(), m.bld_hl_evict_lawyer()),
        "#lane-evict", m.bld_hl_go_evict(), per100 >= EVICT_MANY * 2 ? 82 : 72);
  }

  const ratAgo = f.rat?.lastRats != null ? end - f.rat.lastRats : Infinity;
  if (f.rat && f.rat.rats > 0 && f.rat.lastRats != null && (f.rat.n >= 3 || ratAgo <= 6))
    add("rats", "worse", "pests", m.bld_hl_rats_title({ count: f.rat.n, n: count(f.rat.n), rats: count(f.rat.rats), when: when(f.rat.lastRats, end) }),
      f.bed?.units ? m.bld_hl_rats_bed({ count: f.bed.units, n: count(f.bed.units) }) : m.bld_hl_rats_body(),
      "#lane-rodent", m.bld_hl_go_rats(), ratAgo <= 6 ? 84 : ratAgo <= 18 ? 64 : 48);
  else if (f.bed && f.bed.units > 0 && homes)
    add("bedbugs", "worse", "pests", m.bld_hl_bed_title({ count: f.bed.units, n: count(f.bed.units) }), m.bld_hl_bed_body({ when: when(f.bed.m, end) }),
      "#lane-bedbug", m.bld_hl_go_bed(), 50 + Math.min((f.bed.units / homes) * 200, 20));

  if (f.stab && kind !== "public" && kind !== "none" && f.stab.last.year >= monthOf(end).year - STAB_STALE_YEARS) {
    const { peak, last } = f.stab, lost = peak.units - last.units, shown = homes ? Math.min(last.units, homes) : last.units;
    if (lost >= 5 && last.units <= peak.units * 0.8 && youngPeak(f.stab, lot.y))
      add("stab-lost", "typical", "rent", m.bld_hl_stab_young({ count: shown, n: count(shown), year: last.year, peak: count(peak.units), first: peak.year }),
        say(m.bld_hl_stabilized_means(), m.bld_hl_stab_young_body()), "#stabilized", m.bld_hl_go_stab_years(), 62);
    else if (lost >= 5 && last.units <= peak.units * 0.8)
      add("stab-lost", "worse", "rent", last.units === 0 ? m.bld_hl_stab_none_now({ count: peak.units, n: count(peak.units), year: peak.year }) : m.bld_hl_stab_lost({ count: lost, n: count(lost), year: peak.year }),
        m.bld_hl_stab_lost_body({ peak: count(peak.units), first: peak.year, last: count(last.units), year: last.year }), "#stabilized", m.bld_hl_go_stab_years(), 80 + Math.min(lost / Math.max(peak.units, 1), 1) * 10);
    else if (last.units > 0 && homes >= 6)
      add("stab", "better", "rent", shown >= homes ? m.bld_hl_stab_all() : shown >= homes * 0.9 ? m.bld_hl_stab_nearly() : shown >= homes / 2 ? m.bld_hl_stab_most() : m.bld_hl_stab_some({ count: shown, n: count(shown) }),
        say(m.bld_hl_stab_of({ n: count(shown), homes: count(homes), year: last.year }), m.bld_hl_stabilized_means()), "#stabilized", m.bld_hl_go_stab_check(), 56 + (shown / homes) * 10);
  }

  if (f.sale && kind !== "public" && kind !== "coop" && kind !== "condo")
    add("sale", "typical", "new owner", f.sale.ago <= 1 ? m.bld_hl_sale_last_month() : m.bld_hl_sale_months({ n: f.sale.ago }),
      f.sale.construction ? m.bld_hl_sale_odds_built({ count: f.sale.construction, n: count(f.sale.construction), x: Math.round(f.sale.odds * 10) }) : m.bld_hl_sale_odds({ x: Math.round(f.sale.odds * 10) }),
      "#sold", m.bld_hl_go_sale(), 74);

  const whole = f.sale || kind === "public" || kind === "coop" || kind === "condo" || homes < 3 ? undefined
    : f.deeds?.sales?.find(([d, usd, , pct]) => (pct == null || pct >= 100) && usd > NOMINAL_DEED && !partialSale(usd, homes) && yearsTo(d, end) <= WHOLE_SALE_YEARS);
  if (whole) {
    const [d, usd, lots] = whole, fresh = yearsTo(d, end) <= NEW_OWNER_YEARS;
    add("sold", "typical", fresh ? "new owner" : "owner",
      lots > 1 ? m.bld_hl_sold_for_with({ count: lots - 1, n: count(lots - 1), month: monthYear(d), usd: usdWords(usd) }) : m.bld_hl_sold_for({ month: monthYear(d), usd: usdWords(usd) }),
      say(fresh && m.bld_hl_sold_new(), m.bld_hl_sold_timeline()), "#life", m.bld_hl_go_deeds(), yearsTo(d, end) <= WHOLE_SALE_YEARS / 2 ? 66 : 58);
  }

  if (f.planned && f.planned.distM <= 250) {
    const p = f.planned, lower = lot.f != null && p.stories <= lot.f;
    add("planned", "typical", "next door",
      (p.status === "permitted" ? m.bld_hl_plan_permitted : m.bld_hl_plan_approved)({ a: aOrAn(p.stories), stories: count(p.stories), dist: count(p.distM), side: sideWord(p.side) }),
      kind === "none" ? m.bld_hl_plan_nearby() : lower ? (p.stories === lot.f ? m.bld_hl_plan_same({ stories: count(p.stories) }) : m.bld_hl_plan_lower({ stories: count(p.stories), floors: count(lot.f ?? 0) })) : m.bld_hl_plan_light(),
      "#sunlight", m.bld_hl_go_planned(), 86 - p.distM / 10 - (lower ? 25 : 0));
  }

  if (f.flood) {
    const r = femaRank(f.flood.fema), sr = stormRank(f.flood.storm), sandy = !!f.flood.sandy, part = f.flood.sandy === "part", fh = `/compare?e=lot:${bbl}&at=flood`;
    if (r <= 1)
      add("flood", "worse", "flood", r === 0 ? m.bld_hl_flood_v() : m.bld_hl_flood_a(), say(sandy ? (part ? m.bld_hl_flood_odds_sandy_part() : m.bld_hl_flood_odds_sandy()) : m.bld_hl_flood_odds(), m.bld_hl_flood_insurance()), fh, m.bld_hl_go_flood(), sandy ? 84 : 82);
    else if (sandy)
      add("sandy", "worse", "flood", part ? m.bld_hl_sandy_part() : m.bld_hl_sandy_lot(),
        say(r === 2 ? (part ? m.bld_hl_sandy_500_part() : m.bld_hl_sandy_500()) : part ? m.bld_hl_sandy_out_part() : m.bld_hl_sandy_out(), m.bld_hl_flood_insurance()), fh, m.bld_hl_go_flood(), 80);
    else if (sr != null && sr <= 1)
      add("storm", "worse", "flood", STORMS[sr]!(), say(r === 2 ? m.bld_hl_storm_500() : m.bld_hl_storm_sea(), m.bld_hl_storm_low()), fh, m.bld_hl_go_flood(), 72);
  }

  const sun = f.sun ? sunHeadline(bbl, f.sun) : null;
  if (sun) out.push(sun);

  const rec = f.network?.record;
  if (rec?.ranked && rec.pct != null && f.network!.n >= 3) {
    if (rec.pct >= 80)
      add("landlord", "worse", "landlord", m.bld_hl_landlord_worse({ n: count(f.network!.n), pct: rec.pct }), m.bld_hl_landlord_worse_body({ v: count(rec.violations), homes: count(rec.homes) }), "#network", m.bld_hl_go_landlord(), 60 + (rec.pct - 80) / 2);
    else if (rec.pct <= 15)
      add("landlord", "better", "landlord", m.bld_hl_landlord_better({ pct: 100 - rec.pct }), m.bld_hl_landlord_better_body({ n: count(f.network!.n), homes: count(f.network!.units) }), "#network", m.bld_hl_go_landlord(), 38);
  }

  const s = f.school;
  if (kind !== "none" && s?.ela && s.math && s.ela[1] != null && s.math[1] != null) {
    const up = s.ela[0] - s.ela[1] >= 0.1 && s.math[0] - s.math[1] >= 0.1, down = s.ela[1] - s.ela[0] >= 0.1 && s.math[1] - s.math[0] >= 0.1;
    if (up || down)
      add("school", up ? "better" : "typical", "school", (up ? m.bld_hl_school_above : m.bld_hl_school_below)({ name: s.name }), m.bld_hl_school_body(), `/compare?e=lot:${bbl}&at=schools`, m.bld_hl_go_school(), up ? 36 : 40);
  }

  const lmYear = Number(/\d{4}/.exec(f.status?.landmark?.built ?? "")?.[0]);
  if (kind !== "none" && lot.y && lot.y >= 1700 && lot.y < 1904 && !(lmYear && lmYear < lot.y))
    add("age", "typical", "history", (lot.y < 1898 ? m.bld_hl_age_city : m.bld_hl_age_subway)({ year: lot.y }), m.bld_hl_age_body({ n: monthOf(end).year - lot.y }), "#facts", m.bld_hl_go_facts(), 34);

  const recent = (["hpdviol", "hpdcomp", "ecb", "dobcomp"] as const).reduce((a, k) => a + laneSum(lot.e[k], end - 11, end), 0);
  if (homes >= 3 && kind !== "public" && kind !== "none" && recent === 0 && !f.open?.all)
    add("quiet", "better", "record", m.bld_hl_quiet_title(), m.bld_hl_quiet_body(), "#strip", m.bld_hl_go_quiet(), 44);

  if (f.status) out.push(...statusCandidates(f.status, end, homes, kind));
  if (f.subway) out.push(...subwayCandidates(f.bbl, f.subway));
  return inPage(f.bbl, out);
}

export function diverse(sorted: Headline[]): Headline[] {
  const seen: Record<string, number> = {};
  const at = (h: Headline) => {
    const k = (seen[h.tag] = (seen[h.tag] ?? -1) + 1);
    return h.score >= URGENT ? h.score : h.score - REPEAT_TOPIC * k;
  };
  return sorted.map((h) => [h, at(h)] as const).sort((a, b) => b[1] - a[1]).map(([h]) => h);
}
export const bestFirst = (hs: Headline[]) => diverse([...hs].sort((a, b) => b.score - a.score));
export function homeHeadlines(f: HomeFacts, n = 6, maxWorse = 4): Headline[] {
  return pickHeadlines(bestFirst(candidates(f)), n, maxWorse);
}

export function homeOf(
  v: Omit<BuildingView, "home">,
  nearby: NearbyRow[] | null = null,
  deeds: LotDeeds | null = null,
): { pool: Headline[]; basics: Basics; better?: { here: number; list: Better[]; vs?: BetterVs } | null } {
  const { lot } = v, end = Math.max(...v.meta.lanes.map((l) => l.last ?? 0), monthIndex(2011, 1)), near = v.near;
  const es = near?.schools.find((z) => z.level === "es")?.info[0];
  const st = stabilized(lot), open = openCounts(lot, v.openViol?.open), rat = rodents(lot, end - 35, end);
  const pool = bestFirst(candidates({
    bbl: v.bbl, lot, end, open, worst: v.openViol?.worst ?? null, rat, bed: lastBedbug(lot), stab: st,
    planned: v.planned?.[0] ?? null, sale: saleWatch(lot, end), flood: near?.flood ?? null,
    school: es ? { name: es.name, ...(es.m.ela ? { ela: es.m.ela } : {}), ...(es.m.math ? { math: es.m.math } : {}) } : null,
    station: near?.station ?? null, network: v.network ? { n: v.network.n, units: v.network.units, record: v.network.record ?? null } : null,
    status: v.status ?? null, subway: v.subway ?? null, deeds,
  })).slice(0, 24);
  const diff = es?.m.ela && es.m.math && es.m.ela[1] != null && es.m.math[1] != null
    ? es.m.ela[0] - es.m.ela[1] + (es.m.math[0] - es.m.math[1]) : null;
  const better = nearby && lot.lon != null && lot.lat != null
    ? betterNearby({ bbl: v.bbl, at: [lot.lon, lot.lat], homes: lot.u ?? 0, hpd: laneSum(lot.e.hpdviol, end - 35, end), openC: open.c, rats: rat.rats, stabilized: (st?.last.units ?? 0) > 0 }, nearby)
    : null;
  return {
    pool,
    better: better?.list.length ? { here: better.here, vs: better.vs, list: better.list.map((b) => ({ ...b, address: prettyAddress(b.address) ?? b.address })) } : null,
    basics: {
      station: near?.station ?? null,
      school: es && housingKind(lot) !== "none" ? { name: es.name, above: diff == null || Math.abs(diff) < 0.2 ? null : diff > 0 } : null,
      landlord: v.network ? { name: landlordName(lot.o, v.network) ?? "", href: `/o/${v.network.id}`, sub: m.bld_hl_landlord_sub({ n: count(v.network.n), homes: count(v.network.units) }) } : null,
    },
  };
}
