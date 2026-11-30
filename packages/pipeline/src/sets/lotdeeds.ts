// bun pipeline sets:lotdeeds. Every sale and mortgage recorded on a lot since 2003, from ACRIS:
// the deeds (with price) and the mortgages and mortgage agreements (with amount), newest first.
// The home report's timeline: "sold in 2004 for $610,000, refinanced three times since".
//
// No party is ever read: only the master table (type, dates, amount) and the legals table (lots).
// A deed that covers several lots carries one price for all of them; each lot's row says how many
// lots shared it, so a portfolio price is never shown as one building's. Condo unit deeds fold into
// their building's billing lot as a summary (units sold, median price), not a list.
//
// The pull is incremental: the warehouse keeps every document so far, and later runs read only
// documents recorded since the newest one kept (the last day again, de-duplicated). The publish is
// weekly (DEEDS_EVERY_DAYS), like lotstatus: every build rewrites every block file.
import { appendFile, mkdir, rm } from "node:fs/promises";
import { blockOf } from "@bludhaven/schema/building";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { get } from "../buildings/pull";
import { openStore, publishDataset, PUB, readControl } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { refPath } from "../sources/points/refs";
import { contentHash } from "./lotfacts";
import { pull, str, type Want } from "./projects";

export const DEEDS = {
  master: "bnx9-e6tj",
  legals: "8h5j-fqxa",
  since: "2003-01-01T00:00:00",
} as const;
export const DEEDS_EVERY_DAYS = 7;
/** ACRIS doc types kept: a sale, and the ways debt on a lot is recorded. Timeshare, life-estate and correction deeds are left out. */
export const DOC_KINDS: Record<string, "sale" | "mortgage" | "agreement"> = {
  DEED: "sale",
  DEEDO: "sale",
  MTGE: "mortgage",
  AGMT: "agreement",
  // Mortgage and consolidation: a new loan folded into the old ones, recorded with the total.
  "M&CON": "agreement",
  MCON: "agreement",
};
/** Newest entries kept per lot and list. */
export const PER_LOT = 8;
/** A deed at or under this is a nominal transfer (no real price). */
export const NOMINAL = 1000;

export const deedsDir = (...p: string[]) => paths.warehouse("deeds", ...p);

/** Sale: [date, price, lots on the deed, percent conveyed or null]. Debt: [date, amount, kind, lots]. */
export type SaleRow = [string, number, number, number | null];
export type DebtRow = [string, number, "mortgage" | "agreement", number];
export interface DeedFact {
  sales?: SaleRow[];
  debt?: DebtRow[];
  n_sales?: number;
  n_debt?: number;
  /** A condo building: its units' sales, folded in. */
  units?: { sold: number; last: string; median_2y: number | null; n_2y: number };
}

/** SQL for a document's date: the signing day when it falls within two years before the recording, else the recording day. */
export const DATE_SQL = `CASE WHEN try_cast(left(signed, 10) AS DATE) BETWEEN try_cast(left(recorded, 10) AS DATE) - INTERVAL 2 YEAR
    AND try_cast(left(recorded, 10) AS DATE) THEN try_cast(left(signed, 10) AS DATE) ELSE try_cast(left(recorded, 10) AS DATE) END`;

/** SQL for ACRIS's percent_trans: null for the whole property (or unknown), else the percent. */
export const PCT_SQL = `CASE WHEN try_cast(pct AS DOUBLE) > 0 AND try_cast(pct AS DOUBLE) < 100 THEN try_cast(pct AS DOUBLE) END`;

/**
 * One row per lot, list and kept document (the newest PER_LOT), with the list's count, plus one row
 * per condo building for its units. A unit lot (not in PLUTO) folds into its billing lot (75xx) from
 * DOF's condo table when given (unit, billing), else when its block has exactly one billing lot; a unit
 * it can't place stays on its own lot.
 */
export function deedRowsSql(src: { lots: string; docs: string; pluto: string; condo?: string }, today: string) {
  const kind = `CASE type ${Object.entries(DOC_KINDS)
    .map(([t, k]) => `WHEN '${t}' THEN '${k}'`)
    .join(" ")} END`;
  const two = `DATE ${q(today)} - INTERVAL 2 YEAR`;
  return `WITH n AS (SELECT doc, count(DISTINCT bbl)::INT lots FROM read_parquet(${q(src.lots)}) GROUP BY doc),
    p AS (SELECT DISTINCT bbl FROM read_parquet(${q(src.pluto)})),
    billing AS (SELECT left(bbl, 6) blk, min(bbl) b FROM p WHERE try_cast(right(bbl, 4) AS INT) BETWEEN 7501 AND 7599
      GROUP BY 1 HAVING count(*) = 1),
    c AS (${src.condo ? `SELECT DISTINCT ON (unit) unit, billing FROM read_parquet(${q(src.condo)})` : "SELECT NULL::VARCHAR unit, NULL::VARCHAR billing WHERE false"}),
    t AS (SELECT l.bbl, m.doc, ${kind} kind, ${DATE_SQL} date, round(m.amount)::BIGINT amount, ${PCT_SQL} pct, n.lots,
        CASE WHEN p.bbl IS NULL THEN coalesce(c.billing, billing.b) END building
      FROM read_parquet(${q(src.lots)}) l JOIN read_parquet(${q(src.docs)}) m USING (doc) JOIN n USING (doc)
      LEFT JOIN p ON p.bbl = l.bbl LEFT JOIN billing ON billing.blk = left(l.bbl, 6) LEFT JOIN c ON c.unit = l.bbl),
    own AS (SELECT bbl, CASE WHEN kind = 'sale' THEN 'sales' ELSE 'debt' END list, doc, kind, date, amount, pct, lots,
        row_number() OVER w rn, count(*) OVER (PARTITION BY bbl, list) total
      FROM t WHERE building IS NULL AND date IS NOT NULL AND kind IS NOT NULL
        -- A $0 mortgage paper is a modification or spreader with no new money: it would crowd out the loans.
        AND (kind = 'sale' OR amount > ${NOMINAL})
      WINDOW w AS (PARTITION BY bbl, list ORDER BY date DESC, doc DESC)),
    units AS (SELECT building bbl, count(DISTINCT doc)::INT sold, max(date) last,
        list(amount) FILTER (WHERE date >= ${two} AND lots = 1 AND amount > ${NOMINAL} AND pct IS NULL) recent
      FROM t WHERE building IS NOT NULL AND kind = 'sale' AND date IS NOT NULL GROUP BY 1)
    SELECT bbl, list, strftime(date, '%Y-%m-%d') date, amount, pct, lots, kind, total::INT total, NULL::INT sold, NULL::BIGINT[] recent
      FROM own WHERE rn <= ${PER_LOT}
    UNION ALL SELECT bbl, 'units', strftime(last, '%Y-%m-%d'), NULL, NULL, NULL, NULL, NULL, sold, recent FROM units
    ORDER BY bbl, list, date DESC`;
}

export interface DeedSqlRow {
  bbl: string;
  list: "sales" | "debt" | "units";
  date: string;
  amount: number | bigint | null;
  pct: number | null;
  lots: number | null;
  kind: "sale" | "mortgage" | "agreement" | null;
  total: number | null;
  sold: number | null;
  recent: (number | bigint)[] | null;
}

/** deedRowsSql's rows into each lot's fact. A condo median needs 3+ recent single-unit sales. */
export function assemble(rows: DeedSqlRow[]) {
  const out = new Map<string, DeedFact>();
  for (const r of rows) {
    const f = out.get(r.bbl) ?? {};
    out.set(r.bbl, f);
    if (r.list === "units") {
      const xs = (r.recent ?? []).map(Number);
      f.units = { sold: Number(r.sold), last: r.date, median_2y: xs.length >= 3 ? median(xs) : null, n_2y: xs.length };
    } else if (r.list === "sales") {
      (f.sales ??= []).push([r.date, Number(r.amount), Number(r.lots), r.pct]);
      f.n_sales = Number(r.total);
    } else {
      (f.debt ??= []).push([r.date, Number(r.amount), r.kind as "mortgage" | "agreement", Number(r.lots)]);
      f.n_debt = Number(r.total);
    }
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
};

export const DEEDS_EXPECT: Expectations = {
  lots: {
    range: [400_000, 900_000],
    why: "most of the city's ~860k tax lots have a deed or mortgage recorded since 2003",
  },
  sale_lots: { range: [300_000, 850_000], why: "lots with a recorded deed since 2003" },
  debt_lots: { range: [300_000, 850_000], why: "lots with a recorded mortgage since 2003" },
  condo_buildings: { range: [3_000, 12_000], why: "PLUTO counts about 7,000 condo billing lots" },
  sales_last_year: { range: [25_000, 120_000], why: "DOF's rolling sales count 50-80k priced sales a year" },
};

const json = async <T>(id: string, params: Record<string, string>) => {
  const u = new URL(`${config.socrata.domain}/resource/${id}.json`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return JSON.parse(new TextDecoder().decode(await get(u))) as T[];
};
const BATCH = 400;
const PARALLEL = 6;
const kinds = Object.keys(DOC_KINDS)
  .map((t) => `'${t}'`)
  .join(",");

/** New documents since `since` into `file` (ndjson), by document id pages. Returns their ids. */
async function pullMaster(since: string, file: string) {
  const ids: string[] = [];
  let last = "";
  for (;;) {
    const page = await json<Record<string, string>>(DEEDS.master, {
      $select: "document_id, doc_type, document_date, document_amt, recorded_datetime, percent_trans",
      $where: `doc_type in(${kinds}) AND recorded_datetime>='${since}'${last ? ` AND document_id>${q(last)}` : ""}`,
      $order: "document_id",
      $limit: "50000",
    });
    if (!page.length) break;
    await appendFile(file, page.map((r) => JSON.stringify(r)).join("\n") + "\n");
    for (const r of page) ids.push(r.document_id!);
    last = page.at(-1)!.document_id!;
    if (ids.length % 500_000 < 50_000) log(`  deeds: ${ids.length.toLocaleString()} documents`);
    if (page.length < 50_000) break;
  }
  return ids;
}

/** The lots of `ids` into `file` (ndjson), a few batches at a time. */
async function pullLegals(ids: string[], file: string) {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += BATCH) batches.push(ids.slice(i, i + BATCH));
  let next = 0,
    done = 0;
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      while (next < batches.length) {
        const b = batches[next++]!;
        const rows = await json<Record<string, string>>(DEEDS.legals, {
          $select: "document_id, borough, block, lot",
          $where: `document_id in(${b.map((i) => `'${i.replace(/[^0-9A-Z_]/gi, "")}'`).join(",")})`,
          $limit: "50000",
        });
        if (rows.length) await appendFile(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
        if (++done % 1000 === 0)
          log(`  deeds: lots for ${done.toLocaleString()} of ${batches.length.toLocaleString()} batches`);
      }
    }),
  );
}

/** Pull what is new into the warehouse (docs.parquet, lots.parquet). */
export async function pullDeeds(opts: { force?: boolean } = {}) {
  await mkdir(deedsDir(), { recursive: true });
  const metaFile = deedsDir("meta.json"),
    docsFile = deedsDir("docs.parquet"),
    lotsFile = deedsDir("lots.parquet");
  const have = !opts.force && (await Bun.file(docsFile).exists()) && (await Bun.file(lotsFile).exists());
  const meta =
    have && (await Bun.file(metaFile).exists())
      ? ((await Bun.file(metaFile).json()) as { through: string })
      : undefined;
  const since = meta ? `${meta.through.slice(0, 10)}T00:00:00` : DEEDS.since;
  const mFile = deedsDir("new-master.ndjson"),
    lFile = deedsDir("new-legals.ndjson");
  await rm(mFile, { force: true });
  await rm(lFile, { force: true });
  const t0 = performance.now();
  const ids = await pullMaster(since, mFile);
  log(`deeds: ${ids.length.toLocaleString()} documents recorded since ${since.slice(0, 10)}`);
  if (!ids.length) return;
  await pullLegals(ids, lFile);

  const d = await Duck.open();
  const bbl = `borough::VARCHAR || lpad(try_cast(block AS INTEGER)::VARCHAR, 5, '0') || lpad(try_cast(lot AS INTEGER)::VARCHAR, 4, '0')`;
  await d.run(`CREATE TABLE m AS SELECT document_id doc, doc_type type, document_date signed,
      recorded_datetime recorded, coalesce(try_cast(document_amt AS DOUBLE), 0) amount, percent_trans pct
    FROM read_json(${q(mFile)}, format='newline_delimited', columns={document_id:'VARCHAR', doc_type:'VARCHAR',
      document_date:'VARCHAR', document_amt:'VARCHAR', recorded_datetime:'VARCHAR', percent_trans:'VARCHAR'})`);
  await d.run(`CREATE TABLE l AS SELECT DISTINCT document_id doc, ${bbl} bbl
    FROM read_json(${q(lFile)}, format='newline_delimited', columns={document_id:'VARCHAR', borough:'VARCHAR', block:'VARCHAR', lot:'VARCHAR'})
    WHERE regexp_full_match(${bbl}, '[1-5][0-9]{9}')`);
  const through = (await d.one<{ t: string | null }>(`SELECT max(recorded) t FROM m`))?.t ?? since;
  const newDocs = have
    ? `SELECT * FROM read_parquet(${q(docsFile)}) WHERE doc NOT IN (SELECT doc FROM m) UNION ALL `
    : "";
  const newLots = have
    ? `SELECT * FROM read_parquet(${q(lotsFile)}) WHERE doc NOT IN (SELECT doc FROM m) UNION ALL `
    : "";
  await d.run(
    `COPY (${newDocs}SELECT DISTINCT ON (doc) * FROM m ORDER BY doc) TO ${q(docsFile + ".tmp")} (FORMAT parquet)`,
  );
  await d.run(`COPY (${newLots}SELECT * FROM l ORDER BY doc) TO ${q(lotsFile + ".tmp")} (FORMAT parquet)`);
  const n = await d.one<{ docs: number; lots: number }>(
    `SELECT (SELECT count(*) FROM read_parquet(${q(docsFile + ".tmp")}))::INT docs, (SELECT count(*) FROM read_parquet(${q(lotsFile + ".tmp")}))::INT lots`,
  );
  d.close();
  await Bun.write(docsFile, Bun.file(docsFile + ".tmp"));
  await Bun.write(lotsFile, Bun.file(lotsFile + ".tmp"));
  await rm(docsFile + ".tmp");
  await rm(lotsFile + ".tmp");
  await rm(mFile);
  await rm(lFile);
  await Bun.write(metaFile, JSON.stringify({ through, pulled_at: new Date().toISOString() }));
  log(
    `deeds: warehouse holds ${n?.docs.toLocaleString()} documents on ${n?.lots.toLocaleString()} lot rows, through ${through.slice(0, 10)} (${((performance.now() - t0) / 60_000).toFixed(1)} min)`,
  );
}

/**
 * DOF's Digital Tax Map condo units name each unit lot's condo by borough and condo number; PLUTO
 * carries the same number (condono) on the condo's billing lot (75xx). Together: unit -> billing lot.
 */
export const CONDO_UNITS = {
  id: "eguu-7ie3",
  want: { unit: ["unit_bbl"], key: ["condo_key"], number: ["condo_number"] } satisfies Want,
};
export const PLUTO_CONDO = { id: "64uk-42ks", want: { bbl: ["bbl"], condo: ["condono"] } satisfies Want };

const lotText = (v: unknown) => str(v).replace(/\.0+$/, "").trim();
/** A condo's key: borough digit and the five-digit condo number ("100835"). */
export const condoKey = (boro: string, number: unknown) => {
  const n = Number.parseInt(str(number), 10);
  return /^[1-5]$/.test(boro) && n > 0 ? `${boro}${String(n).padStart(5, "0")}` : null;
};

/** Unit lot -> billing lot pairs, from the two tables' rows. A condo whose key has more than one billing lot is left out. */
export function unitBilling(units: Record<string, unknown>[], pluto: Record<string, unknown>[]) {
  const billing = new Map<string, string | null>();
  for (const r of pluto) {
    const b = lotText(r.bbl);
    if (!/^[1-5]\d{5}75\d\d$/.test(b)) continue;
    const k = condoKey(b[0]!, r.condo);
    if (k) billing.set(k, billing.has(k) && billing.get(k) !== b ? null : b);
  }
  const out: [string, string][] = [];
  for (const r of units) {
    const u = lotText(r.unit);
    if (!/^[1-5]\d{9}$/.test(u)) continue;
    const k = /^[1-5]\d{5}$/.test(lotText(r.key)) ? lotText(r.key) : condoKey(u[0]!, r.number);
    const b = k ? billing.get(k) : undefined;
    if (b) out.push([u, b]);
  }
  return out;
}

/** The unit -> billing lot table as parquet, or undefined (the one-billing-lot-per-block rule then stands alone). */
async function condoTable() {
  try {
    const units = await pull(CONDO_UNITS.id, CONDO_UNITS.want, (c) => `${c.unit} IS NOT NULL`);
    const pluto = await pull(PLUTO_CONDO.id, PLUTO_CONDO.want, (c) => `${c.condo} IS NOT NULL`);
    const rows = unitBilling(units.rows, pluto.rows);
    if (!rows.length) throw new Error("no unit and billing lot pairs");
    const file = deedsDir("condo.ndjson");
    await Bun.write(file, rows.map(([unit, billing]) => JSON.stringify({ unit, billing })).join("\n") + "\n");
    const out = deedsDir("condo.parquet");
    const d = await Duck.open();
    await d.run(
      `COPY (SELECT * FROM read_json(${q(file)}, format='newline_delimited', columns={unit:'VARCHAR', billing:'VARCHAR'})) TO ${q(out)} (FORMAT parquet)`,
    );
    d.close();
    await rm(file);
    log(
      `lotdeeds: ${rows.length.toLocaleString()} of ${units.rows.length.toLocaleString()} condo units placed on their billing lot (${CONDO_UNITS.id} ${units.stamp}, PLUTO ${pluto.stamp})`,
    );
    return out;
  } catch (e) {
    log(`lotdeeds: condo table (${CONDO_UNITS.id}) skipped: ${(e as Error).message.slice(0, 200)}`);
    return undefined;
  }
}

export async function buildLotDeeds(opts: { full?: boolean; accept?: boolean; force?: boolean } = {}) {
  const store = openStore();
  const ctl = await readControl(store, "lotdeeds");
  await pullDeeds({ force: opts.force });
  if (ctl && !opts.full && !opts.force) {
    const m = await store.get(`${PUB}manifests/lotdeeds/${ctl.current}.json`);
    const at = m ? (JSON.parse(new TextDecoder().decode(m)) as { refreshed_at?: string }).refreshed_at : undefined;
    if (at && Date.now() - Date.parse(at) < DEEDS_EVERY_DAYS * 864e5) {
      log(
        `lotdeeds: published ${at.slice(0, 10)}, under ${DEEDS_EVERY_DAYS} days ago; pulled only (--full to publish)`,
      );
      return;
    }
  }
  const meta = (await Bun.file(deedsDir("meta.json")).json()) as { through: string };
  const today = new Date().toISOString().slice(0, 10);

  const condo = await condoTable();
  const d = await Duck.open();
  const rows = await d.all<DeedSqlRow>(
    deedRowsSql(
      { lots: deedsDir("lots.parquet"), docs: deedsDir("docs.parquet"), pluto: refPath("pluto_bbl"), condo },
      today,
    ),
  );
  const last = String(Number(today.slice(0, 4)) - 1);
  const salesLastYear = Number(
    (
      await d.one<{ n: number }>(
        `SELECT count(*)::INT n FROM read_parquet(${q(deedsDir("docs.parquet"))}) WHERE type IN (${Object.keys(
          DOC_KINDS,
        )
          .filter((t) => DOC_KINDS[t] === "sale")
          .map(q)
          .join(",")}) AND amount > ${NOMINAL} AND left(recorded, 4) = ${q(last)}`,
      )
    )?.n ?? 0,
  );
  d.close();
  const facts = assemble(rows);
  rows.length = 0;

  const count = (f: (x: DeedFact) => boolean) => [...facts.values()].filter(f).length;
  const headline = {
    lots: facts.size,
    sale_lots: count((f) => !!f.sales),
    debt_lots: count((f) => !!f.debt),
    condo_buildings: count((f) => !!f.units),
    sales_last_year: salesLastYear,
  };
  log(`lotdeeds: headline ${JSON.stringify(headline)}`);
  assertExpected("lotdeeds", headline, DEEDS_EXPECT, opts.accept);

  const blocks = new Map<string, Record<string, DeedFact>>();
  for (const [b, f] of [...facts].sort(([a], [c]) => a.localeCompare(c))) {
    const k = blockOf(b);
    const o = blocks.get(k) ?? {};
    o[b] = f;
    blocks.set(k, o);
  }
  const set = contentHash([meta.through], [...blocks]);
  const base = `lotdeeds/${set}/`;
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
  const index = {
    v: 1,
    through: meta.through.slice(0, 10),
    since: DEEDS.since.slice(0, 10),
    kinds: DOC_KINDS,
    nominal: NOMINAL,
    per_lot: PER_LOT,
    fields: {
      sales: "[date, price, lots on the deed (the price is for all of them), percent conveyed or null]",
      debt: "[date, amount, mortgage | agreement (a consolidation or modification: the total debt), lots on the document]; only documents over the nominal amount",
      units:
        "condo building: unit deeds since 2003, the latest, and the median single-unit price in the last two years (3+ sales)",
    },
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as {
    datasets: Record<string, unknown>;
  };
  const v = await publishDataset(store, {
    dataset: "lotdeeds",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { [DEEDS.master]: meta.through, [DEEDS.legals]: meta.through },
    watermark: null,
    inputs: { [DEEDS.master]: "warehouse/deeds/docs.parquet", [DEEDS.legals]: "warehouse/deeds/lots.parquet" },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, lots: `${base}lots/` },
    headline: { ...headline, blocks: blocks.size },
    changes: {
      kind: "publish",
      summary: root.datasets.lotdeeds
        ? "Sales and mortgages refreshed"
        : `Sales and mortgages recorded since 2003 for ${facts.size.toLocaleString("en-US")} tax lots`,
    },
  });
  log(
    `lotdeeds: ${facts.size.toLocaleString()} lots in ${blocks.size.toLocaleString()} blocks; ${JSON.stringify(headline)}; ${v}`,
  );
}
