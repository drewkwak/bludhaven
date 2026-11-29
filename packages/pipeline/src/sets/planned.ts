// Buildings on the way: new-building jobs the Department of Buildings has approved or permitted and
// that are not finished, each as its tax lot's outline at the height in its plans, in 2 km tiles for
// the building page's 3D and Sun views (ADR 0025, tile format in @bludhaven/schema/planned).
//
// Sources: DOB NOW job filings (w9ak-ipjd) and the older BIS job filings (ic3t-wcy2), new buildings
// only; DOB certificates of occupancy (pkdm-hqz6) to drop finished jobs; the Digital Tax Map's lot
// outlines (i38t-6if2). Columns are chosen from each table's own list by name; owner, applicant and
// filer columns are never on the lists.
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { footCellKey, footCellOf, footXY, decodeRing, encodeRing, type FootCell } from "@bludhaven/schema/footprints";
import { planTileKey, planTileOf, type PlanRow, type PlanStatus, type PlanTile } from "@bludhaven/schema/planned";
import { area2 } from "./footprints";
import { BIS_JOBS, DOB_NOW_JOBS, bblOf, isoDay, pull, str, type Want } from "./projects";

export const CERTS = "pkdm-hqz6";
export const LOTS = "i38t-6if2";
const FT = 0.3048;
/** Approved jobs with no permit for this many years are taken as stalled. */
export const STALE_APPROVED_YEARS = 5;
/** Permitted jobs older than this are taken as built or abandoned. */
export const STALE_PERMITTED_YEARS = 8;
/** Under this height (metres) a filing cannot shade much and is often a typing slip. */
export const MIN_HEIGHT_M = 12;
/** Metres per story a real plan falls between. */
export const STORY_M = [2.4, 5.5] as const;
/** A lot already standing at this share of the planned height is taken as built. */
export const BUILT_SHARE = 0.8;

const NOW_WANT: Want = {
  job: ["job_filing_number"],
  type: ["job_type"],
  status: ["filing_status", "current_status"],
  borough: ["borough"],
  block: ["block"],
  lot: ["lot"],
  house: ["house_no"],
  street: ["street_name"],
  height: ["proposed_height"],
  stories: ["proposed_no_of_stories"],
  approved: ["approved_date"],
  permitted: ["first_permit_date"],
  signoff: ["signoff_date"],
};
const BIS_WANT: Want = {
  job: ["job__"],
  doc: ["doc__"],
  type: ["job_type"],
  status: ["job_status"],
  borough: ["borough"],
  block: ["block"],
  lot: ["lot"],
  house: ["house__"],
  street: ["street_name"],
  height: ["proposed_height"],
  stories: ["proposed_no_of_stories"],
  approved: ["approved"],
  permitted: ["fully_permitted"],
  signoff: ["signoff_date"],
};
const CERT_WANT: Want = { job: ["job_filing_name", "job_number", "job__"], type: ["job_type"] };
const LOT_WANT: Want = { bbl: ["bbl"], geom: ["the_geom", "geom"] };

/** One planned building before it has an outline. */
export interface Plan {
  job: string;
  bbl: string;
  heightM: number;
  stories: number;
  status: PlanStatus;
  since: string;
  address: string | null;
}

const num = (v: unknown) => {
  const n = Number.parseFloat(str(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
const words = (v: unknown, max: number) => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
const addressOf = (r: Record<string, unknown>) =>
  [words(r.house, 20), words(r.street, 60)].filter(Boolean).join(" ") || null;
/** The job number without DOB NOW's filing suffix ("B01249710-I1" -> "B01249710"). */
export const baseJob = (j: unknown) =>
  str(j)
    .trim()
    .toUpperCase()
    .replace(/-[A-Z]\d+$/, "");
const yearsBefore = (today: string, n: number) => `${Number(today.slice(0, 4)) - n}${today.slice(4)}`;

/** Height and stories that look like a real plan: tall enough to matter, a believable height per story. */
export function believable(heightM: number | null, stories: number | null) {
  if (heightM == null || stories == null || stories < 1) return false;
  const per = heightM / stories;
  return heightM >= MIN_HEIGHT_M && per >= STORY_M[0] && per <= STORY_M[1];
}

function plan(
  r: Record<string, unknown>,
  job: string,
  status: PlanStatus,
  since: string | null,
  today: string,
): Plan | null {
  const bbl = bblOf(r.borough, r.block, r.lot);
  const ft = num(r.height),
    stories = num(r.stories);
  const heightM = ft == null ? null : ft * FT;
  if (!bbl || !since || !believable(heightM, stories)) return null;
  const stale = status === "approved" ? STALE_APPROVED_YEARS : STALE_PERMITTED_YEARS;
  if (since < yearsBefore(today, stale) || since > today) return null;
  return { job, bbl, heightM: heightM!, stories: Math.round(stories!), status, since, address: addressOf(r) };
}

/**
 * DOB NOW: the initial filing (-I1) of each new-building job, approved or permitted and not signed
 * off. A permit date makes it permitted whatever the status text says.
 */
export function nowPlan(r: Record<string, unknown>, today: string): Plan | null {
  const j = str(r.job).trim().toUpperCase();
  if (!j.endsWith("-I1") || !/new building/i.test(str(r.type))) return null;
  if (isoDay(r.signoff)) return null;
  const s = str(r.status).toLowerCase();
  if (/^(loc|co)\b|certificate|completion|withdrawn|disapproved|revoked|cancel/.test(s)) return null;
  const permitted = isoDay(r.permitted);
  if (permitted) return plan(r, baseJob(j), "permitted", permitted, today);
  if (!/approved|permit/.test(s)) return null;
  return plan(r, baseJob(j), "approved", isoDay(r.approved), today);
}

/** BIS: document 01 of each NB job; P approved, K partly permitted (foundation), Q and R permitted, X signed off. */
export function bisPlan(r: Record<string, unknown>, today: string): Plan | null {
  if (str(r.type).trim().toUpperCase() !== "NB" || str(r.doc).trim() !== "01") return null;
  if (isoDay(r.signoff)) return null;
  const s = str(r.status).trim().toUpperCase();
  const job = str(r.job).trim();
  if (s === "Q" || s === "R") return plan(r, job, "permitted", isoDay(r.permitted) ?? isoDay(r.approved), today);
  if (s === "P" || s === "K") return plan(r, job, "approved", isoDay(r.approved), today);
  return null;
}

/** A lot outline (GeoJSON Polygon or MultiPolygon in degrees) as its largest polygon's outside ring in the footprint frame, counter-clockwise. */
export function lotRing(geom: unknown): [number, number][] | null {
  const g = geom as { type?: string; coordinates?: unknown } | undefined;
  const polys =
    g?.type === "MultiPolygon"
      ? (g.coordinates as number[][][][])
      : g?.type === "Polygon"
        ? [g.coordinates as number[][][]]
        : [];
  let best: [number, number][] | null = null;
  for (const p of polys) {
    const ring = (p[0] ?? []).map(([lon, lat]) => footXY(lon!, lat!));
    if (ring.length >= 4 && (!best || Math.abs(area2(ring)) > Math.abs(area2(best)))) best = ring;
  }
  if (!best) return null;
  return area2(best) > 0 ? best : [...best].reverse();
}

/** A plan with its lot outline as a tile row, and the tile it lands in. */
export function planRow(p: Plan, ring: [number, number][]): { tile: [number, number]; row: PlanRow } | null {
  const cell = footCellOf(ring[0]![0], ring[0]![1]);
  const enc = encodeRing(ring, cell);
  if (enc.length < 6) return null;
  return {
    tile: planTileOf(ring[0]![0], ring[0]![1]),
    row: [p.job, p.bbl, Math.round(p.heightM * 10), p.stories, p.status, p.since, p.address, cell, [enc]],
  };
}

const inside = (x: number, y: number, r: [number, number][]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!,
      b = r[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

/** The tallest standing roof (metres) on a lot: footprints carrying its BBL, or standing inside its outline. */
export function standing(cells: FootCell[], bbl: string, ring: [number, number][]) {
  let top = 0;
  for (const c of cells)
    for (const [b, roof, , rings] of c.b) {
      if (b === bbl) top = Math.max(top, roof / 10);
      else {
        const r = decodeRing(rings[0]!, c.c);
        const cx = r.reduce((a, p) => a + p[0], 0) / r.length,
          cy = r.reduce((a, p) => a + p[1], 0) / r.length;
        if (inside(cx, cy, ring)) top = Math.max(top, roof / 10);
      }
    }
  return top;
}

const J = <T>(b: Uint8Array | undefined) => (b ? (JSON.parse(new TextDecoder().decode(b)) as T) : undefined);

export async function buildPlanned() {
  const today = new Date().toISOString().slice(0, 10);
  const nowRows = await pull(
    DOB_NOW_JOBS,
    NOW_WANT,
    (c) => `upper(${c.type}) like 'NEW BUILDING%' AND ${c.job} like '%-I1'`,
  );
  const bisRows = await pull(
    BIS_JOBS,
    BIS_WANT,
    (c) => `${c.type}='NB' AND ${c.doc}='01' AND ${c.status} in ('P','K','Q','R')`,
  );
  const certs = await pull(CERTS, CERT_WANT, (c) =>
    c.job && c.type ? `${c.job} IS NOT NULL AND upper(${c.type}) like 'NEW BUILDING%'` : "1=0",
  );
  for (const [id, got, need] of [
    [DOB_NOW_JOBS, nowRows, NOW_WANT],
    [BIS_JOBS, bisRows, BIS_WANT],
    [CERTS, certs, CERT_WANT],
  ] as const) {
    const missing = Object.keys(need).filter((k) => !got.cols[k]);
    if (missing.length) throw new Error(`${id}: no column for ${missing.join(", ")}`);
  }
  const finished = new Set(certs.rows.map((r) => baseJob(r.job)));

  const plans = new Map<string, Plan>();
  for (const r of nowRows.rows) {
    const p = nowPlan(r, today);
    if (p && !finished.has(p.job)) plans.set(p.job, p);
  }
  for (const r of bisRows.rows) {
    const p = bisPlan(r, today);
    if (p && !finished.has(p.job) && !plans.has(p.job)) plans.set(p.job, p);
  }
  // One building per lot: the latest filing wins (a refiling replaces an older plan).
  const byLot = new Map<string, Plan>();
  for (const p of plans.values()) {
    const o = byLot.get(p.bbl);
    if (!o || p.since > o.since) byLot.set(p.bbl, p);
  }

  const bbls = [...byLot.keys()];
  const rings = new Map<string, [number, number][]>();
  for (let i = 0; i < bbls.length; i += 150) {
    const part = bbls.slice(i, i + 150);
    const got = await pull(LOTS, LOT_WANT, (c) => `${c.bbl} in (${part.map((b) => `'${b}'`).join(",")})`);
    for (const r of got.rows) {
      const bbl = str(r.bbl).replace(/\.0+$/, "");
      const ring = lotRing(r.geom);
      if (ring && byLot.has(bbl)) rings.set(bbl, ring);
    }
  }

  const store = openStore();
  const root = J<{ datasets: Record<string, { manifest: string }> }>(await store.get(`${PUB}manifest.json`));
  const fm = root?.datasets.footprints
    ? J<{ files?: Record<string, string> }>(await store.get(PUB + root.datasets.footprints.manifest))
    : undefined;
  const cellDir = fm?.files?.cells;
  const cellCache = new Map<string, Promise<FootCell | undefined>>();
  const cellAt = (ix: number, iy: number) => {
    const k = footCellKey(ix, iy);
    if (!cellCache.has(k))
      cellCache.set(k, cellDir ? store.get(`${PUB}${cellDir}${k}.json`).then(J<FootCell>) : Promise.resolve(undefined));
    return cellCache.get(k)!;
  };

  const tiles = new Map<string, PlanTile>();
  let built = 0,
    noLot = 0,
    kept = 0;
  for (const [bbl, p] of byLot) {
    const ring = rings.get(bbl);
    if (!ring) {
      noLot++;
      continue;
    }
    if (cellDir) {
      const [ix, iy] = footCellOf(ring[0]![0], ring[0]![1]);
      const near = (
        await Promise.all([-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => cellAt(ix + dx, iy + dy))))
      ).filter((c): c is FootCell => !!c);
      if (standing(near, bbl, ring) >= BUILT_SHARE * p.heightM) {
        built++;
        continue;
      }
    }
    const out = planRow(p, ring);
    if (!out) continue;
    const k = planTileKey(...out.tile);
    (tiles.get(k) ?? tiles.set(k, { v: 1, t: out.tile, b: [] }).get(k)!).b.push(out.row);
    kept++;
  }

  const base = `planned/${hash8(JSON.stringify([nowRows.stamp, bisRows.stamp, certs.stamp, kept, today]))}/`;
  for (const [k, t] of tiles) await store.put(`${PUB}${base}tiles/${k}.json`, JSON.stringify(t), "application/json");
  const v = await publishDataset(store, {
    dataset: "planned",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { [DOB_NOW_JOBS]: nowRows.stamp, [BIS_JOBS]: bisRows.stamp, [CERTS]: certs.stamp },
    watermark: null,
    inputs: { planned: "raw/projects" },
    years: {},
    breaks: {},
    cubes: {},
    files: { tiles: `${base}tiles/` },
    headline: {
      buildings: kept,
      permitted: [...tiles.values()].reduce((a, t) => a + t.b.filter((r) => r[4] === "permitted").length, 0),
      tiles: tiles.size,
    },
    changes: {
      kind: "publish",
      summary: `${kept.toLocaleString("en-US")} approved or permitted new buildings not yet finished`,
    },
  });
  log(
    `planned: ${plans.size} open NB jobs on ${byLot.size} lots; ${built} already standing, ${noLot} without a lot outline, ${kept} kept in ${tiles.size} tiles; ${v}`,
  );
}
