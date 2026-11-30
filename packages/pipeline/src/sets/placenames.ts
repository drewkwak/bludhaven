// bun pipeline sets:placenames. Names people call places by, so a question like "near Grand Central",
// "Stuy Town" or "JFK" lands on the right lot or point. Three sources, one list:
//   - CommonPlace (DoITT's points of interest): every named place with a point, its building's BIN
//     and, for a complex (an airport, a housing development), the lots of its member buildings;
//   - LPC's individual landmarks, by their designated name, on their lot;
//   - a short list of everyday short names (JFK, Stuy Town), each tied to an official name above.
//
// One file, index.json: { v, as_of, kinds, places: [{ n, k, x, y, b?, lots?, a?, s }] }. Read lazily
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
} as const;

const POI_WANT: Want = {
  name: ["feature_name", "name"],
  type: ["facility_type"],
  saf: ["saftype"],
  bin: ["bin"],
  complex: ["complexid"],
  geom: ["the_geom"],
};
const LPC_WANT: Want = { bbl: ["bbl"], lm: ["lm_new", "lm_orig"], build: ["build_nme"], dist: ["hist_dist"] };

/** CommonPlace facility_type codes whose meaning is clear from their rows; others read as "place". */
export const KINDS: Record<string, string> = {
  "1": "residential",
  "2": "school",
  "4": "park",
  "6": "transportation",
  "7": "business",
  "8": "government",
  "13": "landmark",
  lpc: "landmark",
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
  "PENNSYLVANIA STATION": ["Penn Station"],
  "MADISON SQUARE GARDEN": ["MSG", "The Garden"],
  "METROPOLITAN MUSEUM OF ART": ["The Met", "Met Museum"],
  "WORLD TRADE CENTER": ["WTC"],
  "ONE WORLD TRADE CENTER": ["Freedom Tower", "1 WTC"],
};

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
  /** Source: poi or lpc. */
  s: "poi" | "lpc";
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
  for (const r of rows) {
    const name = str(r.name).trim();
    const p = point(r.geom);
    if (!name || !p || str(r.saf).trim().toUpperCase() === "X") continue;
    const b = bins.get(binOf(r.bin));
    const cx = str(r.complex).trim();
    const lots = cx && str(r.saf).trim().toUpperCase() === "G" ? [...(members.get(cx) ?? [])].sort() : [];
    out.push({
      n: titleCase(name),
      k: KINDS[str(r.type).trim()] ?? "place",
      x: round(p[0]),
      y: round(p[1]),
      ...(b ? { b } : {}),
      ...(lots.length > 1 || (lots.length === 1 && lots[0] !== b) ? { lots: lots.slice(0, 200) } : {}),
      s: "poi",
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
    if (!name || !p || seen.has(`${norm(name)}|${b}`)) continue;
    seen.add(`${norm(name)}|${b}`);
    out.push({ n: titleCase(name), k: "landmark", x: round(p[0]), y: round(p[1]), b, s: "lpc" });
  }
  return out;
}

/** One list: an LPC landmark and a point of interest with the same name on the same lot are one place (LPC's name). Aliases attach. */
export function mergePlaces(lpc: Place[], poi: Place[]) {
  const key = (p: Place) => `${norm(p.n)}|${p.b ?? `${p.x},${p.y}`}`;
  const byKey = new Map<string, Place>();
  for (const p of [...lpc, ...poi]) {
    const k = key(p);
    const had = byKey.get(k);
    if (!had) byKey.set(k, { ...p });
    else if (p.lots && !had.lots) had.lots = p.lots;
  }
  const places = [...byKey.values()].sort((a, b) => a.n.localeCompare(b.n) || a.x - b.x);
  const unmatched: string[] = [];
  for (const [official, short] of Object.entries(ALIASES)) {
    const hits = places.filter((p) => norm(p.n) === official);
    if (!hits.length) unmatched.push(official);
    for (const h of hits) h.a = short;
  }
  return { places, unmatched };
}

export const PLACE_EXPECT: Expectations = {
  places: { range: [10_000, 30_000], why: "CommonPlace lists about 15,000 named places outside complex members" },
  landmarks: { range: [900, 2_500], why: "LPC has designated about 1,450 individual landmarks" },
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
  const { places, unmatched } = mergePlaces(lpcPlaces(lpc.rows, points), poiPlaces(poi.rows, bins));
  if (unmatched.length) log(`placenames: short names with no official name this build: ${unmatched.join(", ")}`);
  const headline = {
    places: places.length,
    landmarks: places.filter((p) => p.s === "lpc").length,
    with_lot: places.filter((p) => p.b).length,
    complexes: places.filter((p) => p.lots).length,
    aliased: places.filter((p) => p.a).length,
  };
  log(`placenames: headline ${JSON.stringify(headline)}`);
  assertExpected("placenames", headline, PLACE_EXPECT, opts.accept);

  const index = {
    v: 1,
    as_of: { [PLACE_SOURCES.poi.id]: poi.stamp, [PLACE_SOURCES.lpc.id]: lpc.stamp },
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
      s: "poi | lpc",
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
    source_updated_at: { [PLACE_SOURCES.poi.id]: poi.stamp, [PLACE_SOURCES.lpc.id]: lpc.stamp },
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
