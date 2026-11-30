// bun pipeline sets:placenames. Names people call places by, so a question like "near Grand Central",
// "Stuy Town" or "JFK" lands on the right lot or point. Three sources, one list:
//   - CommonPlace (DoITT's points of interest): every named place with a point, its building's BIN
//     and, for a complex (an airport, a housing development), the lots of its member buildings;
//   - LPC's individual landmarks, by their designated name, on their lot;
//   - a short list of everyday short names (JFK, Stuy Town), each tied to an official name above.
//
//   - NYC Parks' properties of an acre or more, by sign name, with their bounding box;
//   - two places no list carries under their everyday name (the World Trade Center);
//   - housing complexes of 300 homes or more by the name their managers file for energy benchmarking.
// One file, index.json: { v, as_of, kinds, places: [{ n, k, x, y, b?, lots?, bb?, a?, s }] }. Read lazily
// by the app when a typed phrase isn't an address. No people's names: places only.
import { Duck, q } from "../duck";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { refPath } from "../sources/points/refs";
import { pull, str, type Want } from "./projects";

export const PLACE_SOURCES = {
  poi: { id: "t95h-5fsr", name: "CommonPlace (Points of Interest)" },
  lpc: { id: "gpmc-yuvp", name: "Individual Landmark and Historic District Building Database" },
  parks: { id: "enfh-gkve", name: "Parks Properties" },
  ll84: { id: "5zyy-y8am", name: "Energy and Water Data Disclosure for Local Law 84" },
} as const;

const POI_WANT: Want = {
  name: ["feature_name", "name"],
  type: ["facility_type"],
  saf: ["saftype"],
  bin: ["bin"],
  complex: ["complexid"],
  geom: ["the_geom"],
};
const PARKS_WANT: Want = { name: ["signname", "name311"], acres: ["acres"], geom: ["multipolygon", "the_geom"] };
/** Housing filings from the two latest years: a complex that missed one year's filing still counts. */
export const ll84Where = (c: Record<string, string>) =>
  `${c.use} = 'Multifamily Housing' AND ${c.year} >= '${new Date().getUTCFullYear() - 2}'`;
/** Parks this size or more are named places of their own; smaller ones come from CommonPlace when it has them. */
export const PARK_MIN_ACRES = 1;
export const LL84_WANT: Want = {
  year: ["report_year"],
  id: ["property_id"],
  name: ["property_name"],
  bbl: ["nyc_borough_block_and_lot"],
  homes: ["multifamily_housing_total"],
  use: ["largest_property_use_type"],
  lat: ["latitude"],
  lon: ["longitude"],
};
const LPC_WANT: Want = { bbl: ["bbl"], lm: ["lm_new", "lm_orig"], build: ["build_nme"], dist: ["hist_dist"] };

/** CommonPlace facility_type codes whose meaning is clear from their rows; others read as "place". */
export const KINDS: Record<string, string> = {
  "1": "residential",
  "2": "school",
  "4": "recreation",
  "6": "transportation",
  "7": "business",
  "8": "government",
  "13": "landmark",
  lpc: "landmark",
  parks: "park",
};

/**
 * Everyday short names, by the official name they stand for (as normalized by `norm`). An alias whose
 * official name isn't in this build's list is logged and dropped, never guessed.
 */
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

/**
 * Places the city's lists don't carry under their everyday name, with a point read off the map. Kept
 * short: anything a source has belongs to the source.
 */
export const EXTRA_PLACES: Place[] = [
  { n: "World Trade Center", k: "landmark", x: -74.0123, y: 40.7115, s: "manual" },
  { n: "One World Trade Center", k: "landmark", x: -74.0134, y: 40.7127, s: "manual" },
];

/** Upper case, single spaces, no punctuation, no leading "THE": the key names are matched on. */
export const norm = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^THE /, "");

const KEEP_UPPER = new Set([
  "JFK",
  "LGA",
  "NYC",
  "NYCHA",
  "NY",
  "PS",
  "IS",
  "MS",
  "HS",
  "JHS",
  "CUNY",
  "SUNY",
  "YMCA",
  "YWCA",
  "MTA",
  "USPS",
  "FDNY",
  "NYPD",
  "II",
  "III",
  "IV",
  "WTC",
  "LIU",
  "NYU",
]);
const KEEP_LOWER = new Set(["of", "the", "and", "at", "on", "in", "for", "de", "la"]);
/** "GRAND CENTRAL TERMINAL" -> "Grand Central Terminal"; acronyms stay upper case. Mixed-case names are left alone. */
export function titleCase(s: string) {
  const t = s.replace(/\s+/g, " ").trim();
  if (/[a-z]/.test(t)) return t;
  return t
    .split(" ")
    .map((w, i) => {
      const bare = w.replace(/[^A-Z0-9]/g, "");
      if (KEEP_UPPER.has(bare)) return w;
      const lw = w.toLowerCase();
      if (i > 0 && KEEP_LOWER.has(lw)) return lw;
      return lw.replace(/(^|[-'(/])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
    })
    .join(" ");
}

export interface Place {
  /** The name to show. */
  n: string;
  /** Kind: a KINDS label, or "place". */
  k: string;
  x: number;
  y: number;
  /** The place's own tax lot, when it has one. */
  b?: string;
  /** A complex's member lots (an airport, a housing development), when more than its own. */
  lots?: string[];
  /** Short names people use for it. */
  a?: string[];
  /** A park's bounding box [west, south, east, north]. */
  bb?: [number, number, number, number];
  /** Source: poi, lpc, parks, ll84 or manual. */
  s: "poi" | "lpc" | "parks" | "ll84" | "manual";
}

type Row = Record<string, unknown>;
const point = (g: unknown): [number, number] | null => {
  const c = (g as { coordinates?: unknown } | null)?.coordinates;
  return Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number" ? [c[0], c[1]] : null;
};
const binOf = (v: unknown) => str(v).replace(/\.0+$/, "").trim();
const round = (v: number) => Math.round(v * 1e5) / 1e5;

/** CommonPlace rows into places: parents (G) and standalone names; member buildings (X) only lend their lots. */
export function poiPlaces(rows: Row[], bins: Map<string, string>): Place[] {
  const members = new Map<string, Set<string>>();
  for (const r of rows) {
    const cx = str(r.complex).trim();
    const b = bins.get(binOf(r.bin));
    if (!cx || !b) continue;
    const m = members.get(cx) ?? new Set<string>();
    m.add(b);
    members.set(cx, m);
  }
  const out: Place[] = [];
  // Buildings listed one by one under a shared name ("Peter Cooper Village - 2 Pcr", "- 370 Fa", ...)
  // are one place by the words they share. Three rows or more, so a church and its school keep their
  // own names; rows already marked as members (X) need only two. With a parent row the shared name
  // becomes one of its short names; without one it is the place.
  const isG = (r: Row) => str(r.saf).trim().toUpperCase() === "G";
  const isX = (r: Row) => str(r.saf).trim().toUpperCase() === "X";
  const parents = new Set(rows.filter(isG).map((r) => str(r.complex).trim()));
  const groups = new Map<string, Row[]>();
  const folded = new Set<Row>();
  const extraNames = new Map<string, string>();
  for (const r of rows) {
    const cx = str(r.complex).trim();
    if (!cx || isG(r) || (parents.has(cx) && isX(r))) continue;
    groups.set(cx, [...(groups.get(cx) ?? []), r]);
  }
  for (const [cx, ms] of groups) {
    const name = sharedWords(ms.map((r) => str(r.name)));
    const pts = ms.map((r) => point(r.geom)).filter((p): p is [number, number] => !!p);
    if (!name || !pts.length || ms.length < (ms.every(isX) ? 2 : 3)) continue;
    for (const r of ms) folded.add(r);
    if (parents.has(cx)) {
      extraNames.set(cx, titleCase(name));
      continue;
    }
    const lots = [...(members.get(cx) ?? [])].sort();
    out.push({
      n: titleCase(name),
      k: KINDS[str(ms[0]!.type).trim()] ?? "place",
      x: round(pts.reduce((a, p) => a + p[0], 0) / pts.length),
      y: round(pts.reduce((a, p) => a + p[1], 0) / pts.length),
      ...(lots.length === 1 ? { b: lots[0] } : lots.length ? { lots: lots.slice(0, 200) } : {}),
      s: "poi",
    });
  }
  for (const r of rows) {
    const name = str(r.name).trim();
    const p = point(r.geom);
    if (!name || !p || folded.has(r) || str(r.saf).trim().toUpperCase() === "X" || generic(name)) continue;
    const b = bins.get(binOf(r.bin));
    const cx = str(r.complex).trim();
    const lots = cx && isG(r) ? [...(members.get(cx) ?? [])].sort() : [];
    const also = isG(r) ? extraNames.get(cx) : undefined;
    out.push({
      n: titleCase(name),
      k: KINDS[str(r.type).trim()] ?? "place",
      x: round(p[0]),
      y: round(p[1]),
      ...(b ? { b } : {}),
      ...(lots.length > 1 || (lots.length === 1 && lots[0] !== b) ? { lots: lots.slice(0, 200) } : {}),
      ...(also && secondName(name, also) ? { a: [also] } : {}),
      s: "poi",
    });
  }
  return out;
}

/**
 * A parent named for two places ("Stuyvesant Town Peter Cooper Village") answers to its second one on
 * its own. Buildings' shared names that are the parent's own start ("East River" of East River Houses),
 * a rewording or a typo would instead let a complex answer a neighborhood or street search.
 */
export function secondName(parent: string, shared: string) {
  const p = norm(parent).split(" ");
  const s = norm(shared).split(" ");
  return p.length - s.length >= 2 && p.slice(-s.length).join(" ") === s.join(" ");
}

/** Sign names that say what a thing is, not which one: not places anyone searches for by name. */
const GENERIC = new Set([
  "PARK",
  "LOT",
  "PLAYGROUND",
  "GARDEN",
  "TRIANGLE",
  "MALL",
  "PLAZA",
  "SITTING AREA",
  "GREENSTREET",
  "HISTORIC STREET LAMPPOSTS",
]);
export const generic = (name: string) => GENERIC.has(norm(name));

/** The leading words every name shares ("PETER COOPER VILLAGE 1 ..." -> "PETER COOPER VILLAGE"), or null when under two words or only numbers. */
export function sharedWords(names: string[]) {
  const ws = names.map((n) => n.toUpperCase().replace(/\s+/g, " ").trim().split(" "));
  const out: string[] = [];
  for (let i = 0; ws.every((w) => w[i] !== undefined && w[i] === ws[0]![i]); i++) out.push(ws[0]![i]!);
  while (out.length && (/\d/.test(out.at(-1)!) || !/[A-Z]/.test(out.at(-1)!) || out.at(-1) === "BUILDING")) out.pop();
  return out.length >= 2 && out.some((w) => /[A-Z]{2}/.test(w)) ? out.join(" ") : null;
}

/** Parks Properties: each park of PARK_MIN_ACRES or more by its sign name, at its bounding box's center. */
export function parkPlaces(rows: Row[]): Place[] {
  const out: Place[] = [];
  for (const r of rows) {
    const name = str(r.name).trim();
    if (!name || generic(name) || !(Number(r.acres) >= PARK_MIN_ACRES)) continue;
    let w = Infinity,
      so = Infinity,
      e = -Infinity,
      no = -Infinity;
    const walk = (c: unknown): void => {
      if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
        w = Math.min(w, c[0]);
        e = Math.max(e, c[0]);
        so = Math.min(so, c[1]);
        no = Math.max(no, c[1]);
      } else if (Array.isArray(c)) for (const x of c) walk(x);
    };
    walk((r.geom as { coordinates?: unknown } | null)?.coordinates);
    if (!Number.isFinite(w)) continue;
    out.push({
      n: titleCase(name),
      k: "park",
      x: round((w + e) / 2),
      y: round((so + no) / 2),
      bb: [round(w), round(so), round(e), round(no)],
      s: "parks",
    });
  }
  return out;
}

/**
 * Housing complexes by the names their managers file them under each year for the city's energy
 * benchmarking (Local Law 84): "Spring Creek Towers", "Big Six Towers", "Penn South", "Glen Oaks
 * Village", names CommonPlace doesn't carry. A filed name is often several parts ("Metro - Big Six
 * Towers - 59-55 47th Ave (child)"): the last part that is a name wins, so a manager's name in front
 * and an address or building number after are dropped.
 */
export const COMPLEX_MIN_HOMES = 300;
/** Degrees (about 2 km): a manager's name filed on buildings across the city is no complex. */
const COMPLEX_SPAN = 0.02;
/** One word alone is a complex's name only when this long ("Electchester"), never "Second" or "Windsor". */
const ONE_WORD_MIN = 9;
const STREET_END =
  /\b(ST|STREET|AVE|AVENUE|AV|BLVD|BOULEVARD|RD|ROAD|PL|PLACE|PKWY|PARKWAY|DR|DRIVE|LANE|LN|TERRACE|TER|EXPWY|EXPRESSWAY|HWY|BROADWAY|WAY|LOOP|OVAL|SQ|SQUARE)$/;
/** A building, section or phase of a complex after its name: "Esplanade Gardens Bldgs 5-6", "Glen Oaks Village Section A". */
/** A chain of them counts as one: "Lefrak City Section 1, Part 2", "Hope Gardens Buildings 1, 2 and 3". */
const PART =
  /(?:,?\s+(?:bldgs?\.?|buildings?|section|sec\.?|part|phase|tower|wing|site)\s+[0-9a-z][\w&-]*(?:\s*(?:-|&|and|,)\s*(?!(?:part|section|phase)\b)[0-9a-z]+)*)+$/i;
/** A segment that is only a building part ("Section I" after an address) names nothing. */
const ONLY_PART = /^(?:bldgs?\.?|buildings?|section|sec\.?|part|phase|wing)\b/i;
const ORDINAL = /\s+\d+(?:st|nd|rd|th)\s+\w+$/i;
const WHOLE = /\s+(?:full\s+)?(?:campus|complex|parent\s+property|parent|child|portfolio)$/i;
const COMPANY =
  /\s+(?:housing\s+)?(?:inc|llc|l\.?p|corp|corporation|co|company|associates|owners?|owners?\s+corp|hdfc|condominium|condo|cooperative|co-op)\.?$/i;

/** The complex name in a filed property name, or undefined when it has none. */
export function complexName(filed: string): string | undefined {
  let keep: string | undefined;
  // Bracketed notes go first, so a "/" inside them ("(Kyoto/Ceylon & Singapore)", "(Child/Parent)") never
  // splits the name, and an unclosed one at the end is dropped too.
  const clean = filed.replace(/&(?:amp;)+/g, "&").replace(/\([^)]*(?:\)|$)/g, " ");
  for (const raw of clean.split(/\s+-\s*|\s*-\s+|_|\s+–\s+|\||\//)) {
    let seg = raw.replace(/\s+/g, " ").trim();
    let part = false;
    for (let i = 0; i < 3; i++) {
      const was = seg;
      seg = seg.replace(PART, "").replace(ORDINAL, "").replace(WHOLE, "").replace(COMPANY, "").trim();
      if (seg !== was) part = true;
      seg = seg.replace(/[:;.]+$/, "").trim();
    }
    const k = norm(seg);
    const ws = k.split(" ");
    if (!k || /\d/.test(seg) || seg.includes(",") || /[()]/.test(seg) || ONLY_PART.test(seg) || /^NOT AVAILABLE$|^PARENT PROPERTY$/.test(k) || STREET_END.test(k)) continue;
    if (ws.length > 5 || !ws.some((w) => w.length >= 4)) continue;
    if (ws.length === 1 && !(part && k.length >= ONE_WORD_MIN)) continue;
    keep = seg;
  }
  return keep;
}

const lotsIn = (v: unknown) =>
  str(v)
    .split(/[;,]/)
    .map((x) => x.replace(/\D/g, ""))
    .filter((x) => /^[1-5]\d{9}$/.test(x));

/** Benchmarking filings into complexes: one place per name, with its lots, kept when large and in one place. */
export function benchmarkPlaces(rows: Row[]): Place[] {
  type G = { n: string; lots: Set<string>; homes: Map<string, number>; xs: number[]; ys: number[] };
  const by = new Map<string, G>();
  for (const r of rows) {
    const n = complexName(str(r.name));
    if (!n) continue;
    const k = norm(n);
    const g: G = by.get(k) ?? { n, lots: new Set(), homes: new Map(), xs: [], ys: [] };
    by.set(k, g);
    for (const b of lotsIn(r.bbl)) g.lots.add(b);
    // Homes per filing year, summed over the complex's properties: the largest year counts.
    const y = str(r.year);
    g.homes.set(y, (g.homes.get(y) ?? 0) + (Number(r.homes) || 0));
    const x = Number(r.lon);
    const yy = Number(r.lat);
    if (x && yy) {
      g.xs.push(x);
      g.ys.push(yy);
    }
  }
  const out: Place[] = [];
  for (const g of by.values()) {
    const homes = Math.max(0, ...g.homes.values());
    if (homes < COMPLEX_MIN_HOMES || !g.xs.length || !g.lots.size) continue;
    const span = Math.max(Math.max(...g.xs) - Math.min(...g.xs), Math.max(...g.ys) - Math.min(...g.ys));
    if (span > COMPLEX_SPAN) continue;
    const lots = [...g.lots].sort();
    out.push({
      n: titleCase(g.n),
      k: "residential",
      x: round(g.xs.reduce((a, b) => a + b, 0) / g.xs.length),
      y: round(g.ys.reduce((a, b) => a + b, 0) / g.ys.length),
      ...(lots.length === 1 ? { b: lots[0] } : { lots: lots.slice(0, 200) }),
      s: "ll84",
    });
  }
  return out;
}

/** LPC individual landmarks by designated name, on their lot's PLUTO point. */
export function lpcPlaces(rows: Row[], points: Map<string, [number, number]>): Place[] {
  const out: Place[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (!/individual landmark/i.test(str(r.dist))) continue;
    const name = [r.lm, r.build].map((v) => str(v).trim()).find((v) => v && v !== "0");
    const b = str(r.bbl).replace(/\.0+$/, "").trim();
    const p = points.get(b);
    if (!name || !p || generic(name) || seen.has(`${norm(name)}|${b}`)) continue;
    seen.add(`${norm(name)}|${b}`);
    out.push({ n: titleCase(name), k: "landmark", x: round(p[0]), y: round(p[1]), b, s: "lpc" });
  }
  return out;
}

/** Places this close (degrees, about 300 m) with the same name and kind family are one place. */
const NEAR = 0.003;
const family = (k: string) => (k === "park" || k === "recreation" ? "park" : k);

/**
 * One list. The same name on the same lot, or the same name and kind family within NEAR, is one place:
 * the first source wins (manual, LPC, parks, CommonPlace, then benchmarking), keeping any lots, box or lot the others had.
 * Short names attach to the official name.
 */
export function mergePlaces(lpc: Place[], poi: Place[], parks: Place[] = [], extra: Place[] = [], ll84: Place[] = []) {
  const kept: Place[] = [];
  const byName = new Map<string, Place[]>();
  for (const p of [...extra, ...lpc, ...parks, ...poi, ...ll84]) {
    const k = norm(p.n);
    const same = (byName.get(k) ?? []).find(
      (h) =>
        (h.b && p.b && h.b === p.b) ||
        (family(h.k) === family(p.k) && Math.abs(h.x - p.x) < NEAR && Math.abs(h.y - p.y) < NEAR),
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
    byName.set(k, [...(byName.get(k) ?? []), c]);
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
  const d = await Duck.open();
  const binRows = await d.all<{ bin: string; bbl: string }>(
    `SELECT bin::VARCHAR bin, bbl FROM read_parquet(${q(refPath("bin_bbl"))}) WHERE bbl IS NOT NULL`,
  );
  const ptRows = await d.all<{ bbl: string; lat: number; lon: number }>(
    `SELECT bbl, lat, lon FROM read_parquet(${q(refPath("pluto_bbl"))})`,
  );
  d.close();
  const bins = new Map(binRows.filter((r) => /^[1-5]\d{9}$/.test(r.bbl)).map((r) => [binOf(r.bin), r.bbl] as const));
  const points = new Map(ptRows.map((r) => [r.bbl, [r.lon, r.lat] as [number, number]] as const));

  const poi = await pull(PLACE_SOURCES.poi.id, POI_WANT, (c) => `${c.name} IS NOT NULL`);
  const lpc = await pull(PLACE_SOURCES.lpc.id, LPC_WANT, (c) => `${c.bbl} IS NOT NULL`);
  const parks = await pull(
    PLACE_SOURCES.parks.id,
    PARKS_WANT,
    (c) => `${c.name} IS NOT NULL AND ${c.acres} >= ${PARK_MIN_ACRES}`,
  );
  // The two latest filing years: a complex that missed one year's filing still counts.
  const ll84 = await pull(
    PLACE_SOURCES.ll84.id,
    LL84_WANT,
    ll84Where,
  );
  const { places, unmatched } = mergePlaces(
    lpcPlaces(lpc.rows, points),
    poiPlaces(poi.rows, bins),
    parkPlaces(parks.rows),
    EXTRA_PLACES,
    benchmarkPlaces(ll84.rows),
  );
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
    as_of: {
      [PLACE_SOURCES.poi.id]: poi.stamp,
      [PLACE_SOURCES.lpc.id]: lpc.stamp,
      [PLACE_SOURCES.parks.id]: parks.stamp,
      [PLACE_SOURCES.ll84.id]: ll84.stamp,
    },
    sources: PLACE_SOURCES,
    kinds: KINDS,
    fields: {
      n: "name",
      k: "kind",
      x: "longitude",
      y: "latitude",
      b: "its own tax lot",
      lots: "a complex's member lots",
      a: "short names",
      bb: "a park's bounding box [west, south, east, north]",
      s: "poi | lpc | parks | ll84 | manual",
    },
    places,
  };
  const body = JSON.stringify(index);
  const store = openStore();
  const rel = `placenames/${hash8(body)}/index.json`;
  if (!(await store.exists(PUB + rel))) await store.put(PUB + rel, body, "application/json");
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as {
    datasets: Record<string, unknown>;
  };
  const v = await publishDataset(store, {
    dataset: "placenames",
    refreshed_at: new Date().toISOString(),
    source_updated_at: {
      [PLACE_SOURCES.poi.id]: poi.stamp,
      [PLACE_SOURCES.lpc.id]: lpc.stamp,
      [PLACE_SOURCES.parks.id]: parks.stamp,
    },
    watermark: null,
    inputs: {
      [PLACE_SOURCES.poi.id]: `raw/projects/${PLACE_SOURCES.poi.id}`,
      [PLACE_SOURCES.lpc.id]: `raw/projects/${PLACE_SOURCES.lpc.id}`,
    },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: rel },
    headline,
    changes: {
      kind: "publish",
      summary: root.datasets.placenames
        ? "Place names refreshed"
        : `${places.length.toLocaleString("en-US")} place names (landmarks, airports, parks, housing developments) for search`,
    },
  });
  log(`placenames: ${places.length.toLocaleString()} places; ${(body.length / 1e6).toFixed(1)} MB; ${v}`);
}
