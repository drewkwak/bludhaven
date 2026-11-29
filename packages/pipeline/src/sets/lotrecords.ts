// The named records behind each building's counts (the drill-down rule: behind every count, the
// public records). Building files carry monthly counts per lane; this publishes the records
// themselves for the report-card lanes, newest first, up to PER_LANE a lane, over the last
// RECORD_YEARS full years and this one, one small file per tax block, read only when a box opens.
//
// Columns are picked by name from each table's own list. Person-name columns (respondents,
// marshals, filers, owners) are never selected.
import { createHash } from "node:crypto";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { bblOf, isoDay, pull, str, type Want } from "./projects";

export const RECORD_YEARS = 3;
export const PER_LANE = 50;

type DateKind = "ts" | "yyyymmdd";
interface RecordSource {
  lane: string;
  id: string;
  date: { col: string; kind: DateKind };
  /** Where the lot is: a bbl column, or borough + block + lot. */
  lot: { bbl: string } | { boro: string; block: string; lot: string };
  /** Column choices, first present wins: id, type, detail, status, amount. */
  want: Want;
  where?: string;
}

/** The report-card lanes. Field choices list the names each table has used. */
export const RECORD_SOURCES: RecordSource[] = [
  {
    lane: "hpdviol",
    id: "wvxf-dwi5",
    date: { col: "novissueddate", kind: "ts" },
    lot: { bbl: "bbl" },
    want: {
      id: ["violationid"],
      type: ["class"],
      detail: ["novdescription"],
      status: ["currentstatus", "violationstatus"],
      apt: ["apartment"],
    },
  },
  {
    lane: "hpdcomp",
    id: "ygpa-z7cr",
    date: { col: "received_date", kind: "ts" },
    lot: { bbl: "bbl" },
    want: {
      id: ["problem_id", "complaint_id"],
      type: ["major_category"],
      detail: ["minor_category", "problem_code"],
      status: ["problem_status", "complaint_status"],
      apt: ["apartment"],
    },
  },
  {
    lane: "litig",
    id: "59kj-x8nc",
    date: { col: "caseopendate", kind: "ts" },
    lot: { bbl: "bbl" },
    want: {
      id: ["litigationid"],
      type: ["casetype"],
      detail: ["casejudgement", "findingofharassment"],
      status: ["casestatus"],
    },
  },
  {
    lane: "evict",
    id: "6z8x-wfk4",
    date: { col: "executed_date", kind: "ts" },
    lot: { bbl: "bbl" },
    want: {
      id: ["court_index_number", "docket_number"],
      type: ["ejectment"],
      detail: ["eviction_possession"],
      apt: ["eviction_apt_num"],
    },
    where: "residential_commercial_ind = 'Residential'",
  },
  {
    lane: "bedbug",
    id: "wz6d-d3jb",
    date: { col: "filing_date", kind: "ts" },
    lot: { bbl: "bbl" },
    want: {
      id: ["building_id"],
      amount: ["infested_dwelling_unit_count"],
      detail: ["eradicated_unit_count"],
      status: ["re_infested_dwelling_unit"],
    },
  },
  {
    lane: "rodent",
    id: "p937-wjvj",
    date: { col: "inspection_date", kind: "ts" },
    lot: { boro: "boro_code", block: "block", lot: "lot" },
    want: { id: ["job_ticket_or_work_order_id", "job_id"], type: ["inspection_type"], status: ["result"] },
    where: "upper(inspection_type) in ('INITIAL', 'COMPLIANCE')",
  },
  {
    lane: "dobviol",
    id: "3h2n-5cm9",
    date: { col: "issue_date", kind: "yyyymmdd" },
    lot: { boro: "boro", block: "block", lot: "lot" },
    want: {
      id: ["violation_number", "isn_dob_bis_viol"],
      type: ["violation_type", "violation_type_code"],
      detail: ["description"],
      status: ["violation_category"],
    },
  },
  {
    lane: "ecb",
    id: "6bgk-3dad",
    date: { col: "issue_date", kind: "yyyymmdd" },
    lot: { boro: "boro", block: "block", lot: "lot" },
    want: {
      id: ["ecb_violation_number"],
      type: ["violation_type"],
      detail: ["violation_description", "section_law_description1"],
      status: ["ecb_violation_status", "certification_status"],
      amount: ["penality_imposed", "penalty_imposed"],
    },
  },
  {
    lane: "sales",
    id: "w2pb-icbu",
    date: { col: "sale_date", kind: "ts" },
    lot: { boro: "borough", block: "block", lot: "lot" },
    want: { type: ["building_class_category"], detail: ["apartment_number"], amount: ["sale_price"] },
    where: "sale_price > 10000",
  },
];

/** One record: [date, id, type, detail, status, apartment, amount]. */
export const RECORD_FIELDS = ["date", "id", "type", "detail", "status", "apartment", "amount"] as const;

const clean = (v: unknown, max: number) => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
const amount = (v: unknown) => {
  const n = Number(str(v).replace(/[$,]/g, ""));
  return Number.isFinite(n) && str(v).trim() !== "" ? n : null;
};

/** A source's date column as ISO day: timestamps, or DOB's "20240307" text. */
export function recordDay(v: unknown, kind: DateKind) {
  if (kind === "yyyymmdd") {
    const m = str(v)
      .trim()
      .match(/^(\d{4})(\d\d)(\d\d)/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
  }
  return isoDay(v);
}

/** The year's filter on a source's date column. */
export function yearWhere(d: RecordSource["date"], y: number) {
  return d.kind === "yyyymmdd"
    ? `${d.col} >= '${y}0101' AND ${d.col} < '${y + 1}0101'`
    : `${d.col} >= '${y}-01-01T00:00:00' AND ${d.col} < '${y + 1}-01-01T00:00:00'`;
}

/** One record row and its lot, or null without a lot or a date. */
export function recordRow(s: Pick<RecordSource, "lot" | "date">, r: Record<string, unknown>) {
  const bbl = "bbl" in s.lot ? str(r.bbl).replace(/\.0+$/, "") : bblOf(r.boro, r.block, r.lot);
  const date = recordDay(r.date, s.date.kind);
  if (!bbl || !/^[1-5]\d{9}$/.test(bbl) || !date) return null;
  return {
    bbl,
    row: [
      date,
      clean(r.id, 40),
      clean(r.type, 80),
      clean(r.detail, 300),
      clean(r.status, 80),
      clean(r.apt, 20),
      amount(r.amount),
    ] as const,
  };
}

/** Newest first, then by id, so a rebuild writes the same file. */
export const newestFirst = (a: readonly unknown[], b: readonly unknown[]) =>
  str(b[0]).localeCompare(str(a[0])) || str(a[1]).localeCompare(str(b[1]));

export async function buildLotRecords() {
  const now = new Date().getUTCFullYear();
  const years = Array.from({ length: RECORD_YEARS + 1 }, (_, i) => now - RECORD_YEARS + i);
  // lot -> lane -> rows, trimmed to PER_LANE after each source so memory holds one source at a time.
  const lots = new Map<string, Record<string, unknown[][]>>();
  const totals = new Map<string, Record<string, number>>();
  const stamps: Record<string, string> = {};
  const counts: Record<string, number> = {};
  for (const s of RECORD_SOURCES) {
    const lotWant: Want =
      "bbl" in s.lot ? { bbl: [s.lot.bbl] } : { boro: [s.lot.boro], block: [s.lot.block], lot: [s.lot.lot] };
    const want: Want = { ...s.want, ...lotWant, date: [s.date.col] };
    let n = 0;
    try {
      for (const y of years) {
        const got = await pull(s.id, want, () =>
          [yearWhere(s.date, y), s.where]
            .filter(Boolean)
            .map((w) => `(${w})`)
            .join(" AND "),
        );
        stamps[s.id] = got.stamp;
        if (!got.cols.date || (!got.cols.bbl && !got.cols.block))
          throw new Error(`no ${got.cols.date ? "lot" : "date"} column`);
        for (const r of got.rows) {
          const v = recordRow(s, r);
          if (!v) continue;
          n++;
          const lot = lots.get(v.bbl) ?? lots.set(v.bbl, {}).get(v.bbl)!;
          (lot[s.lane] ??= []).push([...v.row]);
          const t = totals.get(v.bbl) ?? totals.set(v.bbl, {}).get(v.bbl)!;
          t[s.lane] = (t[s.lane] ?? 0) + 1;
        }
      }
    } catch (e) {
      log(`lotrecords: ${s.lane} (${s.id}) skipped: ${(e as Error).message}`);
      continue;
    }
    for (const lot of lots.values())
      if (lot[s.lane] && lot[s.lane]!.length > PER_LANE)
        lot[s.lane] = lot[s.lane]!.sort(newestFirst).slice(0, PER_LANE);
    for (const lot of lots.values()) lot[s.lane]?.sort(newestFirst);
    counts[s.lane] = n;
    log(`lotrecords: ${s.lane} ${n.toLocaleString("en-US")} records since ${years[0]}`);
  }
  // One file per tax block (the first six digits of the BBL, as the building files shard).
  const blocks = new Map<
    string,
    Record<string, { records: Record<string, unknown[][]>; total: Record<string, number> }>
  >();
  for (const [bbl, rec] of lots) {
    const k = bbl.slice(0, 6);
    (blocks.get(k) ?? blocks.set(k, {}).get(k)!)[bbl] = { records: rec, total: totals.get(bbl)! };
  }
  const store = openStore();
  const base = `lotrecords/${hash8(
    createHash("sha256")
      .update(JSON.stringify([stamps, counts, years]))
      .digest("hex"),
  )}/`;
  for (const [k, b] of blocks) await store.put(`${PUB}${base}lots/${k}.json`, JSON.stringify(b), "application/json");
  const index = {
    v: 1,
    from: `${years[0]}-01-01`,
    per_lane: PER_LANE,
    /** lots/<first 6 digits of the BBL>.json: BBL -> { records: { lane: rows, newest first }, total: { lane: records in the window } }. */
    fields: RECORD_FIELDS,
    lanes: Object.fromEntries(RECORD_SOURCES.filter((s) => s.lane in counts).map((s) => [s.lane, s.id])),
    blocks: blocks.size,
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const v = await publishDataset(store, {
    dataset: "lotrecords",
    refreshed_at: new Date().toISOString(),
    source_updated_at: stamps,
    watermark: null,
    inputs: Object.fromEntries(Object.keys(stamps).map((id) => [id, `raw/projects/${id}`])),
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, lots: `${base}lots/` },
    headline: { lots: lots.size, blocks: blocks.size, ...counts },
    changes: {
      kind: "publish",
      summary: `The records behind each building's counts since ${years[0]}: ${Object.values(counts)
        .reduce((a, b) => a + b, 0)
        .toLocaleString("en-US")} on ${lots.size.toLocaleString("en-US")} buildings`,
    },
  });
  log(`lotrecords: ${lots.size} lots in ${blocks.size} blocks; ${v}`);
}
