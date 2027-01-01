// The named records behind each building's counts (the drill-down rule: behind every count, the
// public records). Building files carry monthly counts per lane; this publishes the records
// themselves for the report-card lanes, newest first, up to PER_LANE a lane, over the last
// RECORD_YEARS full years and this one, one small file per tax block, read only when a box opens.
//
// Columns are picked by name from each table's own list. Person-name columns (respondents,
// marshals, filers, owners) are never selected.
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB, readControl } from "../publish/publish";
import type { Store } from "../publish/store";
import { RESIDENTIAL_EVICTION } from "../sources/socrata/evictions";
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
    where: RESIDENTIAL_EVICTION,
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

type Lot = { records: Record<string, unknown[][]>; total: Record<string, number> };
interface Layer {
  years: number[];
  built: string;
  stamps: Record<string, string>;
  counts: Record<string, number>;
  lots: number;
}
/** What a published index (v2) says about its layers; the rest of the shape is in buildLotRecords. */
interface IndexV2 {
  v: 2;
  layers: { past?: Layer; now?: Layer };
}
/** A map file: block (first 6 digits of the BBL) -> its block file in each layer that has records. */
type MapFile = Record<string, { past?: string; now?: string }>;

/** Past years are rebuilt weekly: their records change slowly, and the pull is three quarters of the time. */
export const PAST_EVERY_DAYS = 7;
/** Uploads run this many at a time. */
const PUT_AT_ONCE = 16;

/** The block a BBL's records live in, and the map file that names it. */
export const blockOf = (bbl: string) => bbl.slice(0, 6);
export const mapOf = (bbl: string) => bbl.slice(0, 4);
/** Block files are named by content, so a day's rebuild uploads only the blocks whose records changed. */
export const blockPath = (block: string, body: string) => `lotrecords/blocks/${block}.${hash8(body)}.json`;

/** Whether the past layer must be pulled again: missing, other years, or older than a week. */
export function pastIsStale(past: Layer | undefined, years: number[], now: Date, force = false) {
  if (force || !past) return true;
  if (past.years.join() !== years.join()) return true;
  return now.getTime() - Date.parse(past.built) > (PAST_EVERY_DAYS - 0.5) * 86_400_000;
}

/** Pull one layer's years from every source: lot -> lane -> rows, newest first, PER_LANE at most. */
async function gather(years: number[], get: typeof pull) {
  const lots = new Map<string, Lot>();
  const stamps: Record<string, string> = {};
  const counts: Record<string, number> = {};
  for (const s of RECORD_SOURCES) {
    const lotWant: Want =
      "bbl" in s.lot ? { bbl: [s.lot.bbl] } : { boro: [s.lot.boro], block: [s.lot.block], lot: [s.lot.lot] };
    const want: Want = { ...s.want, ...lotWant, date: [s.date.col] };
    let n = 0;
    // Rows land here first, so a source that fails halfway leaves the layer as it was.
    const got = new Map<string, unknown[][]>();
    try {
      for (const y of years) {
        const p = await get(s.id, want, () =>
          [yearWhere(s.date, y), s.where]
            .filter(Boolean)
            .map((w) => `(${w})`)
            .join(" AND "),
        );
        stamps[s.id] = p.stamp;
        if (!p.cols.date || (!p.cols.bbl && !p.cols.block)) throw new Error(`no ${p.cols.date ? "lot" : "date"} column`);
        for (const r of p.rows) {
          const v = recordRow(s, r);
          if (!v) continue;
          n++;
          (got.get(v.bbl) ?? got.set(v.bbl, []).get(v.bbl)!).push([...v.row]);
        }
      }
    } catch (e) {
      log(`lotrecords: ${s.lane} (${s.id}) skipped: ${(e as Error).message}`);
      delete stamps[s.id];
      continue;
    }
    // Trimmed after each source, so memory holds one source's rows at a time.
    for (const [bbl, rows] of got) {
      const lot = lots.get(bbl) ?? lots.set(bbl, { records: {}, total: {} }).get(bbl)!;
      lot.records[s.lane] = rows.sort(newestFirst).slice(0, PER_LANE);
      lot.total[s.lane] = rows.length;
    }
    counts[s.lane] = n;
    log(`lotrecords: ${s.lane} ${n.toLocaleString("en-US")} records in ${years.join(", ")}`);
  }
  return { lots, stamps, counts };
}

/** One JSON body per block: BBL -> { records: { lane: rows, newest first }, total: { lane: records } }. */
export function blockBodies(lots: Map<string, Lot>) {
  const blocks = new Map<string, Record<string, Lot>>();
  for (const [bbl, lot] of [...lots].sort(([a], [b]) => a.localeCompare(b)))
    (blocks.get(blockOf(bbl)) ?? blocks.set(blockOf(bbl), {}).get(blockOf(bbl))!)[bbl] = lot;
  return new Map([...blocks].map(([k, b]) => [k, JSON.stringify(b)]));
}

/**
 * The next maps from the last ones: the past layer's files kept (past undefined) or replaced, this
 * year's always replaced. Returns the map files, the block files to upload, and the files no longer named.
 */
export function nextMaps(prev: Map<string, MapFile>, past: Map<string, string> | undefined, now: Map<string, string>) {
  const named = new Set<string>();
  const pastPaths = new Map<string, string>();
  for (const m of prev.values())
    for (const [k, e] of Object.entries(m)) {
      for (const f of Object.values(e)) if (f) named.add(f);
      if (!past && e.past) pastPaths.set(k, e.past);
    }
  const upload = new Map<string, string>();
  const place = (bodies: Map<string, string>, into: Map<string, string>) => {
    for (const [k, body] of bodies) {
      const p = blockPath(k, body);
      into.set(k, p);
      if (!named.has(p)) upload.set(p, body);
    }
  };
  if (past) place(past, pastPaths);
  const nowPaths = new Map<string, string>();
  place(now, nowPaths);
  const maps = new Map<string, MapFile>();
  for (const k of [...new Set([...pastPaths.keys(), ...nowPaths.keys()])].sort()) {
    const m = maps.get(mapOf(k)) ?? maps.set(mapOf(k), {}).get(mapOf(k))!;
    m[k] = { ...(pastPaths.has(k) ? { past: pastPaths.get(k) } : {}), ...(nowPaths.has(k) ? { now: nowPaths.get(k) } : {}) };
  }
  const kept = new Set([...maps.values()].flatMap((m) => Object.values(m).flatMap((e) => Object.values(e))));
  return { maps, upload, retired: [...named].filter((f) => !kept.has(f)).sort() };
}

/** A lot's records across layers, as a reader merges them: newest first, PER_LANE a lane, totals added. */
export function mergeLots(parts: (Lot | undefined)[], perLane = PER_LANE): Lot | undefined {
  const have = parts.filter((p): p is Lot => !!p);
  if (!have.length) return undefined;
  const out: Lot = { records: {}, total: {} };
  for (const p of have) {
    for (const [lane, rows] of Object.entries(p.records)) (out.records[lane] ??= []).push(...rows);
    for (const [lane, n] of Object.entries(p.total)) out.total[lane] = (out.total[lane] ?? 0) + n;
  }
  for (const lane of Object.keys(out.records)) out.records[lane] = out.records[lane]!.sort(newestFirst).slice(0, perLane);
  return out;
}

const readJson = async <T>(store: Store, key: string) => {
  const b = await store.get(key);
  return b ? (JSON.parse(new TextDecoder().decode(b)) as T) : undefined;
};

/** Run fn over items, n at a time. */
async function each<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]!);
  }));
}

/** What the last published version left: its index, maps and retired files (v2 only). */
async function lastVersion(store: Store) {
  const ctl = await readControl(store, "lotrecords");
  if (!ctl) return undefined;
  const m = await readJson<{ files?: Record<string, string> }>(store, `${PUB}manifests/lotrecords/${ctl.current}.json`);
  if (!m?.files?.state || !m.files.index || !m.files.maps) return undefined;
  const index = await readJson<IndexV2>(store, PUB + m.files.index);
  const state = await readJson<{ maps: string[]; retired: string[] }>(store, PUB + m.files.state);
  if (index?.v !== 2 || !state) return undefined;
  const maps = new Map<string, MapFile>();
  await each(state.maps, PUT_AT_ONCE, async (name) => {
    const f = await readJson<MapFile>(store, `${PUB}${m.files!.maps}${name}.json`);
    if (!f) throw new Error(`lotrecords: the last version's map ${name} is missing`);
    maps.set(name, f);
  });
  return { index, maps, retired: state.retired };
}

/**
 * The daily build. Two layers: this year, pulled every day, and the RECORD_YEARS full years
 * before it, pulled weekly (or with --full). Block files are named by content and shared between
 * versions, so a day uploads only the blocks that changed, plus small map files that name them.
 * Block files the last version stopped naming are deleted one version later, so a reader holding
 * the last index still finds its files.
 */
export async function buildLotRecords(opts: { full?: boolean; store?: Store; pull?: typeof pull; today?: Date } = {}) {
  const store = opts.store ?? openStore();
  const get = opts.pull ?? pull;
  const today = opts.today ?? new Date();
  const year = today.getUTCFullYear();
  const pastYears = Array.from({ length: RECORD_YEARS }, (_, i) => year - RECORD_YEARS + i);
  const last = opts.full ? undefined : await lastVersion(store);
  const built = today.toISOString();

  let past: Map<string, string> | undefined;
  let pastLayer = last?.index.layers.past;
  if (pastIsStale(pastLayer, pastYears, today, opts.full)) {
    const g = await gather(pastYears, get);
    const skipped = RECORD_SOURCES.filter((s) => !(s.lane in g.counts));
    if (skipped.length && last?.index.layers.past && pastLayer?.years.join() === pastYears.join())
      log(`lotrecords: keeping last week's earlier years; ${skipped.map((s) => s.lane).join(", ")} failed`);
    else {
      past = blockBodies(g.lots);
      pastLayer = { years: pastYears, built, stamps: g.stamps, counts: g.counts, lots: g.lots.size };
    }
  } else log(`lotrecords: earlier years from ${pastLayer!.built.slice(0, 10)}`);

  const g = await gather([year], get);
  const skipped = RECORD_SOURCES.filter((s) => !(s.lane in g.counts)).map((s) => s.lane);
  // A source that failed today would drop its lane until tomorrow: keep yesterday's version instead.
  if (skipped.length && last) throw new Error(`lotrecords: ${skipped.join(", ")} failed; the last version stays`);
  const nowLayer: Layer = { years: [year], built, stamps: g.stamps, counts: g.counts, lots: g.lots.size };
  const now = blockBodies(g.lots);
  g.lots.clear();

  const { maps, upload, retired } = nextMaps(last?.maps ?? new Map(), past, now);
  log(`lotrecords: ${upload.size.toLocaleString("en-US")} block files to upload, ${retired.length.toLocaleString("en-US")} no longer named`);
  await each([...upload], PUT_AT_ONCE, ([p, body]) => store.put(PUB + p, body, "application/json"));

  const mapBodies = [...maps].map(([name, m]) => [name, JSON.stringify(m)] as const);
  const base = `lotrecords/${hash8(mapBodies.map(([n, b]) => `${n}:${b}`).join("\n"))}/`;
  await each(mapBodies, PUT_AT_ONCE, ([name, body]) => store.put(`${PUB}${base}maps/${name}.json`, body, "application/json"));
  const blocks = [...maps.values()].reduce((a, m) => a + Object.keys(m).length, 0);
  const counts: Record<string, number> = {};
  for (const l of [pastLayer, nowLayer])
    for (const [lane, n] of Object.entries(l?.counts ?? {})) counts[lane] = (counts[lane] ?? 0) + n;
  const layers = { ...(pastLayer ? { past: pastLayer } : {}), now: nowLayer };
  const from = `${(pastLayer?.years[0] ?? year)}-01-01`;
  const index = {
    v: 2,
    from,
    per_lane: PER_LANE,
    fields: RECORD_FIELDS,
    lanes: Object.fromEntries(RECORD_SOURCES.filter((s) => s.lane in counts).map((s) => [s.lane, s.id])),
    blocks,
    /**
     * maps/<first 4 digits of the BBL>.json: block (first 6 digits) -> { past?, now? }, each a block
     * file under pub/: BBL -> { records: { lane: rows, newest first }, total: { lane: records } }.
     * A reader merges a lot's layers (mergeLots): rows newest first, PER_LANE a lane, totals added.
     */
    maps: `${base}maps/`,
    layers,
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  await store.put(`${PUB}${base}state.json`, JSON.stringify({ maps: mapBodies.map(([n]) => n), retired }), "application/json");
  const stamps = { ...pastLayer?.stamps, ...nowLayer.stamps };
  const v = await publishDataset(store, {
    dataset: "lotrecords",
    refreshed_at: built,
    source_updated_at: stamps,
    watermark: null,
    inputs: Object.fromEntries(Object.keys(stamps).map((id) => [id, `raw/projects/${id}`])),
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, maps: `${base}maps/`, state: `${base}state.json` },
    headline: { blocks, lots_earlier: pastLayer?.lots ?? 0, lots_this_year: nowLayer.lots, ...counts },
    changes: {
      kind: "publish",
      summary: `The records behind each building's counts since ${from.slice(0, 4)}: ${Object.values(counts)
        .reduce((a, b) => a + b, 0)
        .toLocaleString("en-US")}, ${upload.size.toLocaleString("en-US")} blocks changed`,
    },
  }, { yearsMoved: last?.index.layers.past !== undefined && last.index.layers.past.years.join() !== pastLayer?.years.join() });
  // Only now that the new version is current: the files the last version had already stopped naming.
  const kept = new Set(upload.keys());
  for (const m of maps.values()) for (const e of Object.values(m)) for (const f of Object.values(e)) if (f) kept.add(f);
  const gone = (last?.retired ?? []).filter((f) => !kept.has(f));
  await each(gone, PUT_AT_ONCE, (f) => store.delete(PUB + f));
  log(`lotrecords: ${blocks} blocks; ${v}; deleted ${gone.length} old block files`);
}
