// ADR 0034: a daily archive of the city records Open Data overwrites. HPD closes a violation, DOB
// dismisses a complaint, a registration names a new corporate owner, and the portal keeps only the
// latest version of the row. Each day this keeps the rows that changed, as they stood that day, in
// the bucket under archive/ (outside pub/, so nothing is served), and what it has already seen
// under state/archive/.
//
// Two ways to find what changed, chosen per source from how the portal stamps it (checked
// 2026-11-30):
// - cursor: rows whose :updated_at is past the last run's newest. HPD violations and complaints,
//   DOB and ECB violations, 311 (HPD and DOB only) and ACRIS stamp only the rows they touch (311
//   sometimes restamps a few hundred thousand unchanged rows; the content check below drops them).
// - snapshot: HPD registrations and contacts restamp every row each month, so when the dataset's
//   rowsUpdatedAt moves the whole table is pulled and compared with the last copy.
// Either way a row is kept only when its content differs from the last version kept, so a restamp
// costs a pull but no storage.
//
// Columns are every column the portal lists except those that can name a person (ADR 0013): the
// owner, respondent, filer and the like are never selected. The one name kept is a registration's
// corporate owner, and only when it reads as an organization (asOrg).
import { mkdir, rm } from "node:fs/promises";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { get } from "../buildings/pull";
import { asOrg } from "../owners/acris";
import { openStore } from "../publish/publish";
import type { Store } from "../publish/store";

export interface ArchiveSource {
  key: string;
  id: string;
  name: string;
  /** The columns that name one record. */
  rowKey: string[];
  mode: "cursor" | "snapshot";
  /** Always applied (311: only the housing agencies). */
  where?: string;
  /** A cursor source's first pull: only what can still change (open violations), not all history. */
  baseline?: string;
  /** Columns kept although the name rule would drop them; each value goes through `clean`. */
  allow?: string[];
  clean?: (col: string, v: string | null) => string | null;
}

/** A first pull of the rows the portal loaded in the last two months. */
function recentLoads() {
  return `:updated_at > ${q(new Date(Date.now() - 62 * 864e5).toISOString().slice(0, 10))}`;
}

export const ARCHIVE: ArchiveSource[] = [
  {
    key: "hpd-violations",
    id: "wvxf-dwi5",
    name: "HPD violations",
    rowKey: ["violationid"],
    mode: "cursor",
    baseline: "violationstatus = 'Open'",
  },
  {
    key: "hpd-complaints",
    id: "ygpa-z7cr",
    name: "HPD complaints and problems",
    rowKey: ["problem_id"],
    mode: "cursor",
    baseline: "complaint_status = 'OPEN'",
  },
  {
    key: "dob-violations",
    id: "3h2n-5cm9",
    name: "DOB violations",
    rowKey: ["isn_dob_bis_viol"],
    mode: "cursor",
    baseline: "violation_category like '%ACTIVE%'",
  },
  {
    key: "ecb-violations",
    id: "6bgk-3dad",
    name: "ECB violations",
    rowKey: ["ecb_violation_number"],
    mode: "cursor",
    baseline: "ecb_violation_status = 'ACTIVE'",
  },
  {
    key: "311-housing",
    id: "erm2-nwe9",
    name: "311 requests to HPD and DOB",
    rowKey: ["unique_key"],
    mode: "cursor",
    where: "agency in('HPD','DOB')",
    baseline: "status != 'Closed'",
  },
  // ACRIS has no "open": its first pull is the last two monthly loads, not 17M documents (about
  // 6 hours anonymously, Nov 30).
  {
    key: "acris-master",
    id: "bnx9-e6tj",
    name: "ACRIS documents",
    rowKey: ["document_id"],
    mode: "cursor",
    baseline: recentLoads(),
  },
  {
    key: "acris-legals",
    id: "8h5j-fqxa",
    name: "ACRIS document lots",
    rowKey: ["document_id", "borough", "block", "lot", "easement", "partial_lot", "unit"],
    mode: "cursor",
    baseline: recentLoads(),
  },
  {
    key: "hpd-registrations",
    id: "tesw-yqqr",
    name: "HPD registrations",
    rowKey: ["registrationid"],
    mode: "snapshot",
  },
  {
    key: "hpd-owners",
    id: "feu5-w2e2",
    name: "HPD registration corporate owners",
    rowKey: ["registrationcontactid"],
    mode: "snapshot",
    where: "type = 'CorporateOwner'",
    allow: ["corporationname"],
    clean: (c, v) => (c === "corporationname" ? asOrg(v) : v),
  },
];

/** Column names that can carry a person's name, contact or likeness; never selected. */
// Whole words, so street_name and lastregistrationdate stay: firstname, owner_name, respondent_city go.
const PERSON =
  /(first|last|middle|business|corporation|owner|party|filer|applicant|grantee|grantor|officer|architect|engineer|contact|marshal|agent)_?(name|initial)|^name$|respondent|owner|middleinitial|phone|email|signature/i;

/** The columns to pull: every listed field but person columns (unless allowed) and the portal's own. */
export function pickColumns(fields: string[], s: Pick<ArchiveSource, "rowKey" | "allow">): string[] {
  const keep = fields.filter(
    (f) =>
      !f.startsWith(":") && !f.startsWith("@") && (s.allow?.includes(f) || s.rowKey.includes(f) || !PERSON.test(f)),
  );
  for (const k of s.rowKey) if (!keep.includes(k)) throw new Error(`archive: key column ${k} is not in the dataset`);
  return keep;
}

/** One page of a pull: SoQL that walks the rows by :id, after `after`. */
export function pageQuery(
  s: Pick<ArchiveSource, "mode" | "where" | "baseline">,
  cols: string[],
  st: { watermark?: string },
  after: string | null,
  limit: number,
) {
  const where = [
    s.where,
    s.mode === "cursor" ? (st.watermark ? `:updated_at > ${q(st.watermark)}` : s.baseline) : undefined,
    after ? `:id > ${q(after)}` : undefined,
  ]
    .filter(Boolean)
    .map((w) => `(${w})`)
    .join(" AND ");
  return {
    $select: [":id", ":updated_at", ...cols].join(", "),
    ...(where ? { $where: where } : {}),
    $order: ":id",
    $limit: String(limit),
  };
}

export interface ArchiveState {
  /** cursor: the newest :updated_at seen. */
  watermark?: string;
  /** snapshot: the dataset's rowsUpdatedAt at the last full pull. */
  rowsUpdatedAt?: number;
  lastRun?: string;
  files?: { date: string; key: string; rows: number; bytes: number }[];
}

const stateKey = (k: string, f: string) => `state/archive/${k}/${f}`;
const dec = (b: Uint8Array | undefined) => (b ? new TextDecoder().decode(b) : undefined);

/**
 * The changed rows in `rowsFile` (ndjson, every value a string) against the hashes in `hashFile`,
 * written as parquet to `outFile`, with the new hash table to `newHashFile`. A snapshot also lists
 * the records that disappeared, as their key with `_removed`. Returns the rows written.
 */
export async function diffRows(
  d: Duck,
  o: {
    rowsFile: string;
    hashFile: string | null;
    outFile: string;
    newHashFile: string;
    cols: string[];
    rowKey: string[];
    date: string;
    snapshot: boolean;
  },
) {
  const colsSql = `{${["_id", "_updated_at", ...o.cols].map((c) => `${q(c)}: 'VARCHAR'`).join(", ")}}`;
  await d.run(
    `CREATE OR REPLACE TEMP TABLE r AS SELECT * FROM read_json(${q(o.rowsFile)}, format = 'newline_delimited', columns = ${colsSql})`,
  );
  const key = `concat_ws('|', ${o.rowKey.map((k) => `coalesce(${JSON.stringify(k)}, '')`).join(", ")})`;
  const body = `to_json(struct_pack(${o.cols.map((c) => `${JSON.stringify(c)} := ${JSON.stringify(c)}`).join(", ")}))`;
  // One version per record per day: the newest stamp wins when a record shows up twice.
  await d.run(`CREATE OR REPLACE TEMP TABLE r2 AS SELECT *, ${key} _key, md5(${body})[1:16] _hash FROM r
    QUALIFY row_number() OVER (PARTITION BY ${key} ORDER BY _updated_at DESC NULLS LAST) = 1`);
  await d.run(
    o.hashFile
      ? `CREATE OR REPLACE TEMP TABLE h AS SELECT _key, _hash FROM read_parquet(${q(o.hashFile)})`
      : `CREATE OR REPLACE TEMP TABLE h (_key VARCHAR, _hash VARCHAR)`,
  );
  await d.run(
    `CREATE OR REPLACE TEMP TABLE ch AS SELECT r2.* EXCLUDE (_id), ${q(o.date)} _seen, false _removed FROM r2 LEFT JOIN h USING (_key) WHERE h._hash IS DISTINCT FROM r2._hash`,
  );
  if (o.snapshot)
    await d.run(
      `INSERT INTO ch BY NAME SELECT h._key, ${q(o.date)} _seen, true _removed FROM h ANTI JOIN r2 USING (_key)`,
    );
  const n = Number((await d.one<{ n: number }>(`SELECT count(*)::INT n FROM ch`))!.n);
  if (n) await d.run(`COPY (SELECT * FROM ch ORDER BY _key) TO ${q(o.outFile)} (FORMAT parquet, COMPRESSION zstd)`);
  const next = o.snapshot
    ? `SELECT _key, _hash FROM r2`
    : `SELECT _key, _hash FROM h ANTI JOIN r2 USING (_key) UNION ALL SELECT _key, _hash FROM r2`;
  await d.run(`COPY (${next} ORDER BY _key) TO ${q(o.newHashFile)} (FORMAT parquet, COMPRESSION zstd)`);
  const newest = await d.one<{ w: string | null }>(`SELECT max(_updated_at) w FROM r`);
  return { rows: n, newest: newest?.w ?? null };
}

const PAGE = 50_000;

async function fields(id: string) {
  const v = JSON.parse(dec(await get(new URL(`${config.socrata.domain}/api/views/${id}.json`)))!) as {
    rowsUpdatedAt: number;
    columns: { fieldName: string }[];
  };
  return { rowsUpdatedAt: v.rowsUpdatedAt, fields: v.columns.map((c) => c.fieldName) };
}

/** Pull one query into ndjson, a page at a time by :id. */
async function pullRows(s: ArchiveSource, cols: string[], st: ArchiveState, file: string) {
  const out = Bun.file(file).writer();
  let after: string | null = null,
    n = 0;
  for (;;) {
    const u = new URL(`${config.socrata.domain}/resource/${s.id}.json`);
    for (const [k, v] of Object.entries(pageQuery(s, cols, st, after, PAGE))) u.searchParams.set(k, v);
    const page = JSON.parse(dec(await get(u))!) as Record<string, unknown>[];
    for (const r of page) {
      const row: Record<string, string | null> = {
        _id: String(r[":id"]),
        _updated_at: (r[":updated_at"] as string) ?? null,
      };
      for (const c of cols) {
        const v = r[c];
        const str = v == null ? null : typeof v === "string" ? v : JSON.stringify(v);
        row[c] = s.clean ? s.clean(c, str) : str;
      }
      void out.write(JSON.stringify(row) + "\n");
    }
    n += page.length;
    if (page.length < PAGE) break;
    after = String(page.at(-1)![":id"]);
    if (n % 500_000 === 0) log(`  ${s.key}: ${n.toLocaleString()} rows`);
  }
  await out.end();
  return n;
}

async function runOne(store: Store, d: Duck, s: ArchiveSource, date: string) {
  const st: ArchiveState = JSON.parse(dec(await store.get(stateKey(s.key, "meta.json"))) ?? "{}");
  const view = await fields(s.id);
  if (s.mode === "snapshot" && st.rowsUpdatedAt === view.rowsUpdatedAt)
    return log(
      `archive ${s.key}: unchanged since ${new Date(view.rowsUpdatedAt * 1000).toISOString().slice(0, 10)}, skipped`,
    );
  const cols = pickColumns(view.fields, s);
  const dir = paths.work("archive", s.key);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const rowsFile = `${dir}/rows.ndjson`,
    outFile = `${dir}/changes.parquet`,
    newHashFile = `${dir}/hashes.next.parquet`;
  const pulled = await pullRows(s, cols, st, rowsFile);
  const oldHashes = await store.get(stateKey(s.key, "hashes.parquet"));
  const hashFile = oldHashes ? `${dir}/hashes.parquet` : null;
  if (hashFile) await Bun.write(hashFile, oldHashes!);
  const { rows, newest } = await diffRows(d, {
    rowsFile,
    hashFile,
    outFile,
    newHashFile,
    cols,
    rowKey: s.rowKey,
    date,
    snapshot: s.mode === "snapshot",
  });
  const files = st.files ?? [];
  if (rows) {
    const key = `archive/${s.key}/${date.slice(0, 4)}/${date}.parquet`;
    const body = new Uint8Array(await Bun.file(outFile).arrayBuffer());
    await store.put(key, body, "application/vnd.apache.parquet");
    files.push({ date, key, rows, bytes: body.byteLength });
  }
  // The changes first, then the hashes, then the cursor: a run cut off between them pulls again.
  await store.put(stateKey(s.key, "hashes.parquet"), new Uint8Array(await Bun.file(newHashFile).arrayBuffer()));
  const next: ArchiveState = {
    ...st,
    ...(s.mode === "cursor"
      ? { watermark: newest && (!st.watermark || newest > st.watermark) ? newest : st.watermark }
      : { rowsUpdatedAt: view.rowsUpdatedAt }),
    lastRun: new Date().toISOString(),
    files,
  };
  await store.put(stateKey(s.key, "meta.json"), JSON.stringify(next));
  await rm(dir, { recursive: true, force: true });
  log(
    `archive ${s.key}: pulled ${pulled.toLocaleString()}, kept ${rows.toLocaleString()} changed${st.watermark || st.rowsUpdatedAt ? "" : " (first run)"}`,
  );
  return { key: s.key, pulled, rows };
}

/** bun pipeline archive [keys...]: today's changes for each source; one failing doesn't stop the rest. */
export async function runArchive(only: string[] = []) {
  const store = openStore();
  const d = await Duck.open();
  const date = new Date().toISOString().slice(0, 10);
  const failed: string[] = [];
  // The snapshots first: they are quick, and a slow first pull of a cursor source shouldn't hold them up.
  const order = [...ARCHIVE].sort((a, b) => Number(a.mode === "cursor") - Number(b.mode === "cursor"));
  for (const s of order) {
    if (only.length && !only.includes(s.key)) continue;
    try {
      await runOne(store, d, s, date);
    } catch (e) {
      failed.push(s.key);
      log(`archive ${s.key}: FAILED ${(e as Error).message.slice(0, 300)}`);
    }
  }
  d.close();
  if (failed.length) throw new Error(`archive: ${failed.join(", ")} failed`);
}
