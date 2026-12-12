// What a building is right now: energy grade, landmarks/historic district, vacate orders, sidewalk
// sheds, facades (FISP), boilers, elevators, cooling towers, HPD problem-building programs (AEP,
// UCP, Heat Sensors, Speculation Watch List, CONH), Certificates of Occupancy, HPD registrations,
// J-51/421-a tax breaks, CommonPlace/LL84 complex names, street trees, and DEP lead service lines.
// Sparse per-tax-block files ({ v, lots: { bbl: { fact } } }) + index.json. Person names never read.
import { blockOf } from "@bludhaven/schema/building";
import { pullSocrataRows, type Want } from "../io/fetch";
import { bblOf, clean, isoDay, num, str } from "../io/fields";
import { log } from "../log";
import { isFresh, openStore, publishLotBlocks, readPubJson } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { binMap, condoFolder, condoMap } from "../sources/points/refs";
import { benchmarkPlaces, LL84_WANT, ll84Where, PLACE_SOURCES } from "./placenames";

export { binMap, condoFolder, condoMap };

/** Rebuild at most this often unless asked (`--full`): every build rewrites every block file. */
export const STATUS_EVERY_DAYS = 7;

type Row = Record<string, unknown>;
type Fact = Record<string, string | number | boolean | null | unknown[]>;

interface StatusSource {
  key: string;
  id: string;
  name: string;
  want: Want;
  where?: (c: Record<string, string>) => string;
  reduce: (rows: Row[]) => Fact | null;
  fields: Record<string, string>;
  condo?: boolean;
}

const text = (v: unknown, max = 120) => clean(v, max, /^0$/);
const day = isoDay;
const yes = (v: unknown) => /^(y|yes|true|1)$/i.test(str(v).trim());

// ── Declarative row combinators ──────────────────────────────────────────────────────────────────

/** Pick the row with the greatest string key (ties keep the first), then map it to a Fact. */
const latestRow =
  (by: (r: Row) => string | null, map: (r: Row, all: Row[]) => Fact | null) =>
  (rows: Row[]): Fact | null => {
    let best: Row | undefined, bestK = "";
    for (const r of rows) {
      const k = by(r) ?? "";
      if (!best || k > bestK) { best = r; bestK = k; }
    }
    return best ? map(best, rows) : null;
  };

/** Keep the latest row per group key (by `by`). */
const latestBy = (rows: Row[], key: (r: Row) => string, by: (r: Row) => string | null) => {
  const per = new Map<string, Row>();
  for (const r of rows) {
    const k = key(r) || "?";
    const was = per.get(k);
    if (!was || str(by(r)) > str(by(was))) per.set(k, r);
  }
  return [...per.values()];
};

/** Sorted ISO date range `[oldest, latest]` across rows (both null when no valid dates exist). */
const dateRange = (rows: Row[], pick: (r: Row) => string | null): [oldest: string | null, latest: string | null] => {
  const ds = rows.map(pick).filter((d): d is string => !!d).sort();
  return [ds[0] ?? null, ds.at(-1) ?? null];
};

/** Filter to active rows and summarize; returns null when none match. */
const activeCount =
  (pred: (r: Row) => boolean, build: (active: Row[], all: Row[]) => Fact | null) =>
  (rows: Row[]): Fact | null => {
    const act = rows.filter(pred);
    return act.length ? build(act, rows) : null;
  };

/** Local Law 33's letter from an ENERGY STAR score: A 85+, B 70–84, C 55–69, D below 55. */
export function energyGrade(score: number | null) {
  return score === null ? null : score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";
}

/** DEP's service-line materials, worst first. */
export const LEAD_RANK = ["lead", "galvanized", "unknown", "non-lead"] as const;
export function leadClass(material: unknown): (typeof LEAD_RANK)[number] | null {
  const m = str(material).toLowerCase();
  if (!m) return null;
  if (/non[- ]?lead|not lead|copper|plastic|ductile|cast iron/.test(m)) return "non-lead";
  if (/galvanized/.test(m)) return "galvanized";
  if (/unknown/.test(m)) return "unknown";
  if (/lead/.test(m)) return "lead";
  return null;
}

export const STATUS_EXPECT: Expectations = {
  lots: { range: [700_000, 900_000], why: "PLUTO has about 857,000 tax lots" },
  sheds_up: { range: [3_000, 10_000], why: "DOB lists about 8,000 active shed permits, on about 5,700 lots (Nov 2026)" },
  landmarks: { range: [900, 2_500], why: "LPC has designated about 1,450 individual landmarks" },
  historic_district: { range: [25_000, 45_000], why: "LPC counts about 38,000 designated properties, most in historic districts" },
  facade_lots: { range: [8_000, 20_000], why: "FISP covers the roughly 16,000 buildings over six stories" },
  energy_lots: { range: [20_000, 45_000], why: "Local Law 84 covers about 30,000 properties" },
  elevator_lots: { range: [20_000, 60_000], why: "DOB tracks about 85,000 elevator devices" },
  tower_lots: { range: [1_500, 5_000], why: "DOHMH has about 5,000 registered cooling towers" },
  vacate_open: { range: [500, 10_000], why: "HPD has issued about 9,000 vacate orders in all" },
  aep_active: { range: [100, 2_000], why: "HPD selects about 250 buildings a year for AEP" },
  taxbreak_lots: { range: [15_000, 80_000], why: "DOF's roll lists about 17,000 J-51 and 47,000 421-a lots or condo units" },
  named_lots: { range: [500, 4_000], why: "the city's CommonPlace file names about 3,000 residential complexes and buildings" },
  complex_lots: { range: [300, 15_000], why: "benchmarking names about 400 housing complexes of 300 homes or more, most on a few lots" },
  tree_lots: { range: [150_000, 600_000], why: "the 2015 census counted 683,788 street trees, 98.6% tied to a lot" },
  lead_or_galvanized: { range: [50_000, 250_000], why: "DEP's inventory lists on the order of 100,000+ lead or galvanized lines" },
};

/** DOF exemption codes for J-51 and 421-a. Both require rent stabilization while the benefit runs, for rentals. */
export const TAX_BREAKS: Record<string, [program: "J-51" | "421-a", label: string]> = {
  "1920": ["J-51", "J51"],
  "5110": ["421-a", "421A 10 YR NO CAP"],
  "5113": ["421-a", "421A 15 YR NO CAP"],
  "5114": ["421-a", "421A 25 YR NO CAP"],
  "5116": ["421-a", "421A 20 YR NO CAP"],
  "5117": ["421-a", "421A 10 YR CAP"],
  "5118": ["421-a", "421A 15 YR CAP"],
  "5119": ["421-a", "421A 25 YR PLUS 10 YR EXT"],
  "5120": ["421-a", "421A 20 YR PLUS 15 YR EXT"],
  "5121": ["421-a", "421A 35YR WITH AFF HOUSING PCT"],
  "5122": ["421-a", "421A 20YR WITH 65000 CAP"],
  "5123": ["421-a", "421A 35 YR"],
};

export function taxBreaksOf(rows: Row[]) {
  const year = Math.max(...rows.map((r) => num(r.year) ?? 0));
  if (!year) return null;
  const per = new Map<string, { start: number | null; end: number | null; units: Set<string> }>();
  for (const r of rows) {
    if (num(r.year) !== year) continue;
    const code = str(r.code).trim();
    if (!TAX_BREAKS[code]) continue;
    const start = num(r.start), n = num(r.years);
    const end = start !== null && n !== null && n > 0 ? start + n - 1 : null;
    const p = per.get(code) ?? { start, end, units: new Set<string>() };
    if (start !== null && (p.start === null || start < p.start)) p.start = start;
    if (end !== null && (p.end === null || end > p.end)) p.end = end;
    p.units.add(str(r.bbl) || bblOf(r.boro, r.block, r.lotno) || "?");
    per.set(code, p);
  }
  if (!per.size) return null;
  const programs = [...per].sort(([a], [b]) => a.localeCompare(b)).map(([code, p]) => [TAX_BREAKS[code]![0], code, TAX_BREAKS[code]![1], p.start, p.end, p.units.size]);
  return { year, programs, ends: Math.max(...[...per.values()].map((p) => p.end ?? 0)) || null };
}

export const todayIso = () => new Date().toISOString().slice(0, 10);

export function shedPermitLive(r: Row, today = todayIso()) {
  const exp = day(r.expires);
  return /permit issued/i.test(str(r.status)) && !!exp && exp > today;
}

export function shedsOf(rows: Row[], today = todayIso()) {
  const jobs = new Map<string, Row[]>();
  for (const r of rows) (jobs.get(str(r.job) || "?") ?? jobs.set(str(r.job) || "?", []).get(str(r.job) || "?")!).push(r);
  const up = [...jobs]
    .filter(([, rs]) => rs.some((r) => shedPermitLive(r, today)))
    .map(([job, rs]) => ({ job, since: dateRange(rs, (r) => day(r.issued))[0], expires: dateRange(rs, (r) => day(r.expires))[1] }))
    .sort((x, y) => str(x.since).localeCompare(str(y.since)));
  return up.length ? { since: up[0]!.since, jobs: up.length, job: up[0]!.job.slice(0, 30), expires: up[0]!.expires } : null;
}

export function vacateOpen(r: Row) {
  const eff = day(r.effective), res = day(r.rescinded);
  return !res || (!!eff && res < eff);
}

export function bblsIn(v: unknown) {
  return [...new Set(str(v).split(/[;,/&]|\s+and\s+/i).map((s) => s.replace(/\.0+$/, "").replace(/\D/g, "")).filter((s) => /^[1-5]\d{9}$/.test(s)))];
}

export function energyOf(rows: Row[]): Fact | null {
  const scored = rows.filter((x) => num(x.score) !== null);
  const pool = scored.length ? scored : rows.filter((x) => num(x.eui) !== null);
  if (!pool.length) return null;
  const year = (x: Row) => day(x.year)?.slice(0, 4) ?? "";
  const top = pool.reduce((m, x) => (year(x) > m ? year(x) : m), "");
  const lots = (x: Row) => Math.max(1, bblsIn(x.bbl).length);
  const r = pool.filter((x) => year(x) === top).sort((a, b) => lots(a) - lots(b) || (num(b.gfa) ?? 0) - (num(a.gfa) ?? 0))[0]!;
  const score = num(r.score), shared = lots(r);
  return { year: top || null, score, grade: energyGrade(score), eui: num(r.eui), type: text(r.type, 60), ...(shared > 1 ? { shared } : {}) };
}

export const STATUS_SOURCES: StatusSource[] = [
  {
    key: "energy", id: "5zyy-y8am", name: "Building Energy and Water Data Disclosure (Local Law 84)",
    want: { bbl: ["nyc_borough_block_and_lot", "nyc_borough_block_and_lot_bbl", "bbl_10_digits", "bbl"], year: ["year_ending", "calendar_year"], score: ["energy_star_score"], eui: ["site_eui_kbtu_ft", "site_eui_kbtu_ft2"], type: ["primary_property_type", "largest_property_use_type"], gfa: ["property_gfa_self_reported", "property_gfa_calculated"] },
    reduce: energyOf,
    fields: { year: "reporting year", score: "ENERGY STAR score, 1–100", grade: "Local Law 33 letter from the score (A–D)", eui: "site energy use, kBtu per sq ft", type: "primary property type", shared: "the score is for this many tax lots reported together (absent: this lot alone)" },
  },
  {
    key: "landmark", id: "gpmc-yuvp", name: "Individual Landmark and Historic District Building Database (LPC)",
    want: { bbl: ["bbl"], district: ["hist_dist"], lm: ["lm_new", "lm_orig"], built: ["date_combo"], style: ["style_prim"], use: ["use_orig"], material: ["mat_prim"], kind: ["build_type"] },
    reduce: (rows) => {
      const r = rows.find((x) => !/garage|outbuilding|shed|stable|carriage/i.test(str(x.kind))) ?? rows[0];
      const landmark = rows.map((x) => text(x.lm)).find(Boolean) ?? null;
      const district = rows.map((x) => text(x.district)).find(Boolean) ?? null;
      if (!r || (!landmark && !district)) return null;
      return { landmark, district, built: text(r.built, 30), style: text(r.style, 60), use: text(r.use, 60), material: text(r.material, 60) };
    },
    fields: { landmark: "individual landmark name, if one", district: "historic district, if in one", built: "LPC's construction date", style: "architectural style", use: "original use", material: "primary facade material" },
  },
  {
    key: "vacate", id: "tb8q-a3ar", name: "HPD Order to Repair/Vacate Orders",
    want: { bbl: ["bbl"], effective: ["vacate_effective_date"], rescinded: ["actual_rescind_date"], type: ["vacate_type"], reason: ["primary_vacate_reason"], units: ["number_of_vacated_units"] },
    reduce: (rows) => {
      const sorted = [...rows].sort((a, b) => str(day(b.effective)).localeCompare(str(day(a.effective))));
      const open = sorted.filter(vacateOpen);
      return {
        open: open.length, open_units: open.reduce((s, r) => s + (num(r.units) ?? 0), 0),
        orders: sorted.slice(0, 5).map((r) => [day(r.effective), text(r.type, 20), text(r.reason, 60), num(r.units), vacateOpen(r) ? null : day(r.rescinded)]),
        total: rows.length,
      };
    },
    fields: { open: "orders in force", open_units: "homes vacated by orders in force", orders: "[effective, type, reason, units, rescinded or null] newest first, up to 5", total: "orders ever" },
  },
  {
    key: "shed", id: "rbx6-tga4", name: "DOB NOW: Build – Approved Permits (sidewalk sheds)",
    want: { bbl: ["bbl"], boro: ["borough"], block: ["block"], lotno: ["lot"], bin: ["bin"], kind: ["work_type"], job: ["job_filing_number"], status: ["permit_status"], issued: ["issued_date"], expires: ["expired_date"] },
    where: (c) => `${c.kind} = 'Sidewalk Shed'`,
    reduce: (rows) => shedsOf(rows),
    fields: { since: "first permit of the oldest shed still up (when it went up; sheds are renewed yearly)", jobs: "sheds up now (jobs with a shed permit issued and not expired)", job: "the oldest one's DOB NOW job number", expires: "when its current permit expires" },
  },
  {
    key: "facade", id: "xubg-57si", name: "DOB NOW: Safety – Facades Compliance Filings (FISP)",
    want: { boro: ["borough"], block: ["block"], lotno: ["lot"], bin: ["bin"], cycle: ["cycle"], filed: ["filing_date", "submitted_on"], status: ["filing_status", "current_status"], prior: ["prior_status"] },
    reduce: latestRow((x) => `${String(num(x.cycle) ?? 0).padStart(3, "0")}|${day(x.filed) ?? ""}`, (r) => ({ cycle: num(r.cycle), filed: day(r.filed), status: text(r.status, 40), prior: text(r.prior, 40) })),
    fields: { cycle: "FISP cycle of the latest filing", filed: "its filing date", status: "SAFE, SWARMP (safe with a repair and maintenance program) or UNSAFE, as filed", prior: "the cycle before's status" },
  },
  {
    key: "boiler", id: "52dp-yji6", name: "DOB NOW: Safety Boiler",
    want: { bin: ["bin_number", "bin"], boiler: ["boiler_id"], inspected: ["inspection_date"], defects: ["defects_exist"], report: ["report_status"] },
    reduce: (rows) => {
      const last = latestBy(rows, (r) => str(r.boiler), (r) => day(r.inspected));
      const [oldest, latest] = dateRange(last, (r) => day(r.inspected));
      return latest ? { boilers: last.length, latest, oldest: oldest!, defects: last.filter((r) => yes(r.defects)).length } : null;
    },
    fields: { boilers: "boilers with an inspection report", latest: "newest inspection", oldest: "the stalest boiler's latest inspection (boilers are inspected yearly)", defects: "boilers whose latest report found defects" },
  },
  {
    key: "elevator", id: "e5aq-a4j2", name: "DOB NOW Elevator Safety Compliance",
    want: { bbl: ["bbl"], type: ["device_type"], status: ["device_status"], periodic: ["periodic_latest_inspection"], cat1: ["cat1_latest_report_filed"] },
    reduce: activeCount(
      (r) => /active/i.test(str(r.status)),
      (act) => {
        const [oldest, latest] = dateRange(act, (r) => day(r.periodic));
        const [cat1_oldest] = dateRange(act, (r) => day(r.cat1));
        return { devices: act.length, elevators: act.filter((r) => /elevator/i.test(str(r.type))).length, latest, oldest, cat1_oldest };
      },
    ),
    fields: { devices: "active devices (elevators, escalators, lifts)", elevators: "of which elevators", latest: "newest periodic inspection", oldest: "the stalest device's latest periodic inspection", cat1_oldest: "the stalest device's latest yearly (CAT1) test" },
  },
  {
    key: "tower", id: "y4fw-iqfr", name: "NYC Cooling Tower Registrations (DOHMH)",
    want: { bbl: ["bbl"], registered: ["date_registered"], active: ["activeequipment"], samples: ["sampledates"] },
    reduce: (rows) => {
      const towers = rows.reduce((s, r) => s + (num(r.active) ?? 0), 0);
      if (!towers) return null;
      const sampled = rows.flatMap((r) => str(r.samples).split(",").map((s) => day(s.trim())).filter((d): d is string => !!d)).sort().at(-1) ?? null;
      return { towers, registered: dateRange(rows, (r) => day(r.registered))[0], sampled };
    },
    fields: { towers: "active cooling towers (where Legionnaires' bacteria can grow; owners must test them)", registered: "first registered", sampled: "latest water sample" },
  },
  {
    key: "aep", id: "hcir-3275", name: "HPD Alternative Enforcement Program (AEP) buildings",
    want: { bbl: ["bbl"], start: ["aep_start_date"], status: ["current_status"], end: ["discharge_date"], viol: ["of_b_c_violations_at_start"], round: ["aep_round"] },
    reduce: latestRow((x) => day(x.start), (r, rows) => ({ start: day(r.start), status: text(r.status, 40), end: day(r.end), violations: num(r.viol), rounds: rows.length })),
    fields: { start: "when HPD put the building in AEP (its worst-buildings program)", status: "current status", end: "discharge date", violations: "B and C violations when it entered", rounds: "times selected" },
  },
  {
    key: "ucp", id: "xpbf-ithr", name: "HPD Underlying Conditions Program buildings",
    want: { bbl: ["bbl"], issued: ["order_issue_date"], status: ["current_status"] },
    reduce: latestRow((x) => day(x.issued), (r) => ({ issued: day(r.issued), status: text(r.status, 40) })),
    fields: { issued: "when HPD ordered the owner to fix the underlying cause of leaks or mold", status: "current status" },
  },
  {
    key: "heat", id: "h4mf-f24e", name: "HPD Heat Sensor Program buildings",
    want: { bbl: ["bbl"], start: ["program_start_date"], status: ["current_status"], end: ["discharge_date"] },
    reduce: latestRow((x) => day(x.start), (r) => ({ start: day(r.start), status: text(r.status, 40), end: day(r.end) })),
    fields: { start: "when the owner had to install heat sensors after repeated no-heat complaints", status: "current status", end: "discharge date" },
  },
  {
    key: "watch", id: "adax-9mit", name: "HPD Speculation Watch List",
    want: { bbl: ["bbl"], deed: ["deed_date"], price: ["price"], cap: ["cap_rate"], boro_cap: ["borough_cap_rate"] },
    reduce: latestRow((x) => day(x.deed), (r) => ({ deed: day(r.deed), price: num(r.price), cap_rate: num(r.cap), boro_cap_rate: num(r.boro_cap) })),
    fields: { deed: "the sale that put it on the list", price: "its price", cap_rate: "the sale's capitalization rate (low means the buyer expects rents to rise)", boro_cap_rate: "the borough's median rate" },
  },
  {
    key: "conh", id: "bzxi-2tsw", name: "HPD Certification of No Harassment (CONH) buildings",
    want: { bbl: ["bbl"], added: ["date_added"] },
    reduce: latestRow((x) => day(x.added), (r) => ({ added: day(r.added) })),
    fields: { added: "when it was listed: the owner must prove no tenant harassment before major work is permitted" },
  },
  {
    key: "cofo", id: "bs8b-p36w", name: "DOB Certificates of Occupancy",
    want: { bbl: ["bbl"], bin: ["bin", "bin_number"], boro: ["borough", "boro"], block: ["block"], lotno: ["lot"], issued: ["c_o_issue_date"], units: ["pr_dwelling_unit", "proposed_dwelling_units", "dwelling_units", "pr_dwelling_units"], type: ["job_type"], kind: ["issue_type", "c_of_o_status", "status"] },
    where: (c) => `${c.issued} IS NOT NULL`,
    reduce: latestRow(
      (x) => day(x.issued),
      (r, rows) => {
        const per = latestBy(rows, (x) => str(x.bin), (x) => day(x.issued));
        const counted = per.filter((x) => num(x.units) !== null);
        return { issued: day(r.issued), units: counted.length ? counted.reduce((n, x) => n + num(x.units)!, 0) : null, buildings: per.length, type: text(r.type, 30), kind: text(r.kind, 30), count: rows.length };
      },
    ),
    fields: { issued: "latest certificate of occupancy", units: "legal dwelling units: each building's latest certificate, summed over the lot's buildings", buildings: "buildings (BINs) with a certificate on record", type: "job type (NB new building, A1 major alteration)", kind: "final or temporary", count: "certificates on record" },
  },
  {
    key: "reg", id: "tesw-yqqr", name: "HPD Multiple Dwelling Registrations",
    want: { boro: ["boroid"], block: ["block"], lotno: ["lot"], end: ["registrationenddate"] },
    reduce: (rows) => { const end = dateRange(rows, (r) => day(r.end))[1]; return end ? { end } : null; },
    fields: { end: "the latest registration's end date (any building on the lot)" },
  },
  {
    key: "taxbreak", id: "muvi-b6kx", name: "DOF Property Exemption Detail (J-51 and 421-a)", condo: true,
    want: { bbl: ["parid"], boro: ["boro"], block: ["block"], lotno: ["lot"], year: ["year"], code: ["exmp_code"], start: ["benftstart"], years: ["no_years"] },
    where: (c) => `${c.year} >= '${new Date().getUTCFullYear()}' AND ${c.code} IN (${Object.keys(TAX_BREAKS).map((k) => `'${k}'`).join(",")})`,
    reduce: taxBreaksOf,
    fields: { year: "DOF tax year of the roll read", programs: "[program (J-51 or 421-a), DOF code, DOF's label, first benefit year, last benefit year, lots or condo units with it] per code", ends: "the last benefit year of any of them" },
  },
  {
    key: "named", id: "t95h-5fsr", name: "CommonPlace (residential complexes)",
    want: { bin: ["bin"], place: ["feature_name"], type: ["facility_type"] },
    where: (c) => `${c.type} = '1'`,
    reduce: (rows) => { const name = complexName(rows.map((r) => str(r.place))); return name ? { name } : null; },
    fields: { name: "the name people know the complex by, from the city's CommonPlace file" },
  },
  {
    key: "trees", id: "uvpi-gqnh", name: "2015 Street Tree Census (NYC Parks)",
    want: { bbl: ["bbl"], status: ["status"], health: ["health"], species: ["spc_common"], dbh: ["tree_dbh"] },
    reduce: (rows) => {
      const alive = rows.filter((r) => /alive/i.test(str(r.status)));
      const by = (h: string) => alive.filter((r) => str(r.health).toLowerCase() === h).length;
      const kinds = new Map<string, number>();
      for (const r of alive) { const k = text(r.species, 40); if (k) kinds.set(k, (kinds.get(k) ?? 0) + 1); }
      const species = [...kinds].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
      return { trees: alive.length, good: by("good"), fair: by("fair"), poor: by("poor"), dead: rows.length - alive.length, species, widest: Math.max(0, ...alive.map((r) => num(r.dbh) ?? 0)) || null };
    },
    fields: { trees: "living street trees the 2015 census tied to this lot", good: "of which in good health", fair: "fair", poor: "poor", dead: "dead trees and stumps", species: "the most common species", widest: "the widest trunk, inches at chest height" },
  },
  {
    key: "lead", id: "jqfp-uff7", name: "DEP Lead Service Line Location Coordinates",
    want: { bbl: ["tbbl", "bbl"], material: ["material"], record: ["record_ty"] },
    reduce: (rows) => {
      const rank = (r: Row) => { const c = leadClass(r.material); return c ? LEAD_RANK.indexOf(c) : LEAD_RANK.length; };
      const r = [...rows].sort((a, b) => rank(a) - rank(b))[0];
      return r ? { class: leadClass(r.material), material: text(r.material, 80), record: text(r.record, 40), lines: rows.length } : null;
    },
    fields: { class: "worst service line on the lot: lead, galvanized, unknown or non-lead", material: "DEP's wording", record: "how DEP knows (verified or not)", lines: "service lines DEP lists for the lot" },
  },
];

const ROMAN = /^(I|II|III|IV|V|VI|VII|VIII|IX|X)$/;
const SMALL = /^(OF|AND|AT|THE|ON|IN)$/;
const NOT_HOMES = /\b(CTR|CENTER|CENTRE|COMM|CHILD|DAY CARE|SCHOOL|CLINIC|OFFICE|MAINTENANCE|GARAGE|AUCTION|PLZ|PARKING)\b/;
const HOME_KIND = /\b(HOUSES|APARTMENTS|TOWERS|GARDENS|HOMES|VILLAGE|PLAZA|COURTS?|TERRACE|HALL|HOUSE)$/;
const word = (w: string, i: number) =>
  ROMAN.test(w) ? w : i > 0 && SMALL.test(w) ? w.toLowerCase() : w.toLowerCase().replace(/(^|-)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

export function complexName(labels: string[]): string | null {
  const votes = new Map<string, number>();
  for (const raw of labels) {
    const head = raw.toUpperCase().replace(/\s+/g, " ").split(/\/|,|\(/)[0]!.trim();
    if (NOT_HOMES.test(head)) continue;
    const named = head.replace(/\s+(BUILDING|BUILDIND|BLDG|BLD)\s+\S+$/, "");
    const words = named.split(" ");
    const whole = HOME_KIND.test(named) && !/^[\d#]/.test(words[words.length - 1]!);
    const cut = whole ? -1 : words.findIndex((w) => /^[\d#]/.test(w));
    const kept = (cut === -1 ? words : words.slice(0, cut)).filter(Boolean);
    while (kept.length && /^[-&]$/.test(kept[kept.length - 1]!)) kept.pop();
    if (cut !== -1) while (kept.length && /^(BUILDING|BUILDIND|BLDG|BLD|BLDGS|BUILDINGS|NO|NUMBER|GROUP)$/.test(kept[kept.length - 1]!)) kept.pop();
    if (!kept.length || kept.join("").replace(/[^A-Z]/g, "").length < 4) continue;
    const name = kept.map(word).join(" ");
    votes.set(name, (votes.get(name) ?? 0) + 1);
  }
  let best: string | null = null, n = 0;
  for (const [k, v] of votes) if (v > n || (v === n && best && k.length < best.length)) [best, n] = [k, v];
  return best;
}

export function lotsOf(r: Row, bins: Map<string, string>): string[] {
  const got = bblsIn(r.bbl);
  if (got.length) return got;
  const b = bblOf(r.boro, r.block, r.lotno);
  if (b) return [b];
  const viaBin = bins.get(str(r.bin).replace(/\.0+$/, "").trim());
  return viaBin ? [viaBin] : [];
}

export function lotColumn(c: Record<string, string>) {
  return c.bbl ?? (c.boro && c.block && c.lotno ? c.block : null) ?? c.bin ?? null;
}

export function factsOf(s: StatusSource, rows: Row[], bins: Map<string, string>, fold?: (unit: string) => string | undefined) {
  const by = new Map<string, Row[]>();
  for (const r of rows)
    for (const u of lotsOf(r, bins)) {
      const b = (s.condo && fold?.(u)) || u;
      (by.get(b) ?? by.set(b, []).get(b)!).push(r);
    }
  const out = new Map<string, Fact>();
  for (const [b, rs] of by) { const f = s.reduce(rs); if (f) out.set(b, f); }
  return out;
}

export async function buildLotStatus(opts: { full?: boolean; accept?: boolean } = {}) {
  const store = openStore();
  if (!opts.full) {
    const fresh = await isFresh(store, "lotstatus", STATUS_EVERY_DAYS);
    if (fresh) return log(`lotstatus: built ${fresh.slice(0, 10)}, under ${STATUS_EVERY_DAYS} days ago; skipping (--full to force)`);
  }
  const bins = await binMap();
  let fold: ((unit: string) => string | undefined) | undefined;
  const lots = new Map<string, Record<string, Fact>>();
  const sources: Record<string, { id: string; name: string; as_of: string; lots: number; fields: Record<string, string> }> = {};
  const failed: string[] = [];
  for (const s of STATUS_SOURCES) {
    let got;
    try {
      got = await pullSocrataRows(s.id, s.want, (c) => {
        const col = lotColumn(c);
        if (!col) throw new Error(`${s.id}: no bbl, borough/block/lot or BIN column`);
        return s.where?.(c) ?? `${col} IS NOT NULL`;
      });
    } catch (e) {
      log(`lotstatus: ${s.key} (${s.id}) skipped: ${(e as Error).message.slice(0, 200)}`);
      failed.push(s.key);
      continue;
    }
    const facts = factsOf(s, got.rows, bins, s.condo ? (fold ??= await condoMap()) : undefined);
    for (const [b, f] of facts) (lots.get(b) ?? lots.set(b, {}).get(b)!)[s.key] = f;
    sources[s.key] = { id: s.id, name: s.name, as_of: got.stamp, lots: facts.size, fields: s.fields };
    log(`lotstatus: ${s.key} ${got.rows.length.toLocaleString()} rows -> ${facts.size.toLocaleString()} lots (columns ${Object.entries(got.cols).map(([k, v]) => `${k}=${v}`).join(", ")})`);
  }
  try {
    const got = await pullSocrataRows(PLACE_SOURCES.ll84.id, LL84_WANT, ll84Where);
    let n = 0;
    for (const p of benchmarkPlaces(got.rows))
      for (const b of p.lots ?? (p.b ? [p.b] : [])) { (lots.get(b) ?? lots.set(b, {}).get(b)!).complex = { name: p.n }; n++; }
    sources.complex = {
      id: PLACE_SOURCES.ll84.id, name: "Energy and Water Data Disclosure (Local Law 84), housing complexes", as_of: got.stamp, lots: n,
      fields: { name: "the complex's name as its benchmarking filings give it (300 homes or more, in one place)" },
    };
  } catch (e) {
    log(`lotstatus: complex (${PLACE_SOURCES.ll84.id}) skipped: ${(e as Error).message.slice(0, 200)}`);
    failed.push("complex");
  }
  if (!Object.keys(sources).length) throw new Error("lotstatus: every source failed");

  const count = (k: string, f: (x: Fact) => boolean = () => true) => [...lots.values()].filter((l) => l[k] && f(l[k])).length;
  const headline = {
    lots: lots.size, vacate_open: count("vacate", (f) => Number(f.open) > 0), sheds_up: count("shed"),
    facade_unsafe: count("facade", (f) => /unsafe/i.test(str(f.status))), landmarks: count("landmark", (f) => !!f.landmark),
    historic_district: count("landmark", (f) => !!f.district), aep_active: count("aep", (f) => /active/i.test(str(f.status)) && !f.end),
    lead_or_galvanized: count("lead", (f) => f.class === "lead" || f.class === "galvanized"), energy_d: count("energy", (f) => f.grade === "D"),
    energy_lots: count("energy"), facade_lots: count("facade"), elevator_lots: count("elevator"), tower_lots: count("tower"),
    taxbreak_lots: count("taxbreak"), j51_lots: count("taxbreak", (f) => JSON.stringify(f.programs).includes("J-51")),
    tree_lots: count("trees"), named_lots: count("named"), complex_lots: count("complex"),
  };
  if (failed.length && !opts.accept)
    throw new Error(`lotstatus: ${failed.join(", ")} failed; nothing uploaded (--accept to publish without them)`);
  assertExpected("lotstatus", headline, STATUS_EXPECT, opts.accept);

  const blocks = new Map<string, Record<string, Record<string, Fact>>>();
  for (const [b, f] of [...lots].sort(([a], [c]) => a.localeCompare(c)))
    (blocks.get(blockOf(b)) ?? blocks.set(blockOf(b), {}).get(blockOf(b))!)[b] = f;
  const root = await readPubJson<{ datasets: Record<string, unknown> }>(store, "manifest.json");
  const v = await publishLotBlocks(store, {
    dataset: "lotstatus",
    blocks,
    index: { v: 1, sources, failed, every_days: STATUS_EVERY_DAYS },
    head: [JSON.stringify(sources)],
    source_updated_at: Object.fromEntries(Object.values(sources).map((s) => [s.id, s.as_of])),
    inputs: Object.fromEntries(Object.values(sources).map((s) => [s.id, `raw/projects/${s.id}`])),
    headline: { ...headline, blocks: blocks.size },
    changes: {
      kind: "publish",
      summary: root?.datasets.lotstatus ? "Building status refreshed" : `Energy grades, landmarks, vacate orders, sheds, facades, boilers, elevators and lead lines for ${lots.size.toLocaleString("en-US")} tax lots`,
    },
  });
  log(`lotstatus: ${lots.size.toLocaleString()} lots in ${blocks.size.toLocaleString()} blocks; ${JSON.stringify(headline)}; failed ${failed.join(", ") || "none"}; ${v}`);
}
