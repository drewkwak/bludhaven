// Where New Yorkers born abroad were born: the Census Bureau's American Community Survey table B05006
// (place of birth for the foreign-born population), read from the Census Data API with its labels, so a
// vintage that renames or adds a country needs no code change. Three reads:
//   now      2020–2024 5-year, by 2020 tract, summed to NTAs; boroughs are the five counties.
//   earlier  2015–2019 5-year (no years shared with now), 2010 tracts carried onto 2020 tracts by land share.
//   series   1-year estimates, 2005 on (no standard 2020 1-year). The city is read as a Census place:
//            the Bureau withholds a county's 1-year table when its sample is small (Staten Island most
//            years, the Bronx in some), so a borough can be null where the city is not.
// Counts of people only, never a person. A country's count in a small place is often smaller than its
// margin of error; the set keeps each margin so the app can say "too few to measure" instead of a number.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { config, paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";
import type { Store } from "../publish/store";
import { NYC_COUNTIES, parseTractRelationship } from "./acs";
import {
  closure,
  isLabels,
  isRows,
  linesOf,
  NYC_PLACE,
  parseApi,
  parsePop,
  placeRow,
  rollUp,
  TABLE,
  type EM,
  type Line,
  type PlaceRow,
  type Read,
  type Rows,
} from "./birthplace.table";

export const BIRTH_YEAR = 2024;
export const BIRTH_THEN = 2019;
export const BIRTH_FIRST_1YR = 2005;
async function fetchBody(url: string, name: string): Promise<Uint8Array> {
  let why = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(300_000) }).catch((e: unknown) => new Error(String(e)));
    if (!(res instanceof Error) && res.ok && !res.redirected) return new Uint8Array(await res.arrayBuffer());
    why = res instanceof Error ? res.message : `HTTP ${res.status}`;
    await Bun.sleep(2000 * 2 ** attempt);
  }
  throw new Error(`${name}: ${why}`);
}

/** A Data API answer, cached under raw/ with its hash; an error page is never cached. */
async function cached(dir: string, name: string, url: string): Promise<unknown> {
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${name}`;
  if (!(await Bun.file(file).exists())) {
    const body = await fetchBody(url, name);
    JSON.parse(new TextDecoder().decode(body)) as unknown;
    await Bun.write(file, body);
    await Bun.write(`${file}.sha256`, createHash("sha256").update(body).digest("hex") + "\n");
  }
  return JSON.parse(await Bun.file(file).text()) as unknown;
}

async function rowsAt(dir: string, name: string, url: string): Promise<Rows> {
  const u = await cached(dir, name, url);
  if (!isRows(u)) throw new Error(`${name}: not a Data API table`);
  return u;
}

interface Vintage {
  lines: Line[];
  reads: Map<string, Read>;
  pops: Map<string, EM>;
  input: string;
}

function whereOf(level: "tract" | "county" | "city"): (readonly [string, string])[] {
  const counties = NYC_COUNTIES.map((c) => c.slice(2));
  if (level === "tract") return counties.map((c) => [`tract-${c}`, `for=tract:*&in=state:36%20county:${c}`] as const);
  if (level === "city") return [["city", `for=place:${NYC_PLACE.slice(2)}&in=state:36`]];
  return [["county", `for=county:${counties.join(",")}&in=state:36`]];
}

async function vintage(year: number, survey: "acs5" | "acs1", level: "tract" | "county" | "city"): Promise<Vintage> {
  const key = config.census.apiKey;
  if (key === undefined || key === "") throw new Error("set CENSUS_API_KEY (the Data API refuses keyless calls)");
  const dir = paths.raw("acs", String(year), survey);
  const base = `${config.census.api}/${year}/acs/${survey}`;
  const k = `key=${encodeURIComponent(key)}`;
  const meta = await cached(dir, `${TABLE.toLowerCase()}-labels.json`, `${base}/groups/${TABLE}.json?${k}`);
  if (!isLabels(meta)) throw new Error(`${TABLE} ${year}: no labels`);
  const lines = linesOf(meta.variables);
  if (!lines.some((l) => l.kind === "total") || lines.filter((l) => l.kind === "country").length < 40)
    throw new Error(`${TABLE} ${year}: only ${lines.length} lines read from the labels`);
  const reads = new Map<string, Read>(),
    pops = new Map<string, EM>();
  for (const [name, w] of whereOf(level)) {
    for (const [id, r] of parseApi(
      await rowsAt(dir, `${TABLE.toLowerCase()}-${name}.json`, `${base}?get=group(${TABLE})&${w}&${k}`),
      lines,
    ))
      reads.set(id, r);
    for (const [id, v] of parsePop(
      await rowsAt(dir, `b01003-${name}.json`, `${base}?get=B01003_001E,B01003_001M&${w}&${k}`),
    ))
      pops.set(id, v);
  }
  return { lines, reads, pops, input: dir.replace(paths.raw(), "raw") };
}

type Parents = (id: string) => [string, number][] | undefined;
const wholeCity: Parents = () => [["nyc", 1]];

/** Sum each parent's population the same way as its reads. */
function rollPop(pops: Map<string, EM>, parentOf: Parents): Map<string, EM> {
  const wrap = new Map([...pops].map(([k, v]): [string, Read] => [k, new Map([["pop", v]])]));
  return new Map([...rollUp(wrap, parentOf)].map(([k, r]): [string, EM] => [k, r.get("pop") ?? [null, null]]));
}

/** Rows for every parent, sorted by id. */
function rowsOf(reads: Map<string, Read>, pops: Map<string, EM>, index: Map<string, number>): Record<string, PlaceRow> {
  return Object.fromEntries(
    [...reads.keys()].sort().flatMap((k) => {
      const r = placeRow(reads.get(k), pops.get(k), index);
      return r ? [[k, r]] : [];
    }),
  );
}

/** The index of each country the vintage also has; keys it spells differently fall away (their people stay in its total). */
const sharedIndex = (index: Map<string, number>, v: Vintage) =>
  new Map([...index].filter(([k]) => v.lines.some((l) => l.key === k)));

/** Each 2020 tract's NTA: the NTA polygon holding a point on the tract's surface (as the acs set does). */
async function ntaOfTracts(): Promise<Map<string, string>> {
  const d = await Duck.open();
  await d.spatial();
  const rows = await d.all<{ tract: string; nta: string }>(`
    WITH t AS (SELECT geo_id, ST_PointOnSurface(geom) p FROM ST_Read(${q(paths.work("tiles", "tract-2020.geojsons"))})),
         n AS (SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", "nta-2020.geojsons"))}))
    SELECT t.geo_id tract, any_value(n.geo_id) nta FROM t JOIN n ON ST_Contains(n.geom, t.p) GROUP BY 1`);
  d.close();
  return new Map(rows.map((r) => [r.tract, r.nta]));
}

/** 2010 tract -> its 2020 tracts' NTAs, each with the share of the 2010 tract's land. */
async function ntaOf2010(tractIds: Set<string>, ntaOf: Map<string, string>): Promise<Parents> {
  const dir = paths.raw("census", "rel2020");
  const relFile = `${dir}/tab20_tract20_tract10_natl.txt`;
  if (!(await Bun.file(relFile).exists())) {
    await mkdir(dir, { recursive: true });
    await Bun.write(
      relFile,
      await fetchBody(
        `${config.census.relationships}/rel2020/tract/tab20_tract20_tract10_natl.txt`,
        "tract relationship file",
      ),
    );
  }
  const up = new Map<string, Map<string, number>>();
  for (const [t20, parts] of parseTractRelationship(await Bun.file(relFile).text())) {
    const n = tractIds.has(t20) ? ntaOf.get(t20) : undefined;
    if (n === undefined) continue;
    for (const [t10, w] of parts) {
      const m = up.get(t10) ?? new Map<string, number>();
      up.set(t10, m);
      m.set(n, (m.get(n) ?? 0) + w);
    }
  }
  return (id) => {
    const m = up.get(id);
    return m ? [...m] : undefined;
  };
}

/** The 2015–2019 vintage on today's neighborhoods, boroughs and city; undefined when it can't be read. */
async function readEarlier(index: Map<string, number>, tractIds: Set<string>, ntaOf: Map<string, string>) {
  try {
    const t = await vintage(BIRTH_THEN, "acs5", "tract");
    const tc = await vintage(BIRTH_THEN, "acs5", "county");
    const up = await ntaOf2010(tractIds, ntaOf);
    const idx = sharedIndex(index, t);
    const tn = rollUp(t.reads, up);
    log(`birthplace: ${BIRTH_THEN} 5-year on ${tn.size} NTAs`);
    return {
      set: {
        vintage: `${BIRTH_THEN} 5-year`,
        years: `${BIRTH_THEN - 4}–${BIRTH_THEN}`,
        nta: rowsOf(tn, rollPop(t.pops, up), idx),
        borough: rowsOf(tc.reads, tc.pops, idx),
        city: { nyc: placeRow(rollUp(tc.reads, wholeCity).get("nyc"), rollPop(tc.pops, wholeCity).get("nyc"), idx) },
      },
      input: t.input,
    };
  } catch (e) {
    log(`birthplace: no ${BIRTH_THEN} vintage (${String(e)}); publishing without change`);
    return undefined;
  }
}

/** Year by year for the city (as a place) and the boroughs (null where withheld). */
async function readSeries(index: Map<string, number>) {
  const out: { year: number; borough: Record<string, PlaceRow>; city: PlaceRow }[] = [];
  for (let y = BIRTH_FIRST_1YR; y <= BIRTH_YEAR; y++) {
    if (y === 2020) continue;
    try {
      const v = await vintage(y, "acs1", "county");
      const cv = await vintage(y, "acs1", "city");
      const idx = sharedIndex(index, cv);
      const city = placeRow(cv.reads.get(NYC_PLACE), cv.pops.get(NYC_PLACE), idx);
      if (city?.fb[0] == null) throw new Error("no city total");
      out.push({ year: y, borough: rowsOf(v.reads, v.pops, idx), city });
    } catch (e) {
      log(`birthplace: no ${y} 1-year (${String(e)})`);
    }
  }
  return out;
}

/** The countries most New Yorkers were born in first, remainders last; stops a build whose lines don't add up. */
function countriesOf(now: Vintage, cityNow: Read) {
  const gap = closure(cityNow, now.lines);
  if (gap > 0.002)
    throw new Error(
      `${TABLE}: countries and remainders miss the city's total by ${(gap * 100).toFixed(2)}%; a region read as a country?`,
    );
  const fb = cityNow.get("total")?.[0] ?? 0;
  if (fb < 2_500_000 || fb > 3_700_000)
    throw new Error(`${TABLE}: ${fb} New Yorkers born abroad is outside 2.5M–3.7M; wrong table?`);
  const byKey = new Map<string, Line>();
  for (const l of now.lines) if (l.kind !== "total" && !byKey.has(l.key)) byKey.set(l.key, l);
  const list = [...byKey.values()]
    .map((l) => ({
      key: l.key,
      name: l.name,
      region: l.region,
      other: l.kind === "other",
      n: cityNow.get(l.key)?.[0] ?? 0,
    }))
    .sort((a, b) => Number(a.other) - Number(b.other) || b.n - a.n);
  return { fb, list };
}

async function tractIdsOf(store: Store): Promise<Set<string>> {
  const J = (b: Uint8Array | undefined): unknown => JSON.parse(new TextDecoder().decode(b));
  const root = decodeRoot(J(await store.get(PUB + "manifest.json")));
  const geoRef = root.datasets.geo;
  if (!geoRef) throw new Error("no geo dataset");
  const ids = decodeDataset(J(await store.get(PUB + geoRef.manifest))).ids?.["tract-2020"];
  const list = ids === undefined ? undefined : J(await store.get(PUB + ids));
  if (!Array.isArray(list)) throw new Error("no 2020 tract ids");
  return new Set(list.filter((x): x is string => typeof x === "string"));
}

export async function buildBirthplace() {
  const store = openStore();
  const tractIds = await tractIdsOf(store);
  const now = await vintage(BIRTH_YEAR, "acs5", "tract");
  const nowCounty = await vintage(BIRTH_YEAR, "acs5", "county");
  const ntaOf = await ntaOfTracts();
  const toNta: Parents = (id) => {
    const n = tractIds.has(id) ? ntaOf.get(id) : undefined;
    return n === undefined ? undefined : [[n, 1]];
  };
  const cityNow = rollUp(nowCounty.reads, wholeCity).get("nyc") ?? new Map<string, EM>();
  const { fb, list: countries } = countriesOf(now, cityNow);
  const index = new Map(countries.map((c, i) => [c.key, i]));
  const cityPop = rollPop(nowCounty.pops, wholeCity).get("nyc");
  const earlier = await readEarlier(index, tractIds, ntaOf);
  const series = await readSeries(index);
  const set = {
    name: `American Community Survey ${BIRTH_YEAR - 4}–${BIRTH_YEAR} 5-year estimates, ${TABLE}`,
    vintage: `${BIRTH_YEAR} 5-year`,
    years: `${BIRTH_YEAR - 4}–${BIRTH_YEAR}`,
    /** Every row's numbers are [estimate, 90% margin of error]; a country's index is its place in this list. */
    countries: countries.map(({ key, name, region, other }) => ({ key, name, region, ...(other ? { other } : {}) })),
    nta: rowsOf(rollUp(now.reads, toNta), rollPop(now.pops, toNta), index),
    borough: rowsOf(nowCounty.reads, nowCounty.pops, index),
    city: { nyc: placeRow(cityNow, cityPop, index) },
    ...(earlier ? { earlier: earlier.set } : {}),
    series,
  };
  const setRel = await putHashed(store, "sets", "birthplace", "json", JSON.stringify(set));
  const named = countries.filter((c) => !c.other);
  log(
    `birthplace: ${fb.toLocaleString("en-US")} New Yorkers born abroad, ${countries.length} countries and remainders, ${Object.keys(set.nta).length} NTAs, ${series.length} 1-year vintages`,
  );
  log(
    `birthplace: top ten ${named
      .slice(0, 10)
      .map((c) => `${c.name} ${c.n.toLocaleString("en-US")}`)
      .join(", ")}`,
  );
  const v = await publishDataset(store, {
    dataset: "birthplace",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { birthplace: set.vintage },
    watermark: null,
    inputs: { now: now.input, counties: nowCounty.input, ...(earlier ? { earlier: earlier.input } : {}) },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: setRel },
    headline: {
      vintage: set.vintage,
      foreign_born: fb,
      population: cityPop?.[0] ?? null,
      countries: named.length,
      ntas: Object.keys(set.nta).length,
    },
    changes: {
      kind: "publish",
      summary: `Where New Yorkers born abroad were born (ACS ${set.vintage}), by neighborhood`,
    },
  });
  log(`birthplace: ${v}`);
}
