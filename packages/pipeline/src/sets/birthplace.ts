// Where New Yorkers born abroad were born: the Census Bureau's American Community Survey table B05006
// (place of birth for the foreign-born population), read from the Census Data API with its labels, so a
// vintage that renames or adds a country needs no code change. Three reads:
//   now    2020–2024 5-year, by 2020 tract, summed to NTAs; boroughs are the five counties.
//   then   2015–2019 5-year (no years shared with now), 2010 tracts carried onto 2020 tracts by land share.
//   years  1-year estimates for the five counties, 2005 on (the Bureau published no standard 2020 1-year).
// Counts of people only, never a person. A country's count in a small place is often smaller than its
// margin of error; the set keeps each margin so the app can say "too few to measure" instead of a number.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";
import { NYC_COUNTIES, parseTractRelationship } from "./acs";

export const BIRTH_YEAR = 2024;
export const BIRTH_THEN = 2019;
export const BIRTH_FIRST_1YR = 2005;
export const TABLE = "B05006";

/** Continents and parts of the world as B05006 names them: never a country. */
const REGION_RE =
  /^(Europe|Asia|Africa|Oceania|Americas|Latin America|Northern America|Caribbean|Central America|South America|(Northern|Western|Southern|Eastern|Middle|South Central|South Eastern|Central) (Europe|Asia|Africa)|Australia and New Zealand Subregion|Melanesia|Micronesia|Polynesia)$/i;
/** Countries read as their parts. */
const SPLIT_RE = /^China$/;
/** A remainder line ("Other Caribbean", "Other Eastern Asia, n.e.c."): people the table names no country for. */
const OTHER_RE = /^Other\b|\bn\.e\.c\.?/i;

/** "Estimate!!Total:!!Asia:!!Eastern Asia:!!China:" -> ["Asia", "Eastern Asia", "China"]; null for the total. */
export function pathOf(label: string): string[] | null {
  const parts = label.split("!!").map((p) => p.replace(/:$/, "").trim());
  const t = parts.findIndex((p) => /^Total$/i.test(p));
  if (t < 0) return null;
  return parts.slice(t + 1);
}

/** "Korea" -> "korea", "Bosnia and Herzegovina" -> "bosnia-and-herzegovina"; brackets dropped. */
export const countryKey = (name: string) =>
  name.replace(/\([^)]*\)/g, "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** "United Kingdom (inc. Crown Dependencies)" -> "United Kingdom". */
const cleanName = (name: string) => name.replace(/\s*\([^)]*\)/g, "").replace(/^China, excluding Hong Kong and Taiwan$/, "China").trim();

export interface Line {
  /** The variable's line number, "001". */
  line: string;
  /** "total", a country, or a remainder of a region. */
  kind: "total" | "country" | "other";
  key: string;
  name: string;
  /** The continent, or "Latin America" / "Northern America" for the Americas. */
  region: string;
}

/**
 * Which lines of the table to read: the total, each country's own line (not its parts: China, not
 * Hong Kong), and each region's remainder. Read together they add up to the total.
 * `labels` is the Data API's groups/B05006.json `variables`.
 */
export function linesOf(labels: Record<string, { label: string }>): Line[] {
  const out: Line[] = [];
  const re = new RegExp(`^${TABLE}_(\\d{3})E$`);
  // A split country's own line, when the table also has its parts.
  const splits = new Set(
    Object.entries(labels).flatMap(([v, { label }]) => {
      const m = re.exec(v), p = m ? pathOf(label) : null;
      const i = p ? p.findIndex((x) => !REGION_RE.test(x)) : -1;
      if (!m || !p || i < 0 || i !== p.length - 1 || !SPLIT_RE.test(cleanName(p[i]!))) return [];
      const has = Object.values(labels).some((x) => { const q = pathOf(x.label); return !!q && q.length === p.length + 1 && q[i] === p[i]; });
      return has ? [m[1]!] : [];
    }),
  );
  for (const [v, { label }] of Object.entries(labels)) {
    const m = re.exec(v);
    if (!m) continue;
    const p = pathOf(label);
    if (!p) continue;
    if (!p.length) {
      out.push({ line: m[1]!, kind: "total", key: "total", name: "Total", region: "" });
      continue;
    }
    let i = p.findIndex((x) => !REGION_RE.test(x));
    // China is read as its three parts (China excluding Hong Kong and Taiwan, Hong Kong, Taiwan),
    // which New Yorkers name apart; every other country whole.
    if (i >= 0 && SPLIT_RE.test(cleanName(p[i]!)) && p.length > i + 1) i += 1;
    // A region's own line (Asia, Eastern Asia), or a country's part (England under the UK): not read.
    if (i < 0 || i !== p.length - 1 || (SPLIT_RE.test(cleanName(p[i]!)) && splits.has(m[1]!))) continue;
    const region = p[0] === "Americas" ? (p[1] ?? "Americas") : p[0]!;
    const name = cleanName(p[i]!);
    if (OTHER_RE.test(name)) out.push({ line: m[1]!, kind: "other", key: `other-${countryKey(p[i - 1] ?? region)}`, name, region });
    else out.push({ line: m[1]!, kind: "country", key: countryKey(name), name, region });
  }
  return out.sort((a, b) => a.line.localeCompare(b.line));
}

/** Estimate and margin; null where the Bureau publishes an annotation (negative sentinel) instead. */
export type EM = [number | null, number | null];
const num = (s: unknown) => {
  if (s === null || s === undefined || s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/** One geography's read of the table: each line's [E, M], keyed like Line.key. */
export type Read = Map<string, EM>;

/**
 * A Data API answer (header row, then rows) to geo id -> line key -> [E, M]. The geo id is the
 * 11-digit tract GEOID, the 5-digit county FIPS, or the 7-digit place GEOID (3651000, the city).
 */
export function parseApi(json: unknown[][], lines: Line[]): Map<string, Read> {
  const [head, ...rows] = json as string[][];
  const at = (n: string) => head!.indexOf(n);
  const st = at("state"), co = at("county"), tr = at("tract"), pl = at("place");
  if (st < 0 || (co < 0 && pl < 0)) throw new Error(`${TABLE}: no state, county or place column`);
  const cols = lines.map((l) => [l.key, at(`${TABLE}_${l.line}E`), at(`${TABLE}_${l.line}M`)] as const);
  const miss = cols.find(([, e]) => e < 0);
  if (miss) throw new Error(`${TABLE}: no column for ${miss[0]}`);
  const out = new Map<string, Read>();
  for (const r of rows) {
    const id = pl >= 0 ? `${r[st]}${r[pl]}` : tr >= 0 ? `${r[st]}${r[co]}${r[tr]}` : `${r[st]}${r[co]}`;
    const read: Read = new Map();
    for (const [k, e, mm] of cols) {
      const prev = read.get(k);
      const v: EM = [num(r[e]), mm >= 0 ? num(r[mm]) : null];
      // Two remainder lines can share a key across vintages; they add.
      read.set(k, prev ? addEM([prev, v]) : v);
    }
    out.set(id, read);
  }
  return out;
}

/** Sum estimates; the margin is the root of the summed squares (the Bureau's approximation). */
export function addEM(parts: EM[]): EM {
  const e = parts.reduce<number | null>((a, p) => (a === null || p[0] === null ? null : a + p[0]), 0);
  const m = parts.some((p) => p[1] === null) ? null : Math.round(Math.sqrt(parts.reduce((a, p) => a + p[1]! ** 2, 0)));
  return [e, m];
}

/** Sum reads into parents (tracts into NTAs, counties into the city), each weighted (a share of a tract). */
export function rollUp(rows: Map<string, Read>, parentOf: (id: string) => [string, number][] | undefined): Map<string, Read> {
  const acc = new Map<string, Map<string, { e: number; m2: number; nullE: boolean; nullM: boolean }>>();
  for (const [id, read] of rows) {
    for (const [p, w] of parentOf(id) ?? []) {
      const a = acc.get(p) ?? acc.set(p, new Map()).get(p)!;
      for (const [k, [e, m]] of read) {
        const x = a.get(k) ?? { e: 0, m2: 0, nullE: false, nullM: false };
        if (e === null) x.nullE = true;
        else x.e += e * w;
        if (m === null) x.nullM = true;
        else x.m2 += (m * w) ** 2;
        a.set(k, x);
      }
    }
  }
  const out = new Map<string, Read>();
  for (const [p, a] of acc)
    out.set(p, new Map([...a].map(([k, x]) => [k, [x.nullE ? null : Math.round(x.e), x.nullM ? null : Math.round(Math.sqrt(x.m2))] as EM])));
  return out;
}

/** How far the countries and remainders fall short of (or over) the total, as a share of it. */
export function closure(read: Read, lines: Line[]): number {
  const total = read.get("total")?.[0] ?? 0;
  if (!(total > 0)) return 0;
  const parts = [...new Set(lines.filter((l) => l.kind !== "total").map((l) => l.key))].reduce((a, k) => a + (read.get(k)?.[0] ?? 0), 0);
  return Math.abs(parts - total) / total;
}

/** A place in the set file: population and foreign-born [E, M], and each country with anyone: index -> [E, M]. */
export interface PlaceRow {
  pop: EM;
  fb: EM;
  c: Record<string, EM>;
}
/** The earlier vintage, estimates only beside their margins, carried onto today's places. */
export type ThenRow = PlaceRow;

function placeRow(read: Read | undefined, pop: EM | undefined, index: Map<string, number>): PlaceRow | undefined {
  if (!read) return undefined;
  const c: Record<string, EM> = {};
  for (const [k, v] of read) {
    const i = index.get(k);
    if (i !== undefined && v[0] !== null && v[0] > 0) c[i] = v;
  }
  return { pop: pop ?? [null, null], fb: read.get("total") ?? [null, null], c };
}

async function cached(dir: string, name: string, url: string) {
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${name}`;
  if (!(await Bun.file(file).exists())) {
    let res: Response | Error = new Error("not tried");
    for (let attempt = 0; attempt < 4; attempt++) {
      res = await fetch(url, { signal: AbortSignal.timeout(300_000) }).catch((e) => e as Error);
      if (!(res instanceof Error) && res.ok && !res.redirected) break;
      await Bun.sleep(2000 * 2 ** attempt);
    }
    if (res instanceof Error || !res.ok || res.redirected) throw new Error(`${name}: ${res instanceof Error ? res.message : `HTTP ${res.status}`}`);
    const body = new Uint8Array(await res.arrayBuffer());
    JSON.parse(new TextDecoder().decode(body)); // never cache an error page
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  return Bun.file(file).json();
}

/** Population (B01003) per geography from a Data API answer. */
function parsePop(json: string[][]): Map<string, EM> {
  const [head, ...rows] = json;
  const e = head!.indexOf("B01003_001E"), m = head!.indexOf("B01003_001M");
  const st = head!.indexOf("state"), co = head!.indexOf("county"), tr = head!.indexOf("tract"), pl = head!.indexOf("place");
  return new Map(rows.map((r) => [pl >= 0 ? `${r[st]}${r[pl]}` : tr >= 0 ? `${r[st]}${r[co]}${r[tr]}` : `${r[st]}${r[co]}`, [num(r[e]), m >= 0 ? num(r[m]) : null] as EM]));
}

/** The city as a Census place: its 1-year estimates are published whole where a small county's are withheld. */
export const NYC_PLACE = "3651000";

async function vintage(year: number, survey: "acs5" | "acs1", level: "tract" | "county" | "city") {
  const key = config.census.apiKey;
  if (!key) throw new Error("set CENSUS_API_KEY (the Data API refuses keyless calls)");
  const dir = paths.raw("acs", String(year), survey);
  const base = `${config.census.api}/${year}/acs/${survey}`;
  const k = `key=${encodeURIComponent(key)}`;
  const meta = (await cached(dir, `${TABLE.toLowerCase()}-labels.json`, `${base}/groups/${TABLE}.json?${k}`)) as { variables: Record<string, { label: string }> };
  const lines = linesOf(meta.variables);
  if (!lines.some((l) => l.kind === "total") || lines.filter((l) => l.kind === "country").length < 40) throw new Error(`${TABLE} ${year}: only ${lines.length} lines read from the labels`);
  const reads = new Map<string, Read>();
  const pops = new Map<string, EM>();
  const counties = NYC_COUNTIES.map((c) => c.slice(2));
  const where =
    level === "tract" ? counties.map((c) => [`tract-${c}`, `for=tract:*&in=state:36%20county:${c}`] as const)
    : level === "city" ? [["city", `for=place:${NYC_PLACE.slice(2)}&in=state:36`] as const]
    : [["county", `for=county:${counties.join(",")}&in=state:36`] as const];
  for (const [name, w] of where) {
    const t = await cached(dir, `${TABLE.toLowerCase()}-${name}.json`, `${base}?get=group(${TABLE})&${w}&${k}`);
    for (const [id, r] of parseApi(t as unknown[][], lines)) reads.set(id, r);
    const p = await cached(dir, `b01003-${name}.json`, `${base}?get=B01003_001E,B01003_001M&${w}&${k}`);
    for (const [id, v] of parsePop(p as string[][])) pops.set(id, v);
  }
  return { lines, reads, pops, input: dir.replace(paths.raw(), "raw") };
}

/** Sum each parent's population the same way as its reads. */
function rollPop(pops: Map<string, EM>, parentOf: (id: string) => [string, number][] | undefined) {
  const wrap = new Map([...pops].map(([k, v]) => [k, new Map([["pop", v]]) as Read]));
  return new Map([...rollUp(wrap, parentOf)].map(([k, r]) => [k, r.get("pop")!]));
}

export async function buildBirthplace() {
  const store = openStore();
  const J = (b: Uint8Array | undefined) => JSON.parse(new TextDecoder().decode(b));
  const root = J(await store.get(PUB + "manifest.json"));
  const geo = J(await store.get(PUB + root.datasets.geo.manifest));
  const tractIds = new Set(J(await store.get(PUB + geo.ids["tract-2020"])) as string[]);

  const now = await vintage(BIRTH_YEAR, "acs5", "tract");
  const nowCounty = await vintage(BIRTH_YEAR, "acs5", "county");

  // Each tract's NTA: the NTA polygon holding a point on the tract's surface (as the acs set does).
  const d = await Duck.open();
  await d.spatial();
  const nta = await d.all<{ tract: string; nta: string }>(`
    WITH t AS (SELECT geo_id, ST_PointOnSurface(geom) p FROM ST_Read(${q(paths.work("tiles", "tract-2020.geojsons"))})),
         n AS (SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))}))
    SELECT t.geo_id tract, any_value(n.geo_id) nta FROM t JOIN n ON ST_Contains(n.geom, t.p) GROUP BY 1`);
  d.close();
  const ntaOf = new Map(nta.map((r) => [r.tract, r.nta]));
  const toNta = (id: string): [string, number][] | undefined => (tractIds.has(id) && ntaOf.has(id) ? [[ntaOf.get(id)!, 1]] : undefined);

  // Countries, most New Yorkers first; remainders last.
  const cityNow = rollUp(nowCounty.reads, () => [["nyc", 1]]).get("nyc")!;
  const gap = closure(cityNow, now.lines);
  if (gap > 0.002) throw new Error(`${TABLE}: countries and remainders miss the city's total by ${(gap * 100).toFixed(2)}%; a region read as a country?`);
  const fbCity = cityNow.get("total")![0]!;
  if (fbCity < 2_500_000 || fbCity > 3_700_000) throw new Error(`${TABLE}: ${fbCity} New Yorkers born abroad is outside 2.5M–3.7M; wrong table?`);
  const byKey = new Map<string, Line>();
  for (const l of now.lines) if (l.kind !== "total" && !byKey.has(l.key)) byKey.set(l.key, l);
  const countries = [...byKey.values()]
    .map((l) => ({ key: l.key, name: l.name, region: l.region, other: l.kind === "other" ? true : undefined, n: cityNow.get(l.key)?.[0] ?? 0 }))
    .sort((a, b) => Number(!!a.other) - Number(!!b.other) || b.n - a.n);
  const index = new Map(countries.map((c, i) => [c.key, i]));

  const ntaReads = rollUp(now.reads, toNta);
  const ntaPops = rollPop(now.pops, toNta);
  const rows = (reads: Map<string, Read>, pops: Map<string, EM>) =>
    Object.fromEntries([...reads.keys()].sort().flatMap((k) => { const r = placeRow(reads.get(k), pops.get(k), index); return r ? [[k, r]] : []; }));
  const cityPop = rollPop(nowCounty.pops, () => [["nyc", 1]]);

  // The earlier vintage on today's places: 2010 tracts carried onto 2020 tracts by land share.
  let then: Record<string, unknown> | undefined;
  const thenInputs: Record<string, string> = {};
  try {
    const t = await vintage(BIRTH_THEN, "acs5", "tract");
    const tc = await vintage(BIRTH_THEN, "acs5", "county");
    const relFile = `${paths.raw("census", "rel2020")}/tab20_tract20_tract10_natl.txt`;
    if (!(await Bun.file(relFile).exists())) {
      await mkdir(paths.raw("census", "rel2020"), { recursive: true });
      const res = await fetch(`${config.census.relationships}/rel2020/tract/tab20_tract20_tract10_natl.txt`, { signal: AbortSignal.timeout(300_000) });
      if (!res.ok) throw new Error(`tract relationship file: HTTP ${res.status}`);
      await Bun.write(relFile, await res.arrayBuffer());
    }
    const rel = parseTractRelationship(await Bun.file(relFile).text());
    // 2010 tract -> its 2020 tracts' NTAs, each with the share of the 2010 tract's land.
    const up = new Map<string, Map<string, number>>();
    for (const [t20, parts] of rel) {
      const n = tractIds.has(t20) ? ntaOf.get(t20) : undefined;
      if (!n) continue;
      for (const [t10, w] of parts) {
        const m = up.get(t10) ?? up.set(t10, new Map()).get(t10)!;
        m.set(n, (m.get(n) ?? 0) + w);
      }
    }
    const toNta10 = (id: string) => (up.has(id) ? [...up.get(id)!] : undefined);
    // Keys the earlier vintage spells differently fall away; their people stay in its total.
    const thenIndex = new Map([...index].filter(([k]) => t.lines.some((l) => l.key === k)));
    const tn = rollUp(t.reads, toNta10);
    const tnPop = rollPop(t.pops, toNta10);
    then = {
      vintage: `${BIRTH_THEN} 5-year`,
      years: `${BIRTH_THEN - 4}–${BIRTH_THEN}`,
      nta: Object.fromEntries([...tn.keys()].sort().flatMap((k) => { const r = placeRow(tn.get(k), tnPop.get(k), thenIndex); return r ? [[k, r]] : []; })),
      borough: rows(tc.reads, tc.pops),
      city: { nyc: placeRow(rollUp(tc.reads, () => [["nyc", 1]]).get("nyc"), rollPop(tc.pops, () => [["nyc", 1]]).get("nyc"), thenIndex) },
    };
    thenInputs.then = t.input;
    log(`birthplace: ${BIRTH_THEN} 5-year on ${tn.size} NTAs`);
  } catch (e) {
    log(`birthplace: no ${BIRTH_THEN} vintage (${(e as Error).message}); publishing without change`);
  }

  // Year by year for the city and boroughs (1-year estimates). The Bureau withholds a 1-year table for
  // a county whose sample is too small (Staten Island most years, the Bronx in some), so the city is
  // read as a place, whole, and a withheld borough is null.
  const series: { year: number; borough: Record<string, PlaceRow>; city: PlaceRow }[] = [];
  for (let y = BIRTH_FIRST_1YR; y <= BIRTH_YEAR; y++) {
    if (y === 2020) continue;
    try {
      const v = await vintage(y, "acs1", "county");
      const cv = await vintage(y, "acs1", "city");
      const yIndex = new Map([...index].filter(([k]) => v.lines.some((l) => l.key === k)));
      const city = placeRow(cv.reads.get(NYC_PLACE), cv.pops.get(NYC_PLACE), yIndex);
      if (!city || city.fb[0] == null) throw new Error("no city total");
      const borough = Object.fromEntries([...v.reads].flatMap(([k, r]) => { const row = placeRow(r, v.pops.get(k), yIndex); return row ? [[k, row]] : []; }));
      series.push({ year: y, borough, city });
    } catch (e) {
      log(`birthplace: no ${y} 1-year (${(e as Error).message})`);
    }
  }

  const set = {
    name: `American Community Survey ${BIRTH_YEAR - 4}–${BIRTH_YEAR} 5-year estimates, ${TABLE}`,
    vintage: `${BIRTH_YEAR} 5-year`,
    years: `${BIRTH_YEAR - 4}–${BIRTH_YEAR}`,
    /** Every row's numbers are [estimate, 90% margin of error]; a country's index is its place in this list. */
    countries: countries.map(({ n: _n, ...c }) => c),
    nta: rows(ntaReads, ntaPops),
    borough: rows(nowCounty.reads, nowCounty.pops),
    city: { nyc: placeRow(cityNow, cityPop.get("nyc"), index)! },
    ...(then ? { then } : {}),
    series,
  };
  const setRel = await putHashed(store, "sets", "birthplace", "json", JSON.stringify(set));
  const top = countries.filter((c) => !c.other).slice(0, 10).map((c) => `${c.name} ${c.n.toLocaleString("en-US")}`);
  log(`birthplace: ${fbCity.toLocaleString("en-US")} New Yorkers born abroad, ${countries.length} countries and remainders, ${Object.keys(set.nta).length} NTAs, ${series.length} 1-year vintages (${series[0]?.year}–${series.at(-1)?.year})`);
  log(`birthplace: top ten ${top.join(", ")}`);
  const v = await publishDataset(store, {
    dataset: "birthplace",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { birthplace: set.vintage },
    watermark: null,
    inputs: { now: now.input, counties: nowCounty.input, ...thenInputs },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: setRel },
    headline: { vintage: set.vintage, foreign_born: fbCity, population: cityPop.get("nyc")?.[0] ?? null, countries: countries.filter((c) => !c.other).length, ntas: Object.keys(set.nta).length },
    changes: { kind: "publish", summary: root.datasets.birthplace ? `Birthplace ${set.vintage} refreshed` : `Where New Yorkers born abroad were born (ACS ${set.vintage}), by neighborhood` },
  });
  log(`birthplace: ${v}`);
}
