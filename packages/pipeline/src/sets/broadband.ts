// Home internet on each block, as providers report it to the FCC (the National Broadband Map's
// fixed availability data): who offers service, by what technology (fiber, cable, fixed wireless,
// DSL), and the fastest download and upload speeds they advertise there.
//
// The FCC's public files name each location by an id from its licensed location fabric, never by
// address or point, so the finest geography we can join on is the 2020 census block (usually one
// city block in New York). A lot gets its census block from PLUTO (bctcb2020). The page therefore
// says "on this block", with the share of the block's locations each provider reports serving, and
// never claims a given building is wired.
//
// One small file per tax block: { v, as_of, cb: { geoid: Offer[] }, lots: { bbl: geoid } }. An Offer
// is [brand, technology code, max down Mbps, max up Mbps, percent of the block's locations]. The
// same shape can feed other reports (it is keyed by census block, not by our lots).
//
// Getting the files: the FCC's public data API needs a free account's username and API token
// (broadbandmap.fcc.gov, "Manage API Access"), set as FCC_BDC_USERNAME and FCC_BDC_TOKEN. Without
// them, `--from <dir>` reads New York's fixed availability files (zip or csv) downloaded by hand from
// the map's Data Download page.
import { mkdir, readdir } from "node:fs/promises";
import { blockOf } from "@bludhaven/schema/building";
import { paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, PUB } from "../publish/publish";
import { assertExpected, type Expectations } from "../quality/expect";
import { contentHash } from "./lotfacts";
import { pull, str } from "./projects";

const API = process.env.FCC_BDC_API ?? "https://broadbandmap.fcc.gov/api/public/map";
/** PLUTO (MapPLUTO's table on NYC Open Data). */
export const PLUTO_ID = "64uk-42ks";
/** New York State's FIPS code, and the five boroughs' county codes. */
const STATE = "36";
export const COUNTY: Record<string, string> = { "1": "061", "2": "005", "3": "047", "4": "081", "5": "085" };

/** The FCC's technology codes, as a renter says them. Satellite (60, 61) is offered almost everywhere and is left out of offers. */
export const TECH: Record<number, string> = {
  10: "DSL",
  40: "cable",
  50: "fiber",
  70: "fixed wireless",
  71: "fixed wireless",
  72: "fixed wireless",
  0: "other",
};
export const SATELLITE = [60, 61];

export type Offer = [brand: string, tech: number, down: number, up: number, pct: number];

/** PLUTO's bctcb2020 ("10001001000": borough, 6-digit tract, 4-digit block) as a 15-digit 2020 block GEOID. */
export function blockGeoid(bctcb: unknown): string | null {
  const s = str(bctcb).replace(/\.0+$/, "").trim();
  if (!/^[1-5]\d{10}$/.test(s)) return null;
  return STATE + COUNTY[s[0]!]! + s.slice(1);
}

/** "J25" in an FCC file name: data as of June 30, 2025 ("D24": December 31, 2024). */
export function asOfFromName(name: string): string | null {
  const m = /_([JD])(\d{2})_/.exec(name);
  if (!m) return null;
  return `20${m[2]}-${m[1] === "J" ? "06-30" : "12-31"}`;
}

/** What a sanity check expects (Nov 2026): the FCC's map shows nearly every NYC location with cable or fiber. */
export const BROADBAND_EXPECT: Expectations = {
  near_lots: { range: [0, 40_000], why: "only lots whose own block has no homes on the FCC's map fall back to the block group or tract" },
  lots: {
    range: [650_000, 880_000],
    why: "PLUTO has about 857,000 tax lots, nearly all in a block with wired service",
  },
  blocks: {
    range: [20_000, 40_000],
    why: "New York City has about 37,000 2020 census blocks, some of them water or parkland",
  },
  fiber_blocks: { range: [8_000, 40_000], why: "Verizon Fios and other fiber reach most of the city" },
  cable_blocks: { range: [15_000, 40_000], why: "Spectrum and Optimum cable reach nearly every block" },
  brands: { range: [5, 120], why: "the FCC lists a few dozen fixed providers in the city" },
};

/** Fetch with the FCC's API headers. */
async function fcc(path: string, user: string, token: string) {
  const res = await fetch(`${API}${path}`, {
    headers: { username: user, hash_value: token, "user-agent": "bludhaven-pipeline" },
  });
  if (!res.ok) throw new Error(`FCC ${path.split("?")[0]}: HTTP ${res.status}`);
  return res;
}

/** New York's fixed availability files from the API, into raw/fcc/<as_of>/ (kept between runs). */
async function download(user: string, token: string): Promise<{ dir: string; as_of: string }> {
  const dates = (await (await fcc("/listAsOfDates", user, token)).json()) as {
    data?: { data_type: string; as_of_date: string }[];
  };
  const as_of = (dates.data ?? [])
    .filter((d) => d.data_type === "availability")
    .map((d) => d.as_of_date.slice(0, 10))
    .sort()
    .at(-1);
  if (!as_of) throw new Error("FCC: no availability as-of date listed");
  const list = (await (
    await fcc(
      `/downloads/listAvailabilityData/${as_of}?category=State&subcategory=Location%20Coverage&technology_type=Fixed%20Broadband`,
      user,
      token,
    )
  ).json()) as { data?: { file_id: number | string; file_name: string; state_fips?: string }[] };
  const files = (list.data ?? []).filter((f) => f.state_fips === STATE || /_36_/.test(f.file_name));
  if (!files.length) throw new Error(`FCC: no New York fixed files for ${as_of}`);
  const dir = paths.raw("fcc", as_of);
  await mkdir(dir, { recursive: true });
  for (const f of files) {
    const out = `${dir}/${f.file_name.replace(/[^A-Za-z0-9_.-]/g, "_")}${/\.zip$/i.test(f.file_name) ? "" : ".zip"}`;
    if (await Bun.file(out).exists()) continue;
    const res = await fcc(`/downloads/downloadFile/availability/${f.file_id}`, user, token);
    await Bun.write(out, new Uint8Array(await res.arrayBuffer()));
    log(`broadband: ${f.file_name}`);
  }
  return { dir, as_of };
}

/** The CSVs in a folder, unzipping any zips beside them (unzip on PATH, as tippecanoe and duckdb are). */
async function csvsIn(dir: string): Promise<string[]> {
  for (const f of await readdir(dir)) {
    if (!/\.zip$/i.test(f)) continue;
    const p = Bun.spawn(["unzip", "-o", "-q", `${dir}/${f}`, "-d", dir], { stderr: "pipe" });
    if ((await p.exited) !== 0) throw new Error(`unzip ${f}: ${(await new Response(p.stderr).text()).slice(-300)}`);
  }
  return (await readdir(dir)).filter((f) => /\.csv$/i.test(f)).map((f) => `${dir}/${f}`);
}

/** Each NYC census block's offers from the FCC's CSVs, best download first. */
export async function offersFrom(
  csvs: string[],
): Promise<{ byBlock: Map<string, Offer[]>; byGroup: Map<string, Offer[]>; byTract: Map<string, Offer[]>; brands: number }> {
  const d = await Duck.open();
  const counties = Object.values(COUNTY)
    .map((c) => `'${STATE}${c}'`)
    .join(", ");
  // Residential and mixed locations in the five boroughs. Every satellite file covers every location,
  // so the distinct locations across all files are the block's whole count.
  await d.run(`CREATE TEMP TABLE a AS
    SELECT CAST(block_geoid AS VARCHAR) cb, CAST(location_id AS VARCHAR) loc, trim(CAST(brand_name AS VARCHAR)) brand,
      TRY_CAST(technology AS INT) tech, TRY_CAST(max_advertised_download_speed AS INT) down, TRY_CAST(max_advertised_upload_speed AS INT) up
    FROM read_csv([${csvs.map(q).join(", ")}], union_by_name = true, all_varchar = true, header = true)
    WHERE substr(CAST(block_geoid AS VARCHAR), 1, 5) IN (${counties}) AND business_residential_code IN ('R', 'X')`);
  // Per block, per block group (the first 12 digits) and per tract (11): the fallbacks for a lot
  // whose own block has no homes on the FCC's map. A superblock complex can be its own block group,
  // with its addresses placed on a neighboring block, so the tract is the last step.
  const per = async (len: 11 | 12 | 15) => {
    const rows = await d.all<{ cb: string; brand: string; tech: number; down: number; up: number; pct: number }>(`
      WITH k AS (SELECT substr(cb, 1, ${len}) cb, loc, brand, tech, down, up FROM a),
        tot AS (SELECT cb, count(DISTINCT loc) n FROM k GROUP BY cb)
      SELECT k.cb, brand, tech, max(down)::INT down, max(up)::INT up,
        round(100.0 * count(DISTINCT loc) / any_value(tot.n))::INT pct
      FROM k JOIN tot USING (cb)
      WHERE tech NOT IN (${SATELLITE.join(", ")}) AND brand <> '' AND down > 0
      GROUP BY k.cb, brand, tech
      ORDER BY k.cb, down DESC, brand`);
    const m = new Map<string, Offer[]>();
    for (const o of rows) {
      const list = m.get(o.cb) ?? [];
      list.push([o.brand, o.tech, o.down, o.up, o.pct]);
      m.set(o.cb, list);
    }
    return { m, brands: new Set(rows.map((o) => o.brand)) };
  };
  const block = await per(15);
  const group = await per(12);
  const tract = await per(11);
  d.close();
  return { byBlock: block.m, byGroup: group.m, byTract: tract.m, brands: block.brands.size };
}

export async function buildBroadband(opts: { from?: string; accept?: boolean } = {}) {
  const user = process.env.FCC_BDC_USERNAME;
  const token = process.env.FCC_BDC_TOKEN;
  let src: { dir: string; as_of: string | null };
  if (opts.from) src = { dir: opts.from, as_of: null };
  else if (user && token) src = await download(user, token);
  else
    throw new Error(
      "broadband: set FCC_BDC_USERNAME and FCC_BDC_TOKEN (a free FCC account's API token), or pass --from <folder> of New York's fixed availability files",
    );
  const csvs = await csvsIn(src.dir);
  if (!csvs.length) throw new Error(`broadband: no CSV files in ${src.dir}`);
  const as_of = src.as_of ?? csvs.map((c) => asOfFromName(c)).find(Boolean) ?? null;

  const { byBlock, byGroup, byTract, brands } = await offersFrom(csvs);
  // Each lot's census block, from PLUTO.
  const pl = await pull(PLUTO_ID, { bbl: ["bbl"], cb: ["bctcb2020"] }, (c) => `${c.cb} IS NOT NULL`);
  const tax = new Map<string, { cb: Record<string, Offer[]>; lots: Record<string, string> }>();
  let lots = 0;
  let near = 0;
  for (const r of pl.rows) {
    const bbl = str(r.bbl).replace(/\.0+$/, "");
    const cb = blockGeoid(r.cb);
    if (!/^[1-5]\d{9}$/.test(bbl) || !cb) continue;
    // The lot's own block, else its block group, else its tract (a shorter key: the page says "nearby").
    const g = cb.slice(0, 12);
    const tr = cb.slice(0, 11);
    const key = byBlock.has(cb) ? cb : byGroup.has(g) ? g : byTract.has(tr) ? tr : null;
    if (!key) continue;
    if (key.length < 15) near++;
    const k = blockOf(bbl);
    const t = tax.get(k) ?? { cb: {}, lots: {} };
    t.cb[key] = (key.length === 15 ? byBlock : key.length === 12 ? byGroup : byTract).get(key)!;
    t.lots[bbl] = key;
    tax.set(k, t);
    lots++;
  }
  const has = (tech: number) => [...byBlock.values()].filter((l) => l.some((o) => o[1] === tech && o[4] >= 50)).length;
  const headline = {
    lots,
    blocks: byBlock.size,
    fiber_blocks: has(50),
    cable_blocks: has(40),
    brands,
    near_lots: near,
  };
  assertExpected("broadband", headline, BROADBAND_EXPECT, opts.accept);

  const store = openStore();
  const list = [...tax].sort(([a], [b]) => a.localeCompare(b));
  const set = contentHash([as_of ?? "", JSON.stringify(TECH)], list);
  const base = `broadband/${set}/`;
  await Promise.all(
    Array.from({ length: 16 }, async (_, w) => {
      for (let i = w; i < list.length; i += 16)
        await store.put(
          `${PUB}${base}lots/${list[i]![0]}.json`,
          JSON.stringify({ v: 1, as_of, ...list[i]![1] }),
          "application/json",
        );
    }),
  );
  const index = {
    v: 1,
    as_of,
    source: "FCC National Broadband Map, fixed availability (Location Coverage), as providers report it",
    tech: TECH,
    offer: [
      "brand",
      "technology code",
      "max advertised download, Mbps",
      "max advertised upload, Mbps",
      "percent of the census block's residential locations",
    ],
  };
  await store.put(`${PUB}${base}index.json`, JSON.stringify(index), "application/json");
  const root = JSON.parse(new TextDecoder().decode((await store.get(PUB + "manifest.json"))!)) as {
    datasets: Record<string, unknown>;
  };
  const v = await publishDataset(store, {
    dataset: "broadband",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { fcc_bdc: as_of ?? "unknown", [PLUTO_ID]: pl.stamp },
    watermark: null,
    inputs: { fcc_bdc: src.dir.replace(paths.raw(), "raw"), [PLUTO_ID]: `raw/projects/${PLUTO_ID}` },
    years: {},
    breaks: {},
    cubes: {},
    files: { index: `${base}index.json`, lots: `${base}lots/` },
    headline,
    changes: {
      kind: "publish",
      summary: root.datasets.broadband
        ? "Home internet providers refreshed"
        : `Home internet providers on ${byBlock.size.toLocaleString("en-US")} census blocks`,
    },
  });
  log(`broadband: ${JSON.stringify(headline)}, as of ${as_of}; ${v}`);
}
