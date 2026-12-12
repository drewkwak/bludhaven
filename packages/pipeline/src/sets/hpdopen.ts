// The worst open HPD violations on each building, by name: class C (immediately hazardous) first, then
// B (hazardous), newest first, up to OPEN_PER_LOT a lot, with each lot's open totals by class. The
// building pages carry only monthly counts; this is the records behind "Violations fixed?".
//
// Source: HPD Housing Maintenance Code Violations (wvxf-dwi5), open violations only. Columns are
// picked by name from the table's own list; the table has no person-name columns.
import { bbl10, text as clean } from "../io/fields";
import { log } from "../log";
import { hash8, openStore, publishSet, PUB } from "../publish/publish";
import { isoDay, pull, str, type Want } from "./projects";

export const HPD_VIOLATIONS = "wvxf-dwi5";
export const OPEN_PER_LOT = 10;

const WANT: Want = {
  id: ["violationid"],
  bbl: ["bbl"],
  cls: ["class"],
  desc: ["novdescription"],
  apt: ["apartment"],
  story: ["story"],
  issued: ["novissueddate"],
  status: ["currentstatus"],
  impair: ["rentimpairing"],
};

const RANK: Record<string, number> = { C: 0, B: 1, A: 2, I: 3 };

/** One row: [violation id, class, description, apartment, story, issued, current status, rent impairing]. */
export function violationRow(r: Record<string, unknown>) {
  const bbl = bbl10(r.bbl);
  const cls = str(r.cls).trim().toUpperCase();
  if (!bbl || !cls) return null;
  const impair = str(r.impair).trim().toUpperCase();
  return { bbl, row: [clean(r.id, 20), cls, clean(r.desc, 400), clean(r.apt, 20), clean(r.story, 10), isoDay(r.issued), clean(r.status, 60), impair === "Y" || impair === "YES" ? true : impair ? false : null] as const };
}

/** Worst first: class C, then B, then A; newest first within a class. */
export const worstFirst = (a: readonly unknown[], b: readonly unknown[]) =>
  (RANK[String(a[1])] ?? 9) - (RANK[String(b[1])] ?? 9) || str(b[5]).localeCompare(str(a[5]));

/** A shard holds the lots whose BBL starts with the same SHARD digits (borough and the block's first
 * four digits): about ten blocks. Four digits made Manhattan shards near 800 KB, read whole for one
 * building page. */
const SHARD = 5;

export async function buildHpdOpen() {
  const set = await pull(HPD_VIOLATIONS, WANT, () => "violationstatus = 'Open'");
  const byLot = new Map<string, NonNullable<ReturnType<typeof violationRow>>["row"][]>();
  for (const r of set.rows) {
    const v = violationRow(r);
    if (v) (byLot.get(v.bbl) ?? byLot.set(v.bbl, []).get(v.bbl)!).push(v.row);
  }
  const shards = new Map<string, Record<string, { open: Record<string, number>; worst: unknown[][] }>>();
  let kept = 0;
  for (const [bbl, rows] of byLot) {
    const open: Record<string, number> = {};
    for (const r of rows) open[r[1]] = (open[r[1]] ?? 0) + 1;
    const worst = [...rows].sort(worstFirst).slice(0, OPEN_PER_LOT).map((r) => [...r]);
    kept += worst.length;
    const k = bbl.slice(0, SHARD);
    const s = shards.get(k) ?? shards.set(k, {}).get(k)!;
    s[bbl] = { open, worst };
  }
  const store = openStore();
  const base = `hpdopen/${hash8(JSON.stringify([set.stamp, set.rows.length, byLot.size]))}/`;
  for (const [k, s] of shards) await store.put(`${PUB}${base}lots${SHARD}/${k}.json`, JSON.stringify(s), "application/json");
  const index = {
    v: 1,
    as_of: set.stamp,
    per_lot: OPEN_PER_LOT,
    /** lots5/<first 5 digits of the BBL>.json: BBL -> { open: { class: count }, worst: rows, class C then B then A, newest first }. */
    fields: ["violation_id", "class", "description", "apartment", "story", "issued", "current_status", "rent_impairing"],
    shards: [...shards.keys()].sort(),
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const v = await publishSet(store, {
    dataset: "hpdopen",
    source_updated_at: { [HPD_VIOLATIONS]: set.stamp },
    inputs: { [HPD_VIOLATIONS]: `raw/projects/${HPD_VIOLATIONS}` },
    files: { index: `${base}index.json`, [`lots${SHARD}`]: `${base}lots${SHARD}/` },
    headline: { open: set.rows.length, lots: byLot.size, kept },
    changes: { kind: "publish", summary: `${set.rows.length.toLocaleString("en-US")} open HPD violations on ${byLot.size.toLocaleString("en-US")} buildings, the worst named` },
  });
  log(`hpdopen: ${set.rows.length} open violations on ${byLot.size} lots, ${kept} kept; ${v}`);
}
