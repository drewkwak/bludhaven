// bun pipeline owners:acris. Nominal deeds between organizations, from ACRIS (ADR 0013's deed key):
// deeds (doc type DEED) recorded since 2010 for $100 or less, their parties and their lots.
//
// The parties table names people. Only deeds whose every grantor and grantee reads as an
// organization are kept, and only those organizations' names are written; a person's name is
// never written to disk. Later runs read only deeds recorded since the newest one already kept.
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { orgKey } from "@bludhaven/schema/owners";
import { config } from "../config";
import { log } from "../log";
import { get } from "../buildings/pull";
import { ownersRaw } from "./load";
import { COOP, namesSomething, ORG, PUBLIC, TRUSTEE } from "./resolve";

export const ACRIS = {
  master: "bnx9-e6tj",
  parties: "636b-3b5g",
  legals: "8h5j-fqxa",
  file: "acris-deeds.csv",
  meta: "acris-deeds.meta.json",
  since: "2010-01-01T00:00:00",
  maxAmount: 100,
} as const;

/** One kept deed on one lot. Names are organizations only. */
export interface DeedRow {
  doc: string;
  recorded: string;
  bbl: string;
  grantor: string;
  grantee: string;
}

const NO_NAME = /^(UNAVAILABLE|NOT ON FILE|UNKNOWN|NONE|SAME|N A)$/;
/** An ACRIS party that is an organization a landlord would use: not a person, bank, trustee, public body or co-op. */
export function asOrg(name: string | null | undefined) {
  const n = (name ?? "").toUpperCase().replace(/\s+/g, " ").trim();
  if (!n || NO_NAME.test(n)) return null;
  const k = orgKey(n);
  if (
    !ORG.test(k) ||
    !namesSomething(k) ||
    COOP.test(k) ||
    PUBLIC.test(n) ||
    TRUSTEE.test(n)
  )
    return null;
  return n;
}

/** Keep a deed only when every party on both sides is an organization, and the two sides differ. */
export function keepDeed(parties: { type: string; name: string | null }[]) {
  const from = new Set<string>(),
    to = new Set<string>();
  for (const p of parties) {
    if (p.type !== "1" && p.type !== "2") continue;
    const o = asOrg(p.name);
    if (!o) return null;
    (p.type === "1" ? from : to).add(o);
  }
  if (!from.size || !to.size) return null;
  const pairs: [string, string][] = [];
  for (const a of from)
    for (const b of to) if (orgKey(a) !== orgKey(b)) pairs.push([a, b]);
  return pairs.length ? pairs.slice(0, 4) : null;
}

const json = async <T>(id: string, params: Record<string, string>) => {
  const u = new URL(`${config.socrata.domain}/resource/${id}.json`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return JSON.parse(new TextDecoder().decode(await get(u))) as T[];
};
const idList = (ids: string[]) =>
  `document_id in(${ids.map((i) => `'${i.replace(/[^0-9A-Z_]/gi, "")}'`).join(",")})`;
const BATCH = 250;
const PARALLEL = 6;

/** Runs `fn` over batches of `ids`, a few at a time. */
async function batched<T>(
  ids: string[],
  fn: (b: string[]) => Promise<T[]>,
  label: string,
) {
  const out: T[] = [];
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += BATCH)
    batches.push(ids.slice(i, i + BATCH));
  let next = 0,
    done = 0;
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      while (next < batches.length) {
        const b = batches[next++]!;
        out.push(...(await fn(b)));
        if (++done % 200 === 0)
          log(
            `  ${label}: ${done.toLocaleString()} of ${batches.length.toLocaleString()} batches`,
          );
      }
    }),
  );
  return out;
}

const csvCell = (s: string) =>
  /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;

export async function readDeeds(
  file = ownersRaw(ACRIS.file),
): Promise<DeedRow[]> {
  if (!(await Bun.file(file).exists())) return [];
  const rows: DeedRow[] = [];
  const lines = (await Bun.file(file).text()).split("\n").slice(1);
  for (const line of lines) {
    if (!line) continue;
    const cells: string[] = [];
    for (let i = 0, cur = "", q = false; i <= line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === "," || ch === undefined) {
        cells.push(cur);
        cur = "";
      } else cur += ch;
    }
    const [doc, recorded, bbl, grantor, grantee] = cells;
    if (doc && bbl && grantor && grantee)
      rows.push({ doc, recorded: recorded ?? "", bbl, grantor, grantee });
  }
  return rows;
}

export async function pullAcris(opts: { force?: boolean } = {}) {
  await mkdir(ownersRaw(), { recursive: true });
  const file = ownersRaw(ACRIS.file),
    metaFile = ownersRaw(ACRIS.meta);
  const prev = opts.force ? [] : await readDeeds(file);
  const meta =
    !opts.force && (await Bun.file(metaFile).exists())
      ? ((await Bun.file(metaFile).json()) as { through: string })
      : undefined;
  const since = meta?.through ?? ACRIS.since;
  const t0 = performance.now();

  // Nominal deeds recorded since `since`. The newest second is read again, so >= and a de-dupe.
  const master: { document_id: string; recorded_datetime: string }[] = [];
  for (let offset = 0; ; offset += 50_000) {
    const page = await json<{ document_id: string; recorded_datetime: string }>(
      ACRIS.master,
      {
        $select: "document_id, recorded_datetime",
        $where: `doc_type='DEED' AND document_amt<=${ACRIS.maxAmount} AND recorded_datetime>='${since}'`,
        $order: "document_id",
        $limit: "50000",
        $offset: String(offset),
      },
    );
    master.push(...page);
    if (page.length < 50_000) break;
  }
  const seen = new Set(prev.map((r) => r.doc));
  const recorded = new Map(
    master
      .filter((m) => !seen.has(m.document_id))
      .map((m) => [m.document_id, m.recorded_datetime]),
  );
  log(
    `owners/acris: ${recorded.size.toLocaleString()} nominal deeds since ${since.slice(0, 10)}`,
  );

  // Parties, kept only for deeds that are org to org. Names of people are dropped here, in memory.
  const parties = await batched(
    [...recorded.keys()],
    (b) =>
      json<{ document_id: string; party_type: string; name: string | null }>(
        ACRIS.parties,
        {
          $select: "document_id, party_type, name",
          $where: idList(b),
          $limit: "50000",
        },
      ),
    "parties",
  );
  const byDoc = new Map<string, { type: string; name: string | null }[]>();
  for (const p of parties) {
    let l = byDoc.get(p.document_id);
    if (!l) byDoc.set(p.document_id, (l = []));
    l.push({ type: p.party_type, name: p.name });
  }
  parties.length = 0;
  const kept = new Map<string, [string, string][]>();
  for (const [doc, ps] of byDoc) {
    const pairs = keepDeed(ps);
    if (pairs) kept.set(doc, pairs);
  }
  byDoc.clear();

  const legals = await batched(
    [...kept.keys()],
    (b) =>
      json<{
        document_id: string;
        borough: string;
        block: string;
        lot: string;
      }>(ACRIS.legals, {
        $select: "document_id, borough, block, lot",
        $where: idList(b),
        $limit: "50000",
      }),
    "legals",
  );
  const rows = [...prev];
  const dup = new Set(
    rows.map((r) => `${r.doc}|${r.bbl}|${r.grantor}|${r.grantee}`),
  );
  for (const l of legals) {
    const bbl = `${l.borough}${String(Number(l.block)).padStart(5, "0")}${String(Number(l.lot)).padStart(4, "0")}`;
    if (!/^[1-5]\d{9}$/.test(bbl)) continue;
    for (const [grantor, grantee] of kept.get(l.document_id) ?? []) {
      const k = `${l.document_id}|${bbl}|${grantor}|${grantee}`;
      if (dup.has(k)) continue;
      dup.add(k);
      rows.push({
        doc: l.document_id,
        recorded: (recorded.get(l.document_id) ?? "").slice(0, 10),
        bbl,
        grantor,
        grantee,
      });
    }
  }
  rows.sort((a, b) =>
    a.doc < b.doc
      ? -1
      : a.doc > b.doc
        ? 1
        : a.bbl < b.bbl
          ? -1
          : a.bbl > b.bbl
            ? 1
            : 0,
  );
  const body = `document_id,recorded,bbl,grantor,grantee\n${rows.map((r) => [r.doc, r.recorded, r.bbl, r.grantor, r.grantee].map(csvCell).join(",")).join("\n")}\n`;
  await Bun.write(file, body);
  await Bun.write(
    `${file}.sha256`,
    createHash("sha256").update(body).digest("hex") + "\n",
  );
  const through = master
    .reduce(
      (m, r) => (r.recorded_datetime > m ? r.recorded_datetime : m),
      since,
    )
    .slice(0, 19);
  await Bun.write(
    metaFile,
    JSON.stringify({ through, pulledAt: new Date().toISOString() }),
  );
  log(
    `owners/acris: ${kept.size.toLocaleString()} new org-to-org deeds, ${rows.length.toLocaleString()} deed lots kept, in ${((performance.now() - t0) / 1000).toFixed(0)} s`,
  );
}
