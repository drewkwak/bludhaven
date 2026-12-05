// What a building is right now, in facts a renter rarely knows: its energy grade, whether it is a
// landmark or in a historic district (and what LPC says about when it was built and for what), open
// vacate orders, a sidewalk shed that is up, its facade inspection, boilers and elevators, cooling
// towers, the city's problem-building programs (AEP, Underlying Conditions, Heat Sensors, the
// Speculation Watch List, Certification of No Harassment), its latest certificate of occupancy
// with the legal number of homes, and what the city knows about its water service line (lead).
//
// One small file per tax block, like lotfacts: { v, lots: { bbl: { fact: {...} } } }, sparse (a lot
// has only the facts some source holds for it). index.json names each fact's source id, name and
// as-of date, and the fields each fact carries. Person-name columns are never selected.
import { blockOf } from "@bludhaven/schema/building";
import { log } from "../log";
import { openStore, publishDataset, PUB, readControl } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { refPath } from "../sources/points/refs";
import { Duck, q } from "../duck";
import { contentHash } from "./lotfacts";
import { benchmarkPlaces, ll84Where, LL84_WANT, PLACE_SOURCES } from "./placenames";
import { bblOf, isoDay, pull, str, type Want } from "./projects";

/** Rebuild at most this often unless asked (`--full`): every build rewrites every block file. */
export const STATUS_EVERY_DAYS = 7;

type Row = Record<string, unknown>;
type Fact = Record<string, string | number | boolean | null | unknown[]>;

interface StatusSource {
  key: string;
  id: string;
  name: string;
  /** Output field -> source columns. The lot comes from `bbl`, else `boro` + `block` + `lotno`, else `bin`. */
  want: Want;
  where?: (c: Record<string, string>) => string;
  /** Every row of one lot in, one fact out (or null: nothing worth saying). */
  reduce: (rows: Row[]) => Fact | null;
  /** The fields reduce writes, for index.json. */
  fields: Record<string, string>;
  /** Rows name condo units (DOF's own lots): fold each into its building's billing lot. */
  condo?: boolean;
}

const num = (v: unknown) => {
  const s = str(v).replace(/[$,]/g, "").trim();
  const n = Number(s);
  return s !== "" && Number.isFinite(n) ? n : null;
};
const text = (v: unknown, max = 120) => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s && s !== "0" ? s.slice(0, max) : null;
};
const day = (v: unknown) => isoDay(v);
const yes = (v: unknown) => /^(y|yes|true|1)$/i.test(str(v).trim());
/** The row with the greatest value of `by` (ISO days compare as text); ties keep the first. */
const latest = (rows: Row[], by: (r: Row) => string | null) => {
  let best: Row | undefined,
    bestK = "";
  for (const r of rows) {
    const k = by(r) ?? "";
    if (!best || k > bestK) {
      best = r;
      bestK = k;
    }
  }
  return best;
};

/** Local Law 33's letter from an ENERGY STAR score: A 85+, B 70–84, C 55–69, D below 55. */
export function energyGrade(score: number | null) {
  if (score === null) return null;
  return score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";
}

/** DEP's service-line materials, worst first; anything unrecognised sorts after these. */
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

/** What the agencies' own totals make believable for the headline counts (checked before upload). */
export const STATUS_EXPECT: Expectations = {
  lots: { range: [700_000, 900_000], why: "PLUTO has about 857,000 tax lots" },
  sheds_up: {
    range: [3_000, 10_000],
    why: "DOB lists about 8,000 active shed permits, on about 5,700 lots (Nov 2026)",
  },
  landmarks: { range: [900, 2_500], why: "LPC has designated about 1,450 individual landmarks" },
  historic_district: {
    range: [25_000, 45_000],
    why: "LPC counts about 38,000 designated properties, most in historic districts",
  },
  facade_lots: { range: [8_000, 20_000], why: "FISP covers the roughly 16,000 buildings over six stories" },
  energy_lots: { range: [20_000, 45_000], why: "Local Law 84 covers about 30,000 properties" },
  elevator_lots: { range: [20_000, 60_000], why: "DOB tracks about 85,000 elevator devices" },
  tower_lots: { range: [1_500, 5_000], why: "DOHMH has about 5,000 registered cooling towers" },
  vacate_open: { range: [500, 10_000], why: "HPD has issued about 9,000 vacate orders in all" },
  aep_active: { range: [100, 2_000], why: "HPD selects about 250 buildings a year for AEP" },
  taxbreak_lots: {
    range: [15_000, 80_000],
    why: "DOF's roll lists about 17,000 J-51 and 47,000 421-a lots or condo units",
  },
  named_lots: { range: [500, 4_000], why: "the city's CommonPlace file names about 3,000 residential complexes and buildings" },
  complex_lots: { range: [300, 15_000], why: "benchmarking names about 400 housing complexes of 300 homes or more, most on a few lots" },
  tree_lots: { range: [150_000, 600_000], why: "the 2015 census counted 683,788 street trees, 98.6% tied to a lot" },
  lead_or_galvanized: {
    range: [50_000, 250_000],
    why: "DEP's inventory lists on the order of 100,000+ lead or galvanized lines",
  },
};

/** DOF exemption codes for J-51 and 421-a (myn9-hwsy). Both require rent stabilization while the benefit runs, for rentals. */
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

/** A lot's J-51 and 421-a benefits on the latest roll: one entry per code, units counted once (a roll lists each period). */
export function taxBreaksOf(rows: Row[]) {
  const year = Math.max(...rows.map((r) => num(r.year) ?? 0));
  if (!year) return null;
  const per = new Map<string, { start: number | null; end: number | null; units: Set<string> }>();
  for (const r of rows) {
    if (num(r.year) !== year) continue;
    const code = str(r.code).trim();
    if (!TAX_BREAKS[code]) continue;
    const start = num(r.start),
      n = num(r.years);
    const end = start !== null && n !== null && n > 0 ? start + n - 1 : null;
    const p = per.get(code) ?? { start, end, units: new Set<string>() };
    if (start !== null && (p.start === null || start < p.start)) p.start = start;
    if (end !== null && (p.end === null || end > p.end)) p.end = end;
    p.units.add(str(r.bbl) || bblOf(r.boro, r.block, r.lotno) || "?");
    per.set(code, p);
  }
  if (!per.size) return null;
  const programs = [...per]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, p]) => [TAX_BREAKS[code]![0], code, TAX_BREAKS[code]![1], p.start, p.end, p.units.size]);
  const ends = Math.max(...[...per.values()].map((p) => p.end ?? 0));
  return { year, programs, ends: ends || null };
}

/** Today as an ISO day, for "permit not yet expired". */
export const todayIso = () => new Date().toISOString().slice(0, 10);

/** A shed permit in force: issued (not signed off or revoked) and not yet expired. */
export function shedPermitLive(r: Row, today = todayIso()) {
  const exp = day(r.expires);
  return /permit issued/i.test(str(r.status)) && !!exp && exp > today;
}

/** Sheds up on a lot: jobs with a live permit; each dates from its job's first permit (renewals keep the shed up). */
export function shedsOf(rows: Row[], today = todayIso()) {
  const jobs = new Map<string, Row[]>();
  for (const r of rows) {
    const k = str(r.job) || "?";
    const a = jobs.get(k);
    if (a) a.push(r);
    else jobs.set(k, [r]);
  }
  const up = [...jobs]
    .filter(([, rs]) => rs.some((r) => shedPermitLive(r, today)))
    .map(([job, rs]) => ({
      job,
      since:
        rs
          .map((r) => day(r.issued))
          .filter((d): d is string => !!d)
          .sort()[0] ?? null,
      expires:
        rs
          .map((r) => day(r.expires))
          .filter((d): d is string => !!d)
          .sort()
          .at(-1) ?? null,
    }))
    .sort((x, y) => str(x.since).localeCompare(str(y.since)));
  if (!up.length) return null;
  return { since: up[0]!.since, jobs: up.length, job: up[0]!.job.slice(0, 30), expires: up[0]!.expires };
}

/** A vacate order still in force: not rescinded, or rescinded before it took effect (a reissued order). */
export function vacateOpen(r: Row) {
  const eff = day(r.effective),
    res = day(r.rescinded);
  return !res || (!!eff && res < eff);
}

/** The lots a cell names: LL84 lists several BBLs in one cell ("1-00001-0001; 1000010002"). */
export function bblsIn(v: unknown) {
  return [
    ...new Set(
      str(v)
        .split(/[;,/&]|\s+and\s+/i)
        .map((s) => s.replace(/\.0+$/, "").replace(/\D/g, ""))
        .filter((s) => /^[1-5]\d{9}$/.test(s)),
    ),
  ];
}

/**
 * One lot's energy fact from its LL84 reports. A lot often has several in a year: one per building,
 * one for the whole campus, a garage, and sometimes one report covering several developments
 * (Nov 30 audit: Castleton showed one building's score of 1 instead of the campus's 44; Baruch
 * Houses showed a score filed for five NYCHA developments together). So: the latest year with a
 * score, reports naming only this lot first, then the biggest floor area (the whole property).
 * A score from a report that names several lots says so (shared).
 */
export function energyOf(rows: Row[]): Fact | null {
  const scored = rows.filter((x) => num(x.score) !== null);
  const pool = scored.length ? scored : rows.filter((x) => num(x.eui) !== null);
  if (!pool.length) return null;
  const year = (x: Row) => day(x.year)?.slice(0, 4) ?? "";
  const top = pool.reduce((m, x) => (year(x) > m ? year(x) : m), "");
  const lots = (x: Row) => Math.max(1, bblsIn(x.bbl).length);
  const r = pool
    .filter((x) => year(x) === top)
    .sort((a, b) => lots(a) - lots(b) || (num(b.gfa) ?? 0) - (num(a.gfa) ?? 0))[0]!;
  const score = num(r.score);
  const shared = lots(r);
  return {
    year: top || null,
    score,
    grade: energyGrade(score),
    eui: num(r.eui),
    type: text(r.type, 60),
    ...(shared > 1 ? { shared } : {}),
  };
}

export const STATUS_SOURCES: StatusSource[] = [
  {
    key: "energy",
    id: "5zyy-y8am",
    name: "Building Energy and Water Data Disclosure (Local Law 84)",
    want: {
      bbl: ["nyc_borough_block_and_lot", "nyc_borough_block_and_lot_bbl", "bbl_10_digits", "bbl"],
      year: ["year_ending", "calendar_year"],
      score: ["energy_star_score"],
      eui: ["site_eui_kbtu_ft", "site_eui_kbtu_ft2"],
      type: ["primary_property_type", "largest_property_use_type"],
      gfa: ["property_gfa_self_reported", "property_gfa_calculated"],
    },
    reduce: (rows) => energyOf(rows),
    fields: {
      year: "reporting year",
      score: "ENERGY STAR score, 1–100",
      grade: "Local Law 33 letter from the score (A–D)",
      eui: "site energy use, kBtu per sq ft",
      type: "primary property type",
      shared: "the score is for this many tax lots reported together (absent: this lot alone)",
    },
  },
  {
    key: "landmark",
    id: "gpmc-yuvp",
    name: "Individual Landmark and Historic District Building Database (LPC)",
    want: {
      bbl: ["bbl"],
      district: ["hist_dist"],
      lm: ["lm_new", "lm_orig"],
      built: ["date_combo"],
      style: ["style_prim"],
      use: ["use_orig"],
      material: ["mat_prim"],
      kind: ["build_type"],
    },
    reduce: (rows) => {
      // Lots with several buildings (a garage behind a house): describe the main one, not an outbuilding.
      const r = rows.find((x) => !/garage|outbuilding|shed|stable|carriage/i.test(str(x.kind))) ?? rows[0];
      if (!r) return null;
      const lm = rows.map((x) => text(x.lm)).find(Boolean) ?? null;
      const district = rows.map((x) => text(x.district)).find(Boolean) ?? null;
      if (!lm && !district) return null;
      return {
        landmark: lm,
        district,
        built: text(r.built, 30),
        style: text(r.style, 60),
        use: text(r.use, 60),
        material: text(r.material, 60),
      };
    },
    fields: {
      landmark: "individual landmark name, if one",
      district: "historic district, if in one",
      built: "LPC's construction date",
      style: "architectural style",
      use: "original use",
      material: "primary facade material",
    },
  },
  {
    key: "vacate",
    id: "tb8q-a3ar",
    name: "HPD Order to Repair/Vacate Orders",
    want: {
      bbl: ["bbl"],
      effective: ["vacate_effective_date"],
      rescinded: ["actual_rescind_date"],
      type: ["vacate_type"],
      reason: ["primary_vacate_reason"],
      units: ["number_of_vacated_units"],
    },
    reduce: (rows) => {
      const sorted = [...rows].sort((a, b) => str(day(b.effective)).localeCompare(str(day(a.effective))));
      const open = sorted.filter(vacateOpen);
      return {
        open: open.length,
        open_units: open.reduce((s, r) => s + (num(r.units) ?? 0), 0),
        orders: sorted
          .slice(0, 5)
          .map((r) => [
            day(r.effective),
            text(r.type, 20),
            text(r.reason, 60),
            num(r.units),
            vacateOpen(r) ? null : day(r.rescinded),
          ]),
        total: rows.length,
      };
    },
    fields: {
      open: "orders in force",
      open_units: "homes vacated by orders in force",
      orders: "[effective, type, reason, units, rescinded or null] newest first, up to 5",
      total: "orders ever",
    },
  },
  {
    key: "shed",
    id: "rbx6-tga4",
    name: "DOB NOW: Build – Approved Permits (sidewalk sheds)",
    want: {
      bbl: ["bbl"],
      boro: ["borough"],
      block: ["block"],
      lotno: ["lot"],
      bin: ["bin"],
      kind: ["work_type"],
      job: ["job_filing_number"],
      status: ["permit_status"],
      issued: ["issued_date"],
      expires: ["expired_date"],
    },
    where: (c) => `${c.kind} = 'Sidewalk Shed'`,
    reduce: (rows) => shedsOf(rows),
    fields: {
      since: "first permit of the oldest shed still up (when it went up; sheds are renewed yearly)",
      jobs: "sheds up now (jobs with a shed permit issued and not expired)",
      job: "the oldest one's DOB NOW job number",
      expires: "when its current permit expires",
    },
  },
  {
    key: "facade",
    id: "xubg-57si",
    name: "DOB NOW: Safety – Facades Compliance Filings (FISP)",
    want: {
      boro: ["borough"],
      block: ["block"],
      lotno: ["lot"],
      bin: ["bin"],
      cycle: ["cycle"],
      filed: ["filing_date", "submitted_on"],
      status: ["filing_status", "current_status"],
      prior: ["prior_status"],
    },
    reduce: (rows) => {
      const r = latest(rows, (x) => `${String(num(x.cycle) ?? 0).padStart(3, "0")}|${day(x.filed) ?? ""}`);
      if (!r) return null;
      return { cycle: num(r.cycle), filed: day(r.filed), status: text(r.status, 40), prior: text(r.prior, 40) };
    },
    fields: {
      cycle: "FISP cycle of the latest filing",
      filed: "its filing date",
      status: "SAFE, SWARMP (safe with a repair and maintenance program) or UNSAFE, as filed",
      prior: "the cycle before's status",
    },
  },
  {
    key: "boiler",
    id: "52dp-yji6",
    name: "DOB NOW: Safety Boiler",
    want: {
      bin: ["bin_number", "bin"],
      boiler: ["boiler_id"],
      inspected: ["inspection_date"],
      defects: ["defects_exist"],
      report: ["report_status"],
    },
    reduce: (rows) => {
      const per = new Map<string, Row>();
      for (const r of rows) {
        const k = str(r.boiler) || "?";
        const was = per.get(k);
        if (!was || str(day(r.inspected)) > str(day(was.inspected))) per.set(k, r);
      }
      const last = [...per.values()];
      const dates = last
        .map((r) => day(r.inspected))
        .filter((d): d is string => !!d)
        .sort();
      if (!dates.length) return null;
      return {
        boilers: last.length,
        latest: dates.at(-1)!,
        oldest: dates[0]!,
        defects: last.filter((r) => yes(r.defects)).length,
      };
    },
    fields: {
      boilers: "boilers with an inspection report",
      latest: "newest inspection",
      oldest: "the stalest boiler's latest inspection (boilers are inspected yearly)",
      defects: "boilers whose latest report found defects",
    },
  },
  {
    key: "elevator",
    id: "e5aq-a4j2",
    name: "DOB NOW Elevator Safety Compliance",
    want: {
      bbl: ["bbl"],
      type: ["device_type"],
      status: ["device_status"],
      periodic: ["periodic_latest_inspection"],
      cat1: ["cat1_latest_report_filed"],
    },
    reduce: (rows) => {
      const act = rows.filter((r) => /active/i.test(str(r.status)));
      if (!act.length) return null;
      const dates = act
        .map((r) => day(r.periodic))
        .filter((d): d is string => !!d)
        .sort();
      const cat1 = act
        .map((r) => day(r.cat1))
        .filter((d): d is string => !!d)
        .sort();
      return {
        devices: act.length,
        elevators: act.filter((r) => /elevator/i.test(str(r.type))).length,
        latest: dates.at(-1) ?? null,
        oldest: dates[0] ?? null,
        cat1_oldest: cat1[0] ?? null,
      };
    },
    fields: {
      devices: "active devices (elevators, escalators, lifts)",
      elevators: "of which elevators",
      latest: "newest periodic inspection",
      oldest: "the stalest device's latest periodic inspection",
      cat1_oldest: "the stalest device's latest yearly (CAT1) test",
    },
  },
  {
    key: "tower",
    id: "y4fw-iqfr",
    name: "NYC Cooling Tower Registrations (DOHMH)",
    want: { bbl: ["bbl"], registered: ["date_registered"], active: ["activeequipment"], samples: ["sampledates"] },
    reduce: (rows) => {
      const n = rows.reduce((s, r) => s + (num(r.active) ?? 0), 0);
      if (!n) return null;
      const sampled =
        rows
          .flatMap((r) =>
            str(r.samples)
              .split(",")
              .map((s) => day(s.trim()))
              .filter((d): d is string => !!d),
          )
          .sort()
          .at(-1) ?? null;
      return {
        towers: n,
        registered:
          rows
            .map((r) => day(r.registered))
            .filter((d): d is string => !!d)
            .sort()[0] ?? null,
        sampled,
      };
    },
    fields: {
      towers: "active cooling towers (where Legionnaires' bacteria can grow; owners must test them)",
      registered: "first registered",
      sampled: "latest water sample",
    },
  },
  {
    key: "aep",
    id: "hcir-3275",
    name: "HPD Alternative Enforcement Program (AEP) buildings",
    want: {
      bbl: ["bbl"],
      start: ["aep_start_date"],
      status: ["current_status"],
      end: ["discharge_date"],
      viol: ["of_b_c_violations_at_start"],
      round: ["aep_round"],
    },
    reduce: (rows) => {
      const r = latest(rows, (x) => day(x.start));
      return r
        ? {
            start: day(r.start),
            status: text(r.status, 40),
            end: day(r.end),
            violations: num(r.viol),
            rounds: rows.length,
          }
        : null;
    },
    fields: {
      start: "when HPD put the building in AEP (its worst-buildings program)",
      status: "current status",
      end: "discharge date",
      violations: "B and C violations when it entered",
      rounds: "times selected",
    },
  },
  {
    key: "ucp",
    id: "xpbf-ithr",
    name: "HPD Underlying Conditions Program buildings",
    want: { bbl: ["bbl"], issued: ["order_issue_date"], status: ["current_status"] },
    reduce: (rows) => {
      const r = latest(rows, (x) => day(x.issued));
      return r ? { issued: day(r.issued), status: text(r.status, 40) } : null;
    },
    fields: {
      issued: "when HPD ordered the owner to fix the underlying cause of leaks or mold",
      status: "current status",
    },
  },
  {
    key: "heat",
    id: "h4mf-f24e",
    name: "HPD Heat Sensor Program buildings",
    want: { bbl: ["bbl"], start: ["program_start_date"], status: ["current_status"], end: ["discharge_date"] },
    reduce: (rows) => {
      const r = latest(rows, (x) => day(x.start));
      return r ? { start: day(r.start), status: text(r.status, 40), end: day(r.end) } : null;
    },
    fields: {
      start: "when the owner had to install heat sensors after repeated no-heat complaints",
      status: "current status",
      end: "discharge date",
    },
  },
  {
    key: "watch",
    id: "adax-9mit",
    name: "HPD Speculation Watch List",
    want: { bbl: ["bbl"], deed: ["deed_date"], price: ["price"], cap: ["cap_rate"], boro_cap: ["borough_cap_rate"] },
    reduce: (rows) => {
      const r = latest(rows, (x) => day(x.deed));
      return r
        ? { deed: day(r.deed), price: num(r.price), cap_rate: num(r.cap), boro_cap_rate: num(r.boro_cap) }
        : null;
    },
    fields: {
      deed: "the sale that put it on the list",
      price: "its price",
      cap_rate: "the sale's capitalization rate (low means the buyer expects rents to rise)",
      boro_cap_rate: "the borough's median rate",
    },
  },
  {
    key: "conh",
    id: "bzxi-2tsw",
    name: "HPD Certification of No Harassment (CONH) buildings",
    want: { bbl: ["bbl"], added: ["date_added"] },
    reduce: (rows) => {
      const r = latest(rows, (x) => day(x.added));
      return r ? { added: day(r.added) } : null;
    },
    fields: { added: "when it was listed: the owner must prove no tenant harassment before major work is permitted" },
  },
  {
    key: "cofo",
    id: "bs8b-p36w",
    name: "DOB Certificates of Occupancy",
    want: {
      bbl: ["bbl"],
      bin: ["bin", "bin_number"],
      boro: ["borough", "boro"],
      block: ["block"],
      lotno: ["lot"],
      issued: ["c_o_issue_date"],
      units: ["pr_dwelling_unit", "proposed_dwelling_units", "dwelling_units", "pr_dwelling_units"],
      type: ["job_type"],
      kind: ["issue_type", "c_of_o_status", "status"],
    },
    where: (c) => `${c.issued} IS NOT NULL`,
    reduce: (rows) => {
      const r = latest(rows, (x) => day(x.issued));
      if (!r) return null;
      // A lot with several buildings (Stuyvesant Town) has a certificate per building: the legal
      // homes are each building's latest certificate, summed, not the latest certificate alone.
      const per = new Map<string, Row>();
      for (const x of rows) {
        const k = str(x.bin) || "?";
        const was = per.get(k);
        if (!was || str(day(x.issued)) > str(day(was.issued))) per.set(k, x);
      }
      const counted = [...per.values()].filter((x) => num(x.units) !== null);
      return {
        issued: day(r.issued),
        units: counted.length ? counted.reduce((n, x) => n + num(x.units)!, 0) : null,
        buildings: per.size,
        type: text(r.type, 30),
        kind: text(r.kind, 30),
        count: rows.length,
      };
    },
    fields: {
      issued: "latest certificate of occupancy",
      units: "legal dwelling units: each building's latest certificate, summed over the lot's buildings",
      buildings: "buildings (BINs) with a certificate on record",
      type: "job type (NB new building, A1 major alteration)",
      kind: "final or temporary",
      count: "certificates on record",
    },
  },
  {
    // HPD registration: owners of buildings with 3 or more homes must register every year, and an owner
    // who hasn't can't evict for unpaid rent (Housing Maintenance Code 27-2107). Only the latest
    // end date is kept; no names.
    key: "reg",
    id: "tesw-yqqr",
    name: "HPD Multiple Dwelling Registrations",
    want: { boro: ["boroid"], block: ["block"], lotno: ["lot"], end: ["registrationenddate"] },
    reduce: (rows) => {
      const end = rows
        .map((r) => day(r.end))
        .filter((d): d is string => !!d)
        .sort()
        .at(-1);
      return end ? { end } : null;
    },
    fields: { end: "the latest registration's end date (any building on the lot)" },
  },
  {
    key: "taxbreak",
    id: "muvi-b6kx",
    name: "DOF Property Exemption Detail (J-51 and 421-a)",
    condo: true,
    want: {
      bbl: ["parid"],
      boro: ["boro"],
      block: ["block"],
      lotno: ["lot"],
      year: ["year"],
      code: ["exmp_code"],
      start: ["benftstart"],
      years: ["no_years"],
    },
    where: (c) =>
      `${c.year} >= '${new Date().getUTCFullYear()}' AND ${c.code} IN (${Object.keys(TAX_BREAKS)
        .map((k) => `'${k}'`)
        .join(",")})`,
    reduce: (rows) => taxBreaksOf(rows),
    fields: {
      year: "DOF tax year of the roll read",
      programs:
        "[program (J-51 or 421-a), DOF code, DOF's label, first benefit year, last benefit year, lots or condo units with it] per code",
      ends: "the last benefit year of any of them",
    },
  },
  {
    // What people call a big complex (Stuyvesant Town, Parkchester), so its page isn't titled by a tax-lot
    // address nobody knows ("240 1st Avenue"). Residential places only (facility type 1):
    // complexes and public housing, never a private home.
    key: "named",
    id: "t95h-5fsr",
    name: "CommonPlace (residential complexes)",
    want: { bin: ["bin"], place: ["feature_name"], type: ["facility_type"] },
    where: (c) => `${c.type} = '1'`,
    reduce: (rows) => {
      const name = complexName(rows.map((r) => str(r.place)));
      return name ? { name } : null;
    },
    fields: { name: "the name people know the complex by, from the city's CommonPlace file" },
  },
  {
    key: "trees",
    id: "uvpi-gqnh",
    name: "2015 Street Tree Census (NYC Parks)",
    want: { bbl: ["bbl"], status: ["status"], health: ["health"], species: ["spc_common"], dbh: ["tree_dbh"] },
    reduce: (rows) => {
      const alive = rows.filter((r) => /alive/i.test(str(r.status)));
      const by = (h: string) => alive.filter((r) => str(r.health).toLowerCase() === h).length;
      const kinds = new Map<string, number>();
      for (const r of alive) {
        const k = text(r.species, 40);
        if (k) kinds.set(k, (kinds.get(k) ?? 0) + 1);
      }
      const top = [...kinds].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
      const widest = Math.max(0, ...alive.map((r) => num(r.dbh) ?? 0));
      return {
        trees: alive.length,
        good: by("good"),
        fair: by("fair"),
        poor: by("poor"),
        dead: rows.length - alive.length,
        species: top,
        widest: widest || null,
      };
    },
    fields: {
      trees: "living street trees the 2015 census tied to this lot",
      good: "of which in good health",
      fair: "fair",
      poor: "poor",
      dead: "dead trees and stumps",
      species: "the most common species",
      widest: "the widest trunk, inches at chest height",
    },
  },
  {
    key: "lead",
    id: "jqfp-uff7",
    name: "DEP Lead Service Line Location Coordinates",
    want: { bbl: ["tbbl", "bbl"], material: ["material"], record: ["record_ty"] },
    reduce: (rows) => {
      const rank = (r: Row) => {
        const c = leadClass(r.material);
        return c ? LEAD_RANK.indexOf(c) : LEAD_RANK.length;
      };
      const r = [...rows].sort((a, b) => rank(a) - rank(b))[0];
      if (!r) return null;
      return {
        class: leadClass(r.material),
        material: text(r.material, 80),
        record: text(r.record, 40),
        lines: rows.length,
      };
    },
    fields: {
      class: "worst service line on the lot: lead, galvanized, unknown or non-lead",
      material: "DEP's wording",
      record: "how DEP knows (verified or not)",
      lines: "service lines DEP lists for the lot",
    },
  },
];

const ROMAN = /^(I|II|III|IV|V|VI|VII|VIII|IX|X)$/;
const SMALL = /^(OF|AND|AT|THE|ON|IN)$/;
/** Not a home's name: a center, office or garage filed under residential. */
const NOT_HOMES = /\b(CTR|CENTER|CENTRE|COMM|CHILD|DAY CARE|SCHOOL|CLINIC|OFFICE|MAINTENANCE|GARAGE|AUCTION|PLZ|PARKING)\b/;
/** A name that ends in a kind of home is a name even with a street number in it. */
const HOME_KIND = /\b(HOUSES|APARTMENTS|TOWERS|GARDENS|HOMES|VILLAGE|PLAZA|COURTS?|TERRACE|HALL|HOUSE)$/;
const word = (w: string, i: number) =>
  ROMAN.test(w) ? w : i > 0 && SMALL.test(w) ? w.toLowerCase() : w.toLowerCase().replace(/(^|-)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
/**
 * A complex's name from the city's CommonPlace labels, which run a building's addresses or number on
 * after the name ("STUYVESANT TOWN 321 AVE C 319 AVE C", "STUYVESANT TOWN - 17 SO/ 15 SO", "BREUKELEN
 * HOUSES BUILDING 24"): cut at the first number, drop the "building" before it, say it in title case,
 * and keep the name most of the lot's buildings share. A label that starts with an address names none.
 */
export function complexName(labels: string[]): string | null {
  const votes = new Map<string, number>();
  for (const raw of labels) {
    const head = raw.toUpperCase().replace(/\s+/g, " ").split(/\/|,|\(/)[0]!.trim();
    if (NOT_HOMES.test(head)) continue;
    // "BREUKELEN HOUSES BUILDING 24": the building's number goes. A number inside a name that ends in
    // a kind of home stays ("E 165TH STREET - BRYANT AVE HOUSES", "830 AMSTERDAM AVENUE HOUSES").
    const named = head.replace(/\s+(BUILDING|BUILDIND|BLDG|BLD)\s+\S+$/, "");
    const words = named.split(" ");
    const whole = HOME_KIND.test(named) && !/^[\d#]/.test(words[words.length - 1]!);
    const cut = whole ? -1 : words.findIndex((w) => /^[\d#]/.test(w));
    const kept = (cut === -1 ? words : words.slice(0, cut)).filter(Boolean);
    while (kept.length && /^[-&]$/.test(kept[kept.length - 1]!)) kept.pop();
    if (cut !== -1)
      while (kept.length && /^(BUILDING|BUILDIND|BLDG|BLD|BLDGS|BUILDINGS|NO|NUMBER|GROUP)$/.test(kept[kept.length - 1]!)) kept.pop();
    if (!kept.length || kept.join("").replace(/[^A-Z]/g, "").length < 4) continue;
    const name = kept.map(word).join(" ");
    votes.set(name, (votes.get(name) ?? 0) + 1);
  }
  let best: string | null = null;
  let n = 0;
  for (const [k, v] of votes) if (v > n || (v === n && best && k.length < best.length)) [best, n] = [k, v];
  return best;
}

/** The lots a row names: its bbl cell, else borough + block + lot, else its BIN through the footprints. */
export function lotsOf(r: Row, bins: Map<string, string>): string[] {
  const got = bblsIn(r.bbl);
  if (got.length) return got;
  const b = bblOf(r.boro, r.block, r.lotno);
  if (b) return [b];
  const viaBin = bins.get(str(r.bin).replace(/\.0+$/, "").trim());
  return viaBin ? [viaBin] : [];
}

/** The column a source places its rows by, or null when the table has none of them. */
export function lotColumn(c: Record<string, string>) {
  return c.bbl ?? (c.boro && c.block && c.lotno ? c.block : null) ?? c.bin ?? null;
}

/** Group a source's rows by lot and reduce each. */
export function factsOf(
  s: StatusSource,
  rows: Row[],
  bins: Map<string, string>,
  fold?: (unit: string) => string | undefined,
) {
  const by = new Map<string, Row[]>();
  for (const r of rows)
    for (const u of lotsOf(r, bins)) {
      const b = (s.condo && fold?.(u)) || u;
      const a = by.get(b);
      if (a) a.push(r);
      else by.set(b, [r]);
    }
  const out = new Map<string, Fact>();
  for (const [b, rs] of by) {
    const f = s.reduce(rs);
    if (f) out.set(b, f);
  }
  return out;
}

/**
 * Condo unit lot -> its building's billing lot. PLUTO lists billing lots (75xx) but not units; a
 * unit on a block with exactly one billing lot belongs to it. On blocks with several, the unit
 * can't be placed without DOF's condo table, so its facts stay on the unit's own lot.
 */
export function condoFolder(plutoLots: Iterable<string>) {
  const known = new Set(plutoLots);
  const billing = new Map<string, string[]>();
  for (const b of known) {
    const lot = Number(b.slice(6));
    if (lot >= 7501 && lot <= 7599) billing.set(b.slice(0, 6), [...(billing.get(b.slice(0, 6)) ?? []), b]);
  }
  return (u: string) => {
    if (known.has(u)) return undefined;
    const bs = billing.get(u.slice(0, 6));
    return bs?.length === 1 ? bs[0] : undefined;
  };
}

export async function condoMap() {
  const d = await Duck.open();
  const rows = await d.all<{ bbl: string }>(`SELECT bbl FROM read_parquet(${q(refPath("pluto_bbl"))})`);
  d.close();
  return condoFolder(rows.map((r) => r.bbl));
}

export async function binMap() {
  if (!(await Bun.file(refPath("bin_bbl")).exists())) {
    log("lotstatus: no BIN lookup (bun pipeline points:refs); BIN-only rows are skipped");
    return new Map<string, string>();
  }
  const d = await Duck.open();
  const rows = await d.all<{ bin: string; bbl: string }>(
    `SELECT bin::VARCHAR bin, bbl FROM read_parquet(${q(refPath("bin_bbl"))}) WHERE bbl IS NOT NULL`,
  );
  d.close();
  const m = new Map<string, string>();
  for (const r of rows) if (/^[1-5]\d{9}$/.test(r.bbl)) m.set(r.bin.replace(/\.0+$/, ""), r.bbl);
  return m;
}

export async function buildLotStatus(opts: { full?: boolean; accept?: boolean } = {}) {
  const store = openStore();
  const ctl = await readControl(store, "lotstatus");
  if (ctl && !opts.full) {
    const m = await store.get(`${PUB}manifests/lotstatus/${ctl.current}.json`);
    const at = m ? (JSON.parse(new TextDecoder().decode(m)) as { refreshed_at?: string }).refreshed_at : undefined;
    if (at && Date.now() - Date.parse(at) < STATUS_EVERY_DAYS * 864e5) {
      log(`lotstatus: built ${at.slice(0, 10)}, under ${STATUS_EVERY_DAYS} days ago; skipping (--full to force)`);
      return;
    }
  }
  const bins = await binMap();
  let fold: ((unit: string) => string | undefined) | undefined;
  const lots = new Map<string, Record<string, Fact>>();
  const sources: Record<
    string,
    { id: string; name: string; as_of: string; lots: number; fields: Record<string, string> }
  > = {};
  const failed: string[] = [];
  for (const s of STATUS_SOURCES) {
    let got;
    try {
      got = await pull(s.id, s.want, (c) => {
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
    for (const [b, f] of facts) {
      const l = lots.get(b) ?? {};
      l[s.key] = f;
      lots.set(b, l);
    }
    sources[s.key] = { id: s.id, name: s.name, as_of: got.stamp, lots: facts.size, fields: s.fields };
    log(
      `lotstatus: ${s.key} ${got.rows.length.toLocaleString()} rows -> ${facts.size.toLocaleString()} lots (columns ${Object.entries(
        got.cols,
      )
        .map(([k, v]) => `${k}=${v}`)
        .join(", ")})`,
    );
  }
  // A complex the city's benchmarking filings name (Lefrak City, Spring Creek Towers), by the same rule
  // as the names search, so a complex opened by its name is headed by that name, not a tax-lot address.
  try {
    const got = await pull(PLACE_SOURCES.ll84.id, LL84_WANT, ll84Where);
    let n = 0;
    for (const p of benchmarkPlaces(got.rows))
      for (const b of p.lots ?? (p.b ? [p.b] : [])) {
        const l = lots.get(b) ?? {};
        l.complex = { name: p.n };
        lots.set(b, l);
        n++;
      }
    sources.complex = {
      id: PLACE_SOURCES.ll84.id,
      name: "Energy and Water Data Disclosure (Local Law 84), housing complexes",
      as_of: got.stamp,
      lots: n,
      fields: { name: "the complex's name as its benchmarking filings give it (300 homes or more, in one place)" },
    };
  } catch (e) {
    log(`lotstatus: complex (${PLACE_SOURCES.ll84.id}) skipped: ${(e as Error).message.slice(0, 200)}`);
    failed.push("complex");
  }
  if (!Object.keys(sources).length) throw new Error("lotstatus: every source failed");

  const count = (k: string, f: (x: Fact) => boolean = () => true) =>
    [...lots.values()].filter((l) => l[k] && f(l[k]!)).length;
  const headline = {
    lots: lots.size,
    vacate_open: count("vacate", (f) => Number(f.open) > 0),
    sheds_up: count("shed"),
    facade_unsafe: count("facade", (f) => /unsafe/i.test(str(f.status))),
    landmarks: count("landmark", (f) => !!f.landmark),
    historic_district: count("landmark", (f) => !!f.district),
    aep_active: count("aep", (f) => /active/i.test(str(f.status)) && !f.end),
    lead_or_galvanized: count("lead", (f) => f.class === "lead" || f.class === "galvanized"),
    energy_d: count("energy", (f) => f.grade === "D"),
    energy_lots: count("energy"),
    facade_lots: count("facade"),
    elevator_lots: count("elevator"),
    tower_lots: count("tower"),
    taxbreak_lots: count("taxbreak"),
    j51_lots: count("taxbreak", (f) => JSON.stringify(f.programs).includes("J-51")),
    tree_lots: count("trees"),
    named_lots: count("named"),
    complex_lots: count("complex"),
  };
  if (failed.length && !opts.accept)
    throw new Error(`lotstatus: ${failed.join(", ")} failed; nothing uploaded (--accept to publish without them)`);
  assertExpected("lotstatus", headline, STATUS_EXPECT, opts.accept);

  const blocks = new Map<string, Record<string, Record<string, Fact>>>();
  for (const [b, f] of [...lots].sort(([a], [c]) => a.localeCompare(c))) {
    const k = blockOf(b);
    const o = blocks.get(k) ?? {};
    o[b] = f;
    blocks.set(k, o);
  }
  // The path follows the content, so a rule fix with the same sources gets a new path.
  const set = contentHash([JSON.stringify(sources)], [...blocks]);
  const base = `lotstatus/${set}/`;
  const list = [...blocks];
  await Promise.all(
    Array.from({ length: 16 }, async (_, w) => {
      for (let i = w; i < list.length; i += 16)
        await store.put(
          `${PUB}${base}lots/${list[i]![0]}.json`,
          JSON.stringify({ v: 1, lots: list[i]![1] }),
          "application/json",
        );
    }),
  );
  const index = { v: 1, sources, failed, every_days: STATUS_EVERY_DAYS };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as {
    datasets: Record<string, unknown>;
  };
  const v = await publishDataset(store, {
    dataset: "lotstatus",
    refreshed_at: new Date().toISOString(),
    source_updated_at: Object.fromEntries(Object.values(sources).map((s) => [s.id, s.as_of])),
    watermark: null,
    inputs: Object.fromEntries(Object.values(sources).map((s) => [s.id, `raw/projects/${s.id}`])),
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, lots: `${base}lots/` },
    headline: { ...headline, blocks: blocks.size },
    changes: {
      kind: "publish",
      summary: root.datasets.lotstatus
        ? "Building status refreshed"
        : `Energy grades, landmarks, vacate orders, sheds, facades, boilers, elevators and lead lines for ${lots.size.toLocaleString("en-US")} tax lots`,
    },
  });
  log(
    `lotstatus: ${lots.size.toLocaleString()} lots in ${blocks.size.toLocaleString()} blocks; ${JSON.stringify(headline)}; failed ${failed.join(", ") || "none"}; ${v}`,
  );
}
