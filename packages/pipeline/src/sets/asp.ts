// Alternate side parking (the `asp` set, @bludhaven/schema/asp): every street cleaning sign in DOT's
// Parking Regulation Locations and Signs (nfid-uabd), read into rules (days and times) and grouped
// by block side, as 1 km tiles the parking page and the building page read near a point.
//
// The table has about 195,000 broom signs on about 59,000 block sides (Nov 2026). A side whose signs
// carry different rules (a Monday stretch, then a Tuesday one) is kept as one entry per rule, each
// with its own signs, so the page can tell the stretches apart by where the car is. Signs without a
// position (about 5%) are left out; a side with none at all can't be placed and is counted instead.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  aspTileKey,
  aspTileOf,
  cornerKey,
  cornerShard,
  ASP_CORNER_SHARDS,
  type AspCorners,
  type AspIndex,
  type AspRule,
  type AspSide,
  type AspTile,
} from "@bludhaven/schema/asp";
import { config, paths } from "../config";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";

export const SIGNS_ID = "nfid-uabd";

export const ASP_EXPECT: Expectations = {
  signs: { range: [150_000, 260_000], why: "DOT's sign table had 195,137 current broom signs (Nov 2026)" },
  sides: { range: [45_000, 90_000], why: "those signs sit on about 58,900 block sides (Nov 2026)" },
  unread_pct: { range: [0, 2], why: "the parser read all but a handful of the 528 sign texts (Nov 2026)" },
  unplaced_pct: { range: [0, 8], why: "about 3.7% of block sides had no sign with a position (Nov 2026)" },
};

const DAY_WORDS: [RegExp, number][] = [
  [/^SUN(?:DAY)?$/, 0],
  [/^MON(?:DAY)?$/, 1],
  [/^TUE(?:S|SDAY)?$/, 2],
  [/^WED(?:NESDAY)?$/, 3],
  [/^THU(?:R|RS|RSDAY)?$/, 4],
  [/^FRI(?:DAY)?$/, 5],
  [/^SAT(?:URDAY)?$/, 6],
];
const dayOf = (w: string) => DAY_WORDS.find(([re]) => re.test(w))?.[1];
const ALL_DAYS = 0b1111111;

const TIME = String.raw`(\d{1,2})(?::(\d\d))?\s*(AM|PM)?|(NOON|MIDNIGHT)`;
const RANGE = new RegExp(String.raw`(?:${TIME})\s*(?:-|TO\s*-?)\s*(?:${TIME})`);
const DAY_ALT = "SUN(?:DAY)?|MON(?:DAY)?|TUE(?:S|SDAY)?|WED(?:NESDAY)?|THU(?:R|RS|RSDAY)?|FRI(?:DAY)?|SAT(?:URDAY)?";

function minutes(h: string | undefined, m: string | undefined, ap: string | undefined, word: string | undefined) {
  if (word) return { min: word === "NOON" ? 720 : 0, ap: word === "NOON" ? "PM" : "AM", word: true };
  const hh = Number(h) % 12;
  return { min: hh * 60 + Number(m ?? 0) + (ap === "PM" ? 720 : 0), ap, word: false, h12: hh * 60 + Number(m ?? 0) };
}

/**
 * The no-parking windows a street cleaning sign's text gives, or null when it can't be read.
 * "NO PARKING (SANITATION BROOM SYMBOL) MONDAY THURSDAY 8:30AM-10AM <-> (SUPERSEDES SP-369C)",
 * "… 7:30AM-8AM EXCEPT SUNDAY -->", "… 8:30-10AM MON & THURS W/SINGLE ARROW", "… MIDNIGHT-3AM",
 * "… 10:30AM TO NOON THURS", "… MON THRU FRI 7AM-7:30AM".
 */
export function parseBroom(text: string): AspRule[] | null {
  // Superseding notes name other sign codes, not times; drop them and any other parenthesis but the broom's.
  let t = text.toUpperCase().replace(/\((?:SUPERSED|DATED)[^)]*\)?/g, " ");
  t = t.replace(/\b(\d{1,2})\s*:\s*(\d\d)/g, "$1:$2").replace(/(\d)\s*([AP])\s+M\b/g, "$1$2M");
  // "MONDAY-FRIDAY" is a run of days, as "MON THRU FRI" is.
  t = t.replace(new RegExp(`\\b(${DAY_ALT})\\s*-\\s*(${DAY_ALT})\\b`, "g"), "$1 THRU $2");
  const r = RANGE.exec(t);
  if (!r) return null;
  const a = minutes(r[1], r[2], r[3], r[4]);
  const b = minutes(r[5], r[6], r[7], r[8]);
  let start = a.min;
  let end = b.word && b.min === 0 ? 1440 : b.min;
  // "8:30-10AM": the start takes the end's half of the day, unless that would put it after the end.
  if (!a.word && !a.ap) {
    start = (a.h12 ?? 0) + (b.ap === "PM" ? 720 : 0);
    if (start >= end) start = a.h12 ?? 0;
  }
  if (start >= end || end - start > 12 * 60) return null;
  // Days: words around the times, with words DOT split by a typo ("THU RSDAY") joined back.
  const words = t
    .replace(RANGE, " ")
    .replace(/[^A-Z]+/g, " ")
    .trim()
    .split(" ");
  let days = 0;
  let except = false;
  for (let i = 0; i < words.length; i++) {
    let d = dayOf(words[i]!);
    if (d === undefined && i + 1 < words.length) {
      const j = dayOf(words[i]! + words[i + 1]!);
      if (j !== undefined && dayOf(words[i + 1]!) === undefined) {
        d = j;
        i++;
      }
    }
    if (words[i] === "EXCEPT") except = true;
    else if ((words[i] === "THRU" || words[i] === "THROUGH") && days) {
      const from = 31 - Math.clz32(days);
      const to = dayOf(words[i + 1] ?? "");
      if (to === undefined) return null;
      for (let k = from; k !== to; k = (k + 1) % 7) days |= 1 << k;
      days |= 1 << to;
      i++;
    } else if (d !== undefined) days |= except ? 0 : 1 << d;
    if (d !== undefined && except) days = (days || ALL_DAYS) & ~(1 << d);
  }
  if (except && !days) return null;
  if (!days) return null;
  return [[days, start, end]];
}

/** EPSG:2263 (NAD83 New York Long Island, US feet) to [lon, lat]; Lambert conformal conic, GRS80. */
export function stateplaneToLonLat(x: number, y: number): [number, number] {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const e = Math.sqrt(2 * f - f * f);
  const rad = Math.PI / 180;
  const [p1, p2, p0, l0] = [(41 + 2 / 60) * rad, (40 + 40 / 60) * rad, (40 + 10 / 60) * rad, -74 * rad];
  const ft = 1200 / 3937;
  const [x0, y0] = [300000, 0];
  const m = (p: number) => Math.cos(p) / Math.sqrt(1 - e * e * Math.sin(p) ** 2);
  const tt = (p: number) => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
  const n = (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(tt(p1)) - Math.log(tt(p2)));
  const F = m(p1) / (n * tt(p1) ** n);
  const r0 = a * F * tt(p0) ** n;
  const dx = x * ft - x0;
  const dy = r0 - (y * ft - y0);
  const r = Math.sign(n) * Math.hypot(dx, dy);
  const t = (r / (a * F)) ** (1 / n);
  const th = Math.atan2(dx, dy);
  let p = Math.PI / 2 - 2 * Math.atan(t);
  for (let i = 0; i < 8; i++)
    p = Math.PI / 2 - 2 * Math.atan(t * ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2));
  return [(th / n + l0) / rad, p / rad];
}

const BORO: Record<string, number> = { manhattan: 1, bronx: 2, brooklyn: 3, queens: 4, "staten island": 5 };
/** "WEST  186 STREET" → "WEST 186 STREET". */
const street = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const round5 = (v: number) => Math.round(v * 1e5) / 1e5;

export interface SignRow {
  order_number: string;
  borough: string;
  on_street: string;
  from_street: string;
  to_street: string;
  side_of_street: string;
  sign_description: string;
  distance_from_intersection?: string;
  sign_x_coord?: string;
  sign_y_coord?: string;
}

/** Block sides from sign rows: one entry per (side, rule), signs in DOT's measured order. */
export function sidesOf(rows: readonly SignRow[]) {
  const unread = new Map<string, number>();
  const groups = new Map<string, { head: SignRow; rules: AspRule[]; signs: [number, number, number][] }>();
  const faces = new Set<string>();
  const placedFaces = new Set<string>();
  let signs = 0;
  for (const r of rows) {
    signs++;
    const rules = parseBroom(r.sign_description);
    if (!rules) {
      unread.set(r.sign_description, (unread.get(r.sign_description) ?? 0) + 1);
      continue;
    }
    const face = [r.borough, street(r.on_street), street(r.from_street), street(r.to_street), r.side_of_street].join(
      "|",
    );
    faces.add(face);
    const k = `${face}|${JSON.stringify(rules)}`;
    const g = groups.get(k) ?? { head: r, rules, signs: [] };
    groups.set(k, g);
    const x = Number(r.sign_x_coord);
    const y = Number(r.sign_y_coord);
    if (r.sign_x_coord && r.sign_y_coord && x > 900_000 && y > 100_000) {
      const [lon, lat] = stateplaneToLonLat(x, y);
      g.signs.push([round5(lon), round5(lat), Number(r.distance_from_intersection) || 0]);
      placedFaces.add(face);
    }
  }
  const sides: AspSide[] = [];
  for (const { head, rules, signs: s } of groups.values()) {
    if (!s.length) continue;
    s.sort((p, q) => p[2] - q[2]);
    const pts: [number, number][] = [];
    for (const [lon, lat] of s) if (!pts.some(([a, b]) => a === lon && b === lat)) pts.push([lon, lat]);
    sides.push([
      head.order_number,
      BORO[head.borough.toLowerCase()] ?? 0,
      street(head.on_street),
      street(head.from_street),
      street(head.to_street),
      (head.side_of_street ?? "").trim().toUpperCase(),
      rules,
      pts,
    ]);
  }
  sides.sort((p, q) => p[0].localeCompare(q[0]) || p[6][0]![1] - q[6][0]![1]);
  return { sides, signs, faces: faces.size, unplaced: faces.size - placedFaces.size, unread };
}

/** How far from its cross street a sign may stand and still mark the corner, feet. */
const CORNER_FT = 120;

/**
 * Where each pair of streets meets, from the signs nearest a block side's "from" cross street: the
 * average of those signs per borough. "1 AVENUE" and "FIRST AVENUE" are one street (streetKey).
 */
export function cornersOf(rows: readonly SignRow[]): AspCorners[] {
  const near = new Map<string, { d: number; lon: number; lat: number }>();
  for (const r of rows) {
    const d = Number(r.distance_from_intersection);
    const x = Number(r.sign_x_coord);
    const y = Number(r.sign_y_coord);
    if (!(d >= 0 && d <= CORNER_FT) || !(x > 900_000 && y > 100_000) || !r.from_street?.trim()) continue;
    const face = [r.borough, street(r.on_street), street(r.from_street), r.side_of_street].join("|");
    const had = near.get(face);
    if (had && had.d <= d) continue;
    const [lon, lat] = stateplaneToLonLat(x, y);
    near.set(face, { d, lon, lat });
  }
  const sum = new Map<string, Map<number, [number, number, number]>>();
  for (const [face, p] of near) {
    const [boro, on, from] = face.split("|") as [string, string, string];
    const b = BORO[boro.toLowerCase()] ?? 0;
    if (!b) continue;
    const k = cornerKey(on, from);
    const per = sum.get(k) ?? new Map<number, [number, number, number]>();
    sum.set(k, per);
    const a = per.get(b) ?? [0, 0, 0];
    per.set(b, [a[0] + p.lon, a[1] + p.lat, a[2] + 1]);
  }
  const shards: AspCorners[] = Array.from({ length: ASP_CORNER_SHARDS }, () => ({}));
  for (const [k, per] of [...sum].sort((a, b) => a[0].localeCompare(b[0])))
    shards[cornerShard(k)]![k] = [...per].map(([b, [lon, lat, n]]) => [b, round5(lon / n), round5(lat / n)]);
  return shards;
}

/** Minimal CSV reader for Socrata's export (quoted fields, doubled quotes, no newlines in cells). */
export function* csvRows(text: string): Generator<Record<string, string>> {
  const lines = text.split(/\r?\n/);
  const split = (l: string) => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i]!;
      if (q) {
        if (c === '"' && l[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ",") {
        out.push(cur);
        cur = "";
      } else cur += c;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines[0] ?? "");
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const v = split(lines[i]!);
    yield Object.fromEntries(head.map((h, j) => [h, v[j] ?? ""]));
  }
}

/** DOT's broom signs as CSV, downloaded once per table update; or a CSV already on disk (`--csv <path>`, dated today). */
async function signsCsv(csv?: string): Promise<{ file: string; stamp: string }> {
  if (csv) return { file: csv, stamp: new Date().toISOString().slice(0, 10) };
  const headers: Record<string, string> = config.socrata.appToken ? { "X-App-Token": config.socrata.appToken } : {};
  const meta = (await (await fetch(`${config.socrata.domain}/api/views/${SIGNS_ID}.json`, { headers })).json()) as {
    rowsUpdatedAt: number;
  };
  const stamp = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  const dir = paths.raw("socrata", SIGNS_ID);
  await mkdir(dir, { recursive: true });
  const file = `${dir}/broom-${stamp}.csv`;
  if (!(await Bun.file(file).exists())) {
    const where = encodeURIComponent("upper(sign_description) like '%BROOM%' AND record_type='Current'");
    const res = await fetch(`${config.socrata.domain}/resource/${SIGNS_ID}.csv?$where=${where}&$limit=2000000`, {
      headers,
      signal: AbortSignal.timeout(900_000),
    });
    if (!res.ok) throw new Error(`${SIGNS_ID}: HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  return { file, stamp };
}

export async function buildAsp(opts: { accept?: boolean; csv?: string } = {}) {
  const { file, stamp } = await signsCsv(opts.csv);
  const rows = [...csvRows(await Bun.file(file).text())] as unknown as SignRow[];
  const { sides, signs, faces, unplaced, unread } = sidesOf(rows);
  const unreadSigns = [...unread.values()].reduce((a, b) => a + b, 0);
  const headline = {
    signs,
    sides: faces,
    unread_pct: Math.round((1000 * unreadSigns) / Math.max(1, signs)) / 10,
    unplaced_pct: Math.round((1000 * unplaced) / Math.max(1, faces)) / 10,
  };
  assertExpected("asp", headline, ASP_EXPECT, opts.accept);

  const tiles = new Map<string, AspSide[]>();
  for (const s of sides) {
    const [lon, lat] = s[7][0]!;
    const k = aspTileKey(...aspTileOf(lon, lat));
    tiles.set(k, [...(tiles.get(k) ?? []), s]);
  }
  const store = openStore();
  // v2: the folder also holds the corners.
  const set = createHash("sha256").update(`v2${JSON.stringify(sides)}`).digest("hex").slice(0, 8);
  const base = `asp/${set}/`;
  const list = [...tiles];
  await Promise.all(
    Array.from({ length: 16 }, async (_, w) => {
      for (let i = w; i < list.length; i += 16) {
        const tile: AspTile = { v: 1, sides: list[i]![1] };
        await store.put(`${PUB}${base}tiles/${list[i]![0]}.json`, JSON.stringify(tile), "application/json");
      }
    }),
  );
  const index: AspIndex = {
    v: 1,
    as_of: stamp,
    sides: faces,
    signs,
    unread: [...unread].sort((a, b) => b[1] - a[1]).slice(0, 50),
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const corners = cornersOf(rows);
  await Promise.all(
    corners.map((c, i) => store.put(`${PUB}${base}corners/${i}.json`, JSON.stringify(c), "application/json")),
  );
  const rootBody = await store.get(PUB + "manifest.json");
  const root = (rootBody ? JSON.parse(new TextDecoder().decode(rootBody)) : { datasets: {} }) as {
    datasets: Record<string, unknown>;
  };
  const v = await publishDataset(store, {
    dataset: "asp",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { [SIGNS_ID]: stamp },
    watermark: null,
    inputs: { [SIGNS_ID]: opts.csv ? "csv given by hand" : file.replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, tiles: `${base}tiles/`, corners: `${base}corners/` },
    headline: { ...headline, tiles: tiles.size },
    changes: {
      kind: "publish",
      summary: root.datasets.asp
        ? "Street cleaning signs refreshed"
        : `Street cleaning rules for ${faces.toLocaleString("en-US")} block sides`,
    },
  });
  log(
    `asp: ${signs.toLocaleString()} signs on ${faces.toLocaleString()} sides in ${tiles.size} tiles; ${JSON.stringify(headline)}; ${v}`,
  );
}
