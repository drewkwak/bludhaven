// bun pipeline sets:placenames. Names people call places by, so a question like "near Grand Central",
// "Stuy Town" or "JFK" lands on the right lot or point: CommonPlace POI, LPC individual landmarks,
// NYC Parks >= 1 acre, Local Law 84 multifamily complexes >= 300 homes, and everyday short names.
import { q, withDuck } from "../duck";
import { pullSocrataRows, type Want } from "../io/fetch";
import { round, str, titleCase } from "../io/fields";
import { log } from "../log";
import { hash8, openStore, publishSet, readPubJson, PUB } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { refPath } from "../sources/points/refs";

export { titleCase };

export const PLACE_SOURCES = {
  poi: { id: "t95h-5fsr", name: "CommonPlace (Points of Interest)" },
  lpc: { id: "gpmc-yuvp", name: "Individual Landmark and Historic District Building Database" },
  parks: { id: "enfh-gkve", name: "Parks Properties" },
  ll84: { id: "5zyy-y8am", name: "Energy and Water Data Disclosure for Local Law 84" },
} as const;

const POI_WANT: Want = { name: ["feature_name", "name"], type: ["facility_type"], saf: ["saftype"], bin: ["bin"], complex: ["complexid"], geom: ["the_geom"] };
const PARKS_WANT: Want = { name: ["signname", "name311"], acres: ["acres"], geom: ["multipolygon", "the_geom"] };
export const ll84Where = (c: Record<string, string>) => `${c.use} = 'Multifamily Housing' AND ${c.year} >= '${new Date().getUTCFullYear() - 2}'`;
export const PARK_MIN_ACRES = 1;
export const LL84_WANT: Want = {
  year: ["report_year"], id: ["property_id"], name: ["property_name"], bbl: ["nyc_borough_block_and_lot"],
  homes: ["multifamily_housing_total"], use: ["largest_property_use_type"], lat: ["latitude"], lon: ["longitude"],
};
const LPC_WANT: Want = { bbl: ["bbl"], lm: ["lm_new", "lm_orig"], build: ["build_nme"], dist: ["hist_dist"] };

export const KINDS: Record<string, string> = {
  "1": "residential", "2": "school", "4": "recreation", "6": "transportation",
  "7": "business", "8": "government", "13": "landmark", lpc: "landmark", parks: "park",
};

export const ALIASES: Record<string, string[]> = {
  "JFK AIRPORT": ["JFK", "Kennedy Airport", "John F. Kennedy Airport", "JFK International Airport"],
  "LAGUARDIA AIRPORT": ["LGA", "La Guardia Airport", "La Guardia"],
  "STUYVESANT TOWN": ["Stuy Town", "Stuytown"],
  "GRAND CENTRAL TERMINAL": ["Grand Central", "Grand Central Station"],
  "PENN STATION": ["Pennsylvania Station"],
  "MADISON SQUARE GARDEN": ["MSG", "The Garden"],
  "METROPOLITAN MUSEUM OF ART": ["The Met", "Met Museum"],
  "WORLD TRADE CENTER": ["WTC"],
  "ONE WORLD TRADE CENTER": ["Freedom Tower", "1 WTC"],
};

export const EXTRA_PLACES: Place[] = [
  { n: "World Trade Center", k: "landmark", x: -74.0123, y: 40.7115, s: "manual" },
  { n: "One World Trade Center", k: "landmark", x: -74.0134, y: 40.7127, s: "manual" },
];

/** Upper case, single spaces, no punctuation, no leading "THE": the key names are matched on. */
export const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().replace(/^THE /, "");

export interface Place {
  n: string;
  k: string;
  x: number;
  y: number;
  b?: string;
  lots?: string[];
  a?: string[];
  bb?: [number, number, number, number];
  s: "poi" | "lpc" | "parks" | "ll84" | "manual";
}

type Row = Record<string, unknown>;
const point = (g: unknown): [number, number] | null => {
  const c = (g as { coordinates?: unknown } | null)?.coordinates;
  return Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number" ? [c[0], c[1]] : null;
};
const binOf = (v: unknown) => str(v).replace(/\.0+$/, "").trim();

/** CommonPlace rows into places: parents (G) and standalone names; member buildings (X) only lend their lots. */
export function poiPlaces(rows: Row[], bins: Map<string, string>): Place[] {
  const members = new Map<string, Set<string>>();
  for (const r of rows) {
    const cx = str(r.complex).trim(), b = bins.get(binOf(r.bin));
    if (cx && b) (members.get(cx) ?? members.set(cx, new Set()).get(cx)!).add(b);
  }
  const out: Place[] = [];
  const isG = (r: Row) => str(r.saf).trim().toUpperCase() === "G";
  const isX = (r: Row) => str(r.saf).trim().toUpperCase() === "X";
  const parents = new Set(rows.filter(isG).map((r) => str(r.complex).trim()));
  const groups = new Map<string, Row[]>();
  const folded = new Set<Row>();
  const extraNames = new Map<string, string>();
  for (const r of rows) {
    const cx = str(r.complex).trim();
    if (cx && !isG(r) && !(parents.has(cx) && isX(r))) (groups.get(cx) ?? groups.set(cx, []).get(cx)!).push(r);
  }
  for (const [cx, ms] of groups) {
    const name = sharedWords(ms.map((r) => str(r.name)));
    const pts = ms.map((r) => point(r.geom)).filter((p): p is [number, number] => !!p);
    if (!name || !pts.length || ms.length < (ms.every(isX) ? 2 : 3)) continue;
    for (const r of ms) folded.add(r);
    if (parents.has(cx)) { extraNames.set(cx, titleCase(name)); continue; }
    const lots = [...(members.get(cx) ?? [])].sort();
    out.push({
      n: titleCase(name), k: KINDS[str(ms[0]!.type).trim()] ?? "place",
      x: round(pts.reduce((a, p) => a + p[0], 0) / pts.length),
      y: round(pts.reduce((a, p) => a + p[1], 0) / pts.length),
      ...(lots.length === 1 ? { b: lots[0] } : lots.length ? { lots: lots.slice(0, 200) } : {}),
      s: "poi",
    });
  }
  for (const r of rows) {
    const name = str(r.name).trim(), p = point(r.geom);
    if (!name || !p || folded.has(r) || isX(r) || generic(name)) continue;
    const b = bins.get(binOf(r.bin)), cx = str(r.complex).trim();
    const lots = cx && isG(r) ? [...(members.get(cx) ?? [])].sort() : [];
    const also = isG(r) ? extraNames.get(cx) : undefined;
    out.push({
      n: titleCase(name), k: KINDS[str(r.type).trim()] ?? "place", x: round(p[0]), y: round(p[1]),
      ...(b ? { b } : {}),
      ...(lots.length > 1 || (lots.length === 1 && lots[0] !== b) ? { lots: lots.slice(0, 200) } : {}),
      ...(also && secondName(name, also) ? { a: [also] } : {}),
      s: "poi",
    });
  }
  return out;
}

export function secondName(parent: string, shared: string) {
  const p = norm(parent).split(" "), s = norm(shared).split(" ");
  return p.length - s.length >= 2 && p.slice(-s.length).join(" ") === s.join(" ");
}

const GENERIC = new Set([
  "PARK", "LOT", "PLAYGROUND", "GARDEN", "TRIANGLE", "MALL", "PLAZA", "SITTING AREA", "GREENSTREET", "HISTORIC STREET LAMPPOSTS",
]);
export const generic = (name: string) => GENERIC.has(norm(name));

export function sharedWords(names: string[]) {
  const ws = names.map((n) => n.toUpperCase().replace(/\s+/g, " ").trim().split(" "));
  const out: string[] = [];
  for (let i = 0; ws.every((w) => w[i] !== undefined && w[i] === ws[0]![i]); i++) out.push(ws[0]![i]!);
  while (out.length && (/\d/.test(out.at(-1)!) || !/[A-Z]/.test(out.at(-1)!) || out.at(-1) === "BUILDING")) out.pop();
  return out.length >= 2 && out.some((w) => /[A-Z]{2}/.test(w)) ? out.join(" ") : null;
}

export function parkPlaces(rows: Row[]): Place[] {
  const out: Place[] = [];
  for (const r of rows) {
    const name = str(r.name).trim();
    if (!name || generic(name) || !(Number(r.acres) >= PARK_MIN_ACRES)) continue;
    let w = Infinity, so = Infinity, e = -Infinity, no = -Infinity;
    const walk = (c: unknown): void => {
      if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
        w = Math.min(w, c[0]); e = Math.max(e, c[0]); so = Math.min(so, c[1]); no = Math.max(no, c[1]);
      } else if (Array.isArray(c)) for (const x of c) walk(x);
    };
    walk((r.geom as { coordinates?: unknown } | null)?.coordinates);
    if (!Number.isFinite(w)) continue;
    out.push({ n: titleCase(name), k: "park", x: round((w + e) / 2), y: round((so + no) / 2), bb: [round(w), round(so), round(e), round(no)], s: "parks" });
  }
  return out;
}

export const COMPLEX_MIN_HOMES = 300;
const COMPLEX_SPAN = 0.02;
const ONE_WORD_MIN = 9;
const STREET_END = /\b(ST|STREET|AVE|AVENUE|AV|BLVD|BOULEVARD|RD|ROAD|PL|PLACE|PKWY|PARKWAY|DR|DRIVE|LANE|LN|TERRACE|TER|EXPWY|EXPRESSWAY|HWY|BROADWAY|WAY|LOOP|OVAL|SQ|SQUARE)$/;
const PART = /(?:,?\s+(?:bldgs?\.?|buildings?|section|sec\.?|part|phase|tower|wing|site)\s+[0-9a-z][\w&-]*(?:\s*(?:-|&|and|,)\s*(?!(?:part|section|phase)\b)[0-9a-z]+)*)+$/i;
const ONLY_PART = /^(?:bldgs?\.?|buildings?|section|sec\.?|part|phase|wing)\b/i;
const ORDINAL = /\s+\d+(?:st|nd|rd|th)\s+\w+$/i;
const WHOLE = /\s+(?:full\s+)?(?:campus|complex|parent\s+property|parent|child|portfolio)$/i;
const COMPANY = /\s+(?:housing\s+)?(?:inc|llc|l\.?p|corp|corporation|co|company|associates|owners?|owners?\s+corp|hdfc|condominium|condo|cooperative|co-op)\.?$/i;

export function complexName(filed: string): string | undefined {
  let keep: string | undefined;
  const clean = filed.replace(/&(?:amp;)+/g, "&").replace(/\([^)]*(?:\)|$)/g, " ");
  for (const raw of clean.split(/\s+-\s*|\s*-\s+|_|\s+–\s+|\||\//)) {
    let seg = raw.replace(/\s+/g, " ").trim(), part = false;
    for (let i = 0; i < 3; i++) {
      const was = seg;
      seg = seg.replace(PART, "").replace(ORDINAL, "").replace(WHOLE, "").replace(COMPANY, "").trim();
      if (seg !== was) part = true;
      seg = seg.replace(/[:;.]+$/, "").trim();
    }
    const k = norm(seg), ws = k.split(" ");
    if (!k || /\d/.test(seg) || seg.includes(",") || /[()]/.test(seg) || ONLY_PART.test(seg) || /^NOT AVAILABLE$|^PARENT PROPERTY$/.test(k) || STREET_END.test(k)) continue;
    if (ws.length > 5 || !ws.some((w) => w.length >= 4)) continue;
    if (ws.length === 1 && !(part && k.length >= ONE_WORD_MIN)) continue;
    keep = seg;
  }
  return keep;
}

const lotsIn = (v: unknown) => str(v).split(/[;,]/).map((x) => x.replace(/\D/g, "")).filter((x) => /^[1-5]\d{9}$/.test(x));

export function benchmarkPlaces(rows: Row[]): Place[] {
  type G = { n: string; lots: Set<string>; homes: Map<string, number>; xs: number[]; ys: number[] };
  const by = new Map<string, G>();
  for (const r of rows) {
    const n = complexName(str(r.name));
    if (!n) continue;
    const k = norm(n);
    const g: G = by.get(k) ?? by.set(k, { n, lots: new Set(), homes: new Map(), xs: [], ys: [] }).get(k)!;
    for (const b of lotsIn(r.bbl)) g.lots.add(b);
    const y = str(r.year);
    g.homes.set(y, (g.homes.get(y) ?? 0) + (Number(r.homes) || 0));
    const x = Number(r.lon), yy = Number(r.lat);
    if (x && yy) { g.xs.push(x); g.ys.push(yy); }
  }
  const out: Place[] = [];
  for (const g of by.values()) {
    if (Math.max(0, ...g.homes.values()) < COMPLEX_MIN_HOMES || !g.xs.length || !g.lots.size) continue;
    if (Math.max(Math.max(...g.xs) - Math.min(...g.xs), Math.max(...g.ys) - Math.min(...g.ys)) > COMPLEX_SPAN) continue;
    const lots = [...g.lots].sort();
    out.push({
      n: titleCase(g.n), k: "residential",
      x: round(g.xs.reduce((a, b) => a + b, 0) / g.xs.length),
      y: round(g.ys.reduce((a, b) => a + b, 0) / g.ys.length),
      ...(lots.length === 1 ? { b: lots[0] } : { lots: lots.slice(0, 200) }),
      s: "ll84",
    });
  }
  return out;
}

export function lpcPlaces(rows: Row[], points: Map<string, [number, number]>): Place[] {
  const out: Place[] = [], seen = new Set<string>();
  for (const r of rows) {
    if (!/individual landmark/i.test(str(r.dist))) continue;
    const name = [r.lm, r.build].map((v) => str(v).trim()).find((v) => v && v !== "0");
    const b = str(r.bbl).replace(/\.0+$/, "").trim(), p = points.get(b);
    if (!name || !p || generic(name) || seen.has(`${norm(name)}|${b}`)) continue;
    seen.add(`${norm(name)}|${b}`);
    out.push({ n: titleCase(name), k: "landmark", x: round(p[0]), y: round(p[1]), b, s: "lpc" });
  }
  return out;
}

const NEAR = 0.003;
const family = (k: string) => (k === "park" || k === "recreation" ? "park" : k);

export function mergePlaces(lpc: Place[], poi: Place[], parks: Place[] = [], extra: Place[] = [], ll84: Place[] = []) {
  const kept: Place[] = [], byName = new Map<string, Place[]>();
  for (const p of [...extra, ...lpc, ...parks, ...poi, ...ll84]) {
    const k = norm(p.n);
    const same = (byName.get(k) ?? []).find(
      (h) => (h.b && p.b && h.b === p.b) || (family(h.k) === family(p.k) && Math.abs(h.x - p.x) < NEAR && Math.abs(h.y - p.y) < NEAR),
    );
    if (same) {
      if (p.lots && !same.lots) same.lots = p.lots;
      if (p.b && !same.b) same.b = p.b;
      if (p.bb && !same.bb) same.bb = p.bb;
      if (p.a) same.a = [...new Set([...(same.a ?? []), ...p.a])];
      continue;
    }
    const c = { ...p };
    kept.push(c);
    (byName.get(k) ?? byName.set(k, []).get(k)!).push(c);
  }
  const places = kept.sort((a, b) => a.n.localeCompare(b.n) || a.x - b.x);
  const unmatched: string[] = [];
  for (const [official, short] of Object.entries(ALIASES)) {
    const hits = places.filter((p) => norm(p.n) === official);
    if (!hits.length) unmatched.push(official);
    for (const h of hits) h.a = [...new Set([...(h.a ?? []), ...short])];
  }
  return { places, unmatched };
}

export const PLACE_EXPECT: Expectations = {
  places: { range: [10_000, 30_000], why: "CommonPlace lists about 15,000 named places outside complex members" },
  landmarks: { range: [900, 2_500], why: "LPC has designated about 1,450 individual landmarks" },
  parks: { range: [500, 2_500], why: "NYC Parks has about 1,000 properties of an acre or more" },
  complexes_ll84: { range: [150, 1_500], why: "benchmarking names about 470 housing complexes of 300 homes or more" },
  aliased: { range: [5, 40], why: "the short-name list's official names, most of which CommonPlace or LPC carry" },
};

export async function buildPlaceNames(opts: { accept?: boolean } = {}) {
  const { binRows, ptRows } = await withDuck(async (d) => ({
    binRows: await d.all<{ bin: string; bbl: string }>(`SELECT bin::VARCHAR bin, bbl FROM read_parquet(${q(refPath("bin_bbl"))}) WHERE bbl IS NOT NULL`),
    ptRows: await d.all<{ bbl: string; lat: number; lon: number }>(`SELECT bbl, lat, lon FROM read_parquet(${q(refPath("pluto_bbl"))})`),
  }));
  const bins = new Map(binRows.filter((r) => /^[1-5]\d{9}$/.test(r.bbl)).map((r) => [binOf(r.bin), r.bbl] as const));
  const points = new Map(ptRows.map((r) => [r.bbl, [r.lon, r.lat] as [number, number]] as const));

  const poi = await pullSocrataRows(PLACE_SOURCES.poi.id, POI_WANT, (c) => `${c.name} IS NOT NULL`);
  const lpc = await pullSocrataRows(PLACE_SOURCES.lpc.id, LPC_WANT, (c) => `${c.bbl} IS NOT NULL`);
  const parks = await pullSocrataRows(PLACE_SOURCES.parks.id, PARKS_WANT, (c) => `${c.name} IS NOT NULL AND ${c.acres} >= ${PARK_MIN_ACRES}`);
  const ll84 = await pullSocrataRows(PLACE_SOURCES.ll84.id, LL84_WANT, ll84Where);
  const { places, unmatched } = mergePlaces(lpcPlaces(lpc.rows, points), poiPlaces(poi.rows, bins), parkPlaces(parks.rows), EXTRA_PLACES, benchmarkPlaces(ll84.rows));
  if (unmatched.length) log(`placenames: short names with no official name this build: ${unmatched.join(", ")}`);
  const headline = {
    places: places.length,
    landmarks: places.filter((p) => p.s === "lpc").length,
    parks: places.filter((p) => p.s === "parks").length,
    complexes_ll84: places.filter((p) => p.s === "ll84").length,
    with_lot: places.filter((p) => p.b).length,
    complexes: places.filter((p) => p.lots).length,
    aliased: places.filter((p) => p.a).length,
  };
  log(`placenames: headline ${JSON.stringify(headline)}`);
  assertExpected("placenames", headline, PLACE_EXPECT, opts.accept);

  const index = {
    v: 1,
    as_of: { [PLACE_SOURCES.poi.id]: poi.stamp, [PLACE_SOURCES.lpc.id]: lpc.stamp, [PLACE_SOURCES.parks.id]: parks.stamp, [PLACE_SOURCES.ll84.id]: ll84.stamp },
    sources: PLACE_SOURCES,
    kinds: KINDS,
    fields: { n: "name", k: "kind", x: "longitude", y: "latitude", b: "its own tax lot", lots: "a complex's member lots", a: "short names", bb: "a park's bounding box [west, south, east, north]", s: "poi | lpc | parks | ll84 | manual" },
    places,
  };
  const body = JSON.stringify(index);
  const store = openStore();
  const rel = `placenames/${hash8(body)}/index.json`;
  if (!(await store.exists(PUB + rel))) await store.put(PUB + rel, body, "application/json");
  const root = await readPubJson<{ datasets: Record<string, unknown> }>(store, "manifest.json");
  const v = await publishSet(store, {
    dataset: "placenames",
    source_updated_at: { [PLACE_SOURCES.poi.id]: poi.stamp, [PLACE_SOURCES.lpc.id]: lpc.stamp, [PLACE_SOURCES.parks.id]: parks.stamp },
    inputs: { [PLACE_SOURCES.poi.id]: `raw/projects/${PLACE_SOURCES.poi.id}`, [PLACE_SOURCES.lpc.id]: `raw/projects/${PLACE_SOURCES.lpc.id}` },
    files: { index: rel },
    headline,
    changes: {
      kind: "publish",
      summary: root?.datasets.placenames ? "Place names refreshed" : `${places.length.toLocaleString("en-US")} place names (landmarks, airports, parks, housing developments) for search`,
    },
  });
  log(`placenames: ${places.length.toLocaleString()} places; ${(body.length / 1e6).toFixed(1)} MB; ${v}`);
}
