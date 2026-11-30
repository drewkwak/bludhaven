// Murders and shootings, one point each, so "where did the murders happen?" can be answered on the
// map. The points are the ones NYPD itself publishes, and NYPD already generalizes them: an
// incident sits at the nearest intersection or mid-block, never at a doorway. They are kept to
// four decimals (about 10 m) and to the month, not the day.
//
// Only place and time fields are read. Victim and suspect fields (age, sex, race) and the parties
// table are never selected. A shooting with several victims is one point carrying a victim count.
// A fatal shooting is usually also a murder complaint, so the two lists overlap: read one of them
// at a time.
import { Duck, q } from "../duck";
import { log } from "../log";
import { paths } from "../config";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { pull, str, type Want } from "./projects";

export const VIOLENCE_FROM = 2016;

export const VIOLENCE_SOURCES = {
  murders: { id: "qgea-i56i", name: "NYPD Complaint Data Historic" },
  murdersYtd: { id: "5uac-w243", name: "NYPD Complaint Data Current (Year To Date)" },
  shootings: { id: "5ucz-vwe8", name: "NYPD Shooting Incident Data (Historic)" },
  // The archived copies still carry NYPD's own murder flag; they stop in early 2026.
  shootingsFlag: { id: "833y-fsy8", name: "ARCHIVED NYPD Shooting Incident Data (Historic)" },
  shootingsFlagYtd: { id: "98wc-x49t", name: "ARCHIVED NYPD Shooting Incident Data (Year To Date)" },
} as const;

export const MURDER_OFFENSE = "MURDER & NON-NEGL. MANSLAUGHTER";

const MURDER_WANT: Want = {
  key: ["cmplnt_num"],
  date: ["cmplnt_fr_dt"],
  lat: ["latitude"],
  lon: ["longitude"],
  pct: ["addr_pct_cd"],
  prem: ["prem_typ_desc"],
  inout: ["loc_of_occur_desc"],
};
const SHOOTING_WANT: Want = {
  key: ["incident_key"],
  date: ["occur_date"],
  lat: ["latitude"],
  lon: ["longitude"],
  pct: ["precinct"],
  prem: ["location_desc"],
  prem2: ["loc_classfctn_desc"],
  inout: ["loc_of_occur_desc"],
};
const FLAG_WANT: Want = { key: ["incident_key"], date: ["occur_date"], fatal: ["statistical_murder_flag"] };

export interface Incident {
  /** murder or shooting. */
  t: "murder" | "shooting";
  /** Year and month, "2025-07". */
  m: string;
  x: number;
  y: number;
  /** NYPD precinct. */
  pct?: number;
  /** 2020 tract and NTA codes. */
  tract?: string;
  nta?: string;
  /** Where, in NYPD's words made plain: "Street", "Home", "Public housing"... */
  w?: string;
  /** inside or outside. */
  io?: "inside" | "outside";
  /** A shooting where someone died. */
  f?: 1;
  /** A shooting's number of people shot, when more than one. */
  v?: number;
}

type Row = Record<string, unknown>;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const month = (v: unknown) =>
  str(v)
    .match(/^(\d{4})-(\d\d)/)
    ?.slice(1, 3)
    .join("-") ?? null;

/** A point in the city, whichever way round the source wrote it (some NYPD files swap them). */
export function lonLat(lat: unknown, lon: unknown): [number, number] | null {
  let a = Number(lat);
  let o = Number(lon);
  if (!Number.isFinite(a) || !Number.isFinite(o) || !str(lat).trim() || !str(lon).trim()) return null;
  if (a < 0 && o > 0) [a, o] = [o, a];
  return a > 40.45 && a < 40.95 && o > -74.3 && o < -73.65 ? [r4(o), r4(a)] : null;
}

/** NYPD premise descriptions grouped into a few plain words. */
export function premise(v: unknown): string | undefined {
  const s = str(v).toUpperCase().trim();
  if (!s || s === "(NULL)" || s === "NONE" || s === "N/A") return undefined;
  if (/PUBLIC HOUS|PROJECT|NYCHA/.test(s)) return "Public housing";
  if (/PARKING/.test(s)) return "Parking lot";
  if (/STREET|SIDEWALK|HIGHWAY|PARKWAY|BRIDGE|TUNNEL/.test(s)) return "Street";
  if (/\bAPT|RESIDENCE|DWELL|\bHOUSE\b|HOME/.test(s)) return "Home";
  if (/\bPARK|PLAYGROUND|BEACH/.test(s)) return "Park";
  if (/TRANSIT|SUBWAY|\bBUS\b|TRAIN|STATION/.test(s)) return "Transit";
  if (/VEHICLE|\bCAR\b|TAXI/.test(s)) return "Vehicle";
  if (/SCHOOL|HOSPITAL|CHURCH|MOSQUE|SYNAGOGUE|SHELTER|DAY CARE/.test(s)) return "Institution";
  if (
    /\bBAR\b|NIGHT CLUB|RESTAURANT|DELI|STORE|BODEGA|GROCERY|SHOP|SALON|BANK|HOTEL|MOTEL|GAS STATION|COMMERCIAL|FAST FOOD|CLUB|LOUNGE/.test(
      s,
    )
  )
    return "Business";
  return "Other";
}

const inOut = (v: unknown) => {
  const s = str(v).toUpperCase();
  return s.includes("INSIDE")
    ? "inside"
    : s.includes("OUTSIDE") || s.includes("FRONT OF") || s.includes("OPPOSITE")
      ? "outside"
      : undefined;
};

/** Murder complaints into points, one per complaint, since VIOLENCE_FROM. */
export function murderIncidents(rows: Row[]): Incident[] {
  const out: Incident[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const k = str(r.key).trim();
    const m = month(r.date);
    const p = lonLat(r.lat, r.lon);
    if (!m || !p || Number(m.slice(0, 4)) < VIOLENCE_FROM || (k && seen.has(k))) continue;
    if (k) seen.add(k);
    out.push(incident("murder", m, p, r));
  }
  return out;
}

const day = (v: unknown) => str(v).match(/^\d{4}-\d\d-\d\d/)?.[0] ?? null;
const dayNum = (d: string) => Date.parse(`${d}T00:00:00Z`) / 864e5;
/** About 300 m, in degrees: a murder complaint this close to a shooting, the same day or the next, is that shooting. */
const NEAR = 0.003;

/**
 * The shootings someone died in. NYPD's own murder flag decides wherever the archived files carry
 * the incident (`flagged`: incident key -> fatal). The current file has no flag, so a newer shooting
 * is fatal when a murder complaint was recorded within NEAR of it on the same day or the day after.
 */
export function fatalShootings(shots: Row[], murders: Row[], flagged: Map<string, boolean> = new Map()): Set<string> {
  const byDay = new Map<number, [number, number][]>();
  for (const r of murders) {
    const d = day(r.date);
    const p = lonLat(r.lat, r.lon);
    if (!d || !p) continue;
    const k = dayNum(d);
    byDay.set(k, [...(byDay.get(k) ?? []), p]);
  }
  const out = new Set<string>();
  for (const r of shots) {
    const d = day(r.date);
    const p = lonLat(r.lat, r.lon);
    const k = str(r.key).trim();
    if (!k) continue;
    const known = flagged.get(k);
    if (known !== undefined) {
      if (known) out.add(k);
      continue;
    }
    if (!d || !p) continue;
    const near = [0, 1].some((off) =>
      (byDay.get(dayNum(d) + off) ?? []).some((m) => Math.abs(m[0] - p[0]) < NEAR && Math.abs(m[1] - p[1]) < NEAR),
    );
    if (near) out.add(k);
  }
  return out;
}

/** Shooting rows (one per person shot) into one point per incident; `fatal` names the incidents someone died in. */
export function shootingIncidents(rows: Row[], fatalKeys: Set<string> = new Set()): Incident[] {
  const by = new Map<string, { i: Incident; n: number }>();
  for (const r of rows) {
    const k = str(r.key).trim();
    const m = month(r.date);
    const p = lonLat(r.lat, r.lon);
    if (!k || !m || !p || Number(m.slice(0, 4)) < VIOLENCE_FROM) continue;
    const fatal = fatalKeys.has(k) || /^(true|y|1)$/i.test(str(r.fatal).trim());
    const had = by.get(k);
    if (had) {
      had.n++;
      if (fatal) had.i.f = 1;
      continue;
    }
    const i = incident("shooting", m, p, r);
    if (fatal) i.f = 1;
    by.set(k, { i, n: 1 });
  }
  return [...by.values()].map(({ i, n }) => (n > 1 ? { ...i, v: n } : i));
}

function incident(t: Incident["t"], m: string, [x, y]: [number, number], r: Row): Incident {
  const pct = Number.parseInt(str(r.pct), 10);
  const w = premise(r.prem) ?? premise(r.prem2);
  const io = inOut(r.inout);
  return { t, m, x, y, ...(pct > 0 ? { pct } : {}), ...(w ? { w } : {}), ...(io ? { io } : {}) };
}

export const VIOLENCE_EXPECT: Expectations = {
  murders: { range: [2_500, 8_000], why: "NYC has had about 300-500 murders a year since 2016" },
  shootings: { range: [8_000, 25_000], why: "about 750-1,900 shooting incidents a year since 2016" },
  fatal_shootings: {
    range: [1_200, 4_000],
    why: "about a fifth of shooting incidents are fatal (matched to murder complaints)",
  },
  placed_share: { range: [0.97, 1], why: "every published point should fall in a 2020 NTA" },
};

/** Puts each incident in its 2020 tract and NTA. */
async function place(list: Incident[]) {
  const d = await Duck.open();
  await d.spatial();
  for (const [level, tiles] of [
    ["tract", "tract-2020"],
    ["nta", "nta-2020"],
  ] as const)
    await d.run(
      `CREATE TEMP TABLE poly_${level} AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", `${tiles}.geojsons`))})`,
    );
  const pts = [...new Set(list.map((i) => `${i.x},${i.y}`))];
  await d.run(
    `CREATE TEMP TABLE pts AS SELECT split_part(k, ',', 1)::DOUBLE x, split_part(k, ',', 2)::DOUBLE y FROM unnest([${pts.map((p) => `'${p}'`).join(",")}]) t(k)`,
  );
  const rows = await d.all<{ x: number; y: number; tract: string | null; nta: string | null }>(
    `SELECT p.x, p.y, any_value(a.geo_id) tract, any_value(b.geo_id) nta FROM pts p
     LEFT JOIN poly_tract a ON ST_Contains(a.geom, ST_Point(p.x, p.y))
     LEFT JOIN poly_nta b ON ST_Contains(b.geom, ST_Point(p.x, p.y)) GROUP BY ALL`,
  );
  d.close();
  const at = new Map(rows.map((r) => [`${r.x},${r.y}`, r]));
  for (const i of list) {
    const g = at.get(`${i.x},${i.y}`);
    if (g?.tract) i.tract = String(g.tract);
    if (g?.nta) i.nta = String(g.nta);
  }
}

export async function buildViolence(opts: { accept?: boolean } = {}) {
  const since = `'${VIOLENCE_FROM}-01-01T00:00:00'`;
  const murderWhere = (c: Record<string, string>) =>
    `ofns_desc = '${MURDER_OFFENSE.replace(/'/g, "''")}' AND ${c.date} >= ${since}`;
  const hist = await pull(VIOLENCE_SOURCES.murders.id, MURDER_WANT, murderWhere);
  const ytd = await pull(VIOLENCE_SOURCES.murdersYtd.id, MURDER_WANT, murderWhere);
  const shots = await pull(VIOLENCE_SOURCES.shootings.id, SHOOTING_WANT, (c) => `${c.date} >= ${since}`);
  const flags = [
    await pull(VIOLENCE_SOURCES.shootingsFlag.id, FLAG_WANT, (c) => `${c.date} >= ${since}`),
    await pull(VIOLENCE_SOURCES.shootingsFlagYtd.id, FLAG_WANT, (c) => `${c.date} >= ${since}`),
  ];
  const flagged = new Map<string, boolean>();
  for (const r of flags.flatMap((f) => f.rows)) {
    const k = str(r.key).trim();
    if (k) flagged.set(k, flagged.get(k) === true || /^(true|y|1)$/i.test(str(r.fatal).trim()));
  }
  const incidents = [
    ...murderIncidents([...hist.rows, ...ytd.rows]),
    ...shootingIncidents(shots.rows, fatalShootings(shots.rows, [...hist.rows, ...ytd.rows], flagged)),
  ].sort((a, b) => a.m.localeCompare(b.m) || a.t.localeCompare(b.t) || a.x - b.x);
  await place(incidents);
  const murders = incidents.filter((i) => i.t === "murder");
  const shootings = incidents.filter((i) => i.t === "shooting");
  const headline = {
    murders: murders.length,
    shootings: shootings.length,
    fatal_shootings: shootings.filter((i) => i.f).length,
    placed_share: Math.round((incidents.filter((i) => i.nta).length / Math.max(1, incidents.length)) * 1000) / 1000,
  };
  const through = { murders: murders.at(-1)?.m ?? null, shootings: shootings.at(-1)?.m ?? null };
  log(`violence: headline ${JSON.stringify(headline)}`);
  assertExpected("violence", headline, VIOLENCE_EXPECT, opts.accept);

  const as_of = {
    [VIOLENCE_SOURCES.murders.id]: hist.stamp,
    [VIOLENCE_SOURCES.murdersYtd.id]: ytd.stamp,
    [VIOLENCE_SOURCES.shootings.id]: shots.stamp,
    [VIOLENCE_SOURCES.shootingsFlag.id]: flags[0]!.stamp,
    [VIOLENCE_SOURCES.shootingsFlagYtd.id]: flags[1]!.stamp,
  };
  const body = JSON.stringify({
    v: 1,
    as_of,
    from: VIOLENCE_FROM,
    through,
    sources: VIOLENCE_SOURCES,
    fields: {
      t: "murder | shooting",
      m: "year-month",
      x: "longitude (NYPD's generalized point, 4 decimals)",
      y: "latitude",
      pct: "NYPD precinct",
      tract: "2020 census tract",
      nta: "2020 NTA",
      w: "where: Street, Home, Public housing, Business, Park, Parking lot, Transit, Vehicle, Institution, Other; missing when NYPD recorded no place type",
      io: "inside | outside",
      f: "1 when someone died: NYPD's murder flag where the archived files have it, else a murder complaint within about 300 m the same day or the next",
      v: "people shot, when more than one",
    },
    note: "A fatal shooting is usually also a murder: count one list at a time. No victim or suspect details.",
    incidents,
  });
  const store = openStore();
  const rel = `violence/${hash8(body)}/index.json`;
  if (!(await store.exists(PUB + rel))) await store.put(PUB + rel, body, "application/json");
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as {
    datasets: Record<string, unknown>;
  };
  const v = await publishDataset(store, {
    dataset: "violence",
    refreshed_at: new Date().toISOString(),
    source_updated_at: as_of,
    watermark: null,
    inputs: Object.fromEntries(Object.values(VIOLENCE_SOURCES).map((s) => [s.id, `raw/projects/${s.id}`])),
    years: {},
    breaks: {},
    cubes: {},
    files: { index: rel },
    headline,
    changes: {
      kind: "publish",
      summary: root.datasets.violence
        ? "Murders and shootings refreshed"
        : `${murders.length.toLocaleString("en-US")} murders and ${shootings.length.toLocaleString("en-US")} shootings since ${VIOLENCE_FROM}, as points`,
    },
  });
  log(`violence: ${incidents.length.toLocaleString()} points; ${(body.length / 1e6).toFixed(1)} MB; ${v}`);
}
