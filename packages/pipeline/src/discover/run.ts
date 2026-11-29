// bun pipeline discover: the nightly scan (ADR 0014).
//
// 1. The monthly place panel: every point dataset's monthly counts per NTA (or ZIP, for datasets that
//    only know ZIPs), zero-filled, beside the city's count and the place's homes (PLUTO), written to
//    warehouse/panel/month.parquet. Later scans (pairs, leading indicators) read the same panel.
// 2. For each measure and place: an anomaly test (the last six months) and a changepoint test.
// 3. Each family through Benjamini–Hochberg, then the confirming half; citywide one-month jumps
//    and clusters of same-month shifts become data changes.
// 4. The findings file, published as the "findings" dataset; review.md lists what waits for a person.
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { checkFindingsFile, findingId, FINDINGS_SCHEMA_VERSION, type Finding, type FindingKind, type FindingsFile } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import { paths } from "../config";
import { Duck, q } from "../duck";
import { log } from "../log";
import { openStore, publishDataset, putHashed, PUB } from "../publish/publish";
import type { Store } from "../publish/store";
import { TIER1_SOURCES } from "../sources/points/sources";
import { hasLotWarehouse, loadLots } from "../lots/peers";
import { cards, merge, monthWords, ymOf, type Fresh } from "./findings";
import { networkFresh, networkMonths, testNetworks } from "./networks";
import { anomaly, balancing, burstiness, changepoint, cityStep, dispersionOf, eligible, lastFullMonth, olderWindow, range, RULES, sameLevel, type Candidate } from "./scan";
import { selectFamily } from "./select";

/**
 * The datasets scanned: Tier 1 records of things that happen in places. Snapshots, ridership and
 * administrative tables (correspondence, registrations) are left out: their shares move with
 * programs and paperwork, and the first scan of all 213 datasets was mostly that. A Tier 2 dataset
 * joins this list after its series have been looked at.
 */
export const DISCOVER = ["nypd", "shootings", "arrests", "collisions", "311x", "hpdcomplaints", "litigations", "dobviol", "dobcomplaints", "ecb",
  "dobfilings", "dobbispermits", "dobbisjobs", "restaurants", "rodents", "bedbugs", "sales", "dcwp", "dcwpinsp", "liquor", "cannabis"];
const SOURCES = TIER1_SOURCES.filter((s) => DISCOVER.includes(s.dataset));
/** Months at the end still filling in after the city total looks complete: sales are recorded weeks to months after they close. */
const SETTLE: Record<string, number> = { sales: 9 };
/**
 * Places with fewer homes than this are left out: airports, parks, cemeteries and the Navy Yard,
 * where records land because an agency books them there, not because of who lives there.
 */
const MIN_HOMES = 500;

const APPROVED = new URL("./approved.json", import.meta.url).pathname;
const J = (b: Uint8Array | undefined) => (b ? JSON.parse(new TextDecoder().decode(b)) : undefined);

interface Test { c: Candidate; dataset: string; measure: string; cat?: string; level: "nta" | "zip"; geo_id: string; y: number[]; city: number[]; boro?: number[]; m0: number }

export async function readFindings(store: Store): Promise<{ file?: FindingsFile; manifest?: Record<string, unknown> }> {
  const root = J(await store.get(PUB + "manifest.json"));
  const entry = root?.datasets?.findings;
  if (!entry) return {};
  const manifest = J(await store.get(PUB + entry.manifest));
  const rel = manifest?.files?.findings;
  return { manifest, file: rel ? checkFindingsFile(J(await store.get(PUB + rel))) : undefined };
}

export async function readApproved(): Promise<string[]> {
  return existsSync(APPROVED) ? ((await Bun.file(APPROVED).json()) as string[]) : [];
}

/** Write the findings file and its manifest; the manifest's headline carries the Brief's cards. */
export async function publishFindings(store: Store, file: FindingsFile) {
  const rel = await putHashed(store, "findings", "findings", "json", JSON.stringify(file));
  const count = (s: Finding["status"]) => file.findings.filter((f) => f.status === s).length;
  const version = await publishDataset(store, {
    dataset: "findings",
    refreshed_at: file.generated_at,
    source_updated_at: {},
    watermark: null,
    inputs: { panel: "warehouse/panel/month.parquet" },
    years: {},
    breaks: {},
    cubes: {},
    files: { findings: rel },
    headline: { top: cards(file.findings), published: count("published"), review: count("review"), retired: count("retired"), families: file.families },
    changes: { kind: "publish", summary: `${count("published")} published, ${count("review")} waiting for review, ${count("retired")} retired` },
  });
  await writeReview(file);
  return version;
}

/** Evidence for the review list that the public record leaves out (a network's lots). */
const NOTES = () => paths.work("findings", "network-notes.json");

async function writeReview(file: FindingsFile) {
  const notes = existsSync(NOTES()) ? ((await Bun.file(NOTES()).json()) as Record<string, string>) : {};
  const waiting = file.findings.filter((f) => f.status === "review").sort((a, b) => Number(a.kind === "data_change") - Number(b.kind === "data_change") || a.dataset.localeCompare(b.dataset) || b.ratio - a.ratio);
  await mkdir(paths.work("findings"), { recursive: true });
  const lines = [
    `# Findings waiting for review (${waiting.length})`,
    "",
    `Scan of ${file.generated_at}. Approve with \`bun pipeline findings:approve <id> …\` or \`bun pipeline findings:approve --all\`.`,
    "",
    ...waiting.flatMap((f) => [
      `## ${f.text}`,
      "",
      `- id: \`${f.id}\``,
      ...(f.kind === "data_change"
        ? [`- citywide: ${f.observed.toLocaleString()} records in the six months from ${f.since}, against ${f.expected.toLocaleString()} in the six before (not a test)`]
        : [`- ${f.observed.toLocaleString()} records against ${Math.round(f.expected).toLocaleString()} expected; ratio ${f.ratio.toFixed(2)} (90% interval ${f.ratio_lo.toFixed(2)} to ${f.ratio_hi.toFixed(2)})`,
           `- discovery q ${f.q.toExponential(1)}, ${f.kind === "network" ? "the year before" : "confirming half"} p ${f.p_confirm.toExponential(1)}`,
           ...(notes[f.id] ? [`- ${notes[f.id]}`] : [])]),
      `- ${f.caveat}`,
      "",
    ]),
  ];
  await Bun.write(paths.work("findings", "review.md"), lines.join("\n"));
}

async function buildPanel(d: Duck) {
  const files = DISCOVER.concat("pluto").map((ds) => paths.warehouse("obs", `dataset=${ds}`)).flatMap((dir) => {
    try {
      return [...new Bun.Glob("*/data.parquet").scanSync(dir)].map((f) => `${dir}/${f}`);
    } catch {
      return [];
    }
  });
  const pluto = files.find((f) => f.includes("dataset=pluto/"));
  const obs = files.filter((f) => f !== pluto);
  if (!obs.length) return false;
  // Spill to disk rather than fail: the panel is tens of millions of rows.
  await mkdir(paths.work("duck-tmp"), { recursive: true });
  await d.run(`SET temp_directory = ${q(paths.work("duck-tmp"))}; SET preserve_insertion_order = false;`);
  const monthly = new Set(SOURCES.filter((s) => s.date && s.grain !== "year").map((s) => s.dataset));
  // One row per key: a few sources publish a key twice, which would double a month.
  await d.run(`CREATE OR REPLACE TEMP TABLE ob AS SELECT dataset, measure, geo_type, geo_id, (year * 12 + month - 1)::INT ym, sum(value) value
    FROM read_parquet([${obs.map(q).join(",")}], union_by_name = true)
    WHERE month IS NOT NULL AND unit = 'count' AND value IS NOT NULL AND geo_type IN ('nta', 'zip', 'city')
      AND dataset IN (${[...monthly].map(q).join(",") || "''"})
    GROUP BY ALL`);
  await d.run(pluto
    ? `CREATE OR REPLACE TEMP TABLE homes AS SELECT geo_type, geo_id, arg_max(value, year) units FROM read_parquet(${q(pluto)})
        WHERE measure = 'units_res' AND geo_type IN ('nta', 'zip') GROUP BY ALL`
    : `CREATE OR REPLACE TEMP TABLE homes (geo_type VARCHAR, geo_id VARCHAR, units DOUBLE)`);
  await mkdir(paths.warehouse("panel"), { recursive: true });
  const out = paths.warehouse("panel", "month.parquet");
  // The grid and the city lane as tables of their own, then one pass of joins written straight to
  // Parquet and read back as a view; joining the grid to ob twice runs out of memory.
  await d.run(`CREATE OR REPLACE TEMP TABLE city AS SELECT dataset, measure, ym, value FROM ob WHERE geo_type = 'city'`);
  await d.run(`CREATE OR REPLACE TEMP TABLE grid AS
    WITH span AS (SELECT dataset, min(ym) lo, max(ym) hi FROM ob GROUP BY 1),
      places AS (SELECT DISTINCT dataset, measure, geo_type, geo_id FROM ob WHERE geo_type <> 'city')
    SELECT p.*, unnest(range(s.lo, s.hi + 1)) ym FROM places p JOIN span s USING (dataset)`);
  await d.run(`COPY (
    SELECT g.dataset, g.measure, g.geo_type, g.geo_id, (g.ym // 12)::SMALLINT "year", (g.ym % 12 + 1)::TINYINT "month",
      coalesce(o.value, 0) n, coalesce(c.value, 0) city_n, h.units
    FROM grid g
    LEFT JOIN ob o USING (dataset, measure, geo_type, geo_id, ym)
    LEFT JOIN city c USING (dataset, measure, ym)
    LEFT JOIN homes h USING (geo_type, geo_id)
  ) TO ${q(out)} (FORMAT parquet, COMPRESSION zstd)`);
  await d.run(`DROP TABLE ob; DROP TABLE grid; DROP TABLE city; CREATE OR REPLACE TEMP VIEW panel AS SELECT *, ("year" * 12 + "month" - 1)::INT ym FROM read_parquet(${q(out)})`);
  const n = await d.one<{ n: number; s: number }>(`SELECT count(*)::INT n, count(DISTINCT dataset)::INT s FROM panel`);
  log(`panel: ${n?.n.toLocaleString()} place-months across ${n?.s} datasets`);
  return true;
}

export async function discover() {
  const store = openStore();
  const d = await Duck.open();
  try {
    if (!(await buildPanel(d))) return log("discover: no monthly observations yet; run points:cubes first");
    const root = J(await store.get(PUB + "manifest.json"));
    const geo = J(await store.get(PUB + root.datasets.geo.manifest));
    const places = J(await store.get(PUB + geo.files.places)) as { nta: Record<string, [string, ...unknown[]]> };
    const nowYm = new Date().getUTCFullYear() * 12 + new Date().getUTCMonth();
    const tests: Record<"anomaly" | "changepoint", Test[]> = { anomaly: [], changepoint: [] };
    const steps: Fresh[] = [];
    const versions: Record<string, string> = {};
    const labels = new Map<string, string>();

    for (const s of SOURCES) {
      const primary = Object.keys(s.measures)[0]!;
      if (!root.datasets[s.dataset] || s.measures[primary]!.startsWith("median:") || (s.units?.[primary] ?? "count") !== "count") continue;
      const has = await d.all<{ geo_type: string }>(`SELECT DISTINCT geo_type FROM panel WHERE dataset = ${q(s.dataset)}`);
      if (!has.length) continue;
      const level = has.some((h) => h.geo_type === "nta") ? "nta" : "zip";
      versions[s.dataset] = root.datasets[s.dataset].version;
      const manifest = J(await store.get(PUB + root.datasets[s.dataset].manifest));
      const catLabel = new Map(((manifest?.headline?.categories ?? []) as { key: string; label: string }[]).map((c) => [c.key, c.label]));
      const name = (LAYER_INFO as Record<string, { name: string } | undefined>)[s.dataset]?.name ?? s.name;
      const rows = await d.all<{ measure: string; geo_id: string; ns: number[]; cs: number[]; m0: number; units: number | null }>(`
        SELECT measure, geo_id, list(n ORDER BY ym) ns, list(city_n ORDER BY ym) cs, min(ym)::INT m0, any_value(units)::DOUBLE units FROM panel
        WHERE dataset = ${q(s.dataset)} AND geo_type = ${q(level)} AND ym < ${nowYm}
          AND (measure = ${q(primary)} OR (measure LIKE ${q(primary + ".%")} AND measure NOT LIKE '%.other' AND measure NOT LIKE '%.unknown'))
        GROUP BY ALL`);
      const byMeasure = new Map<string, typeof rows>();
      for (const r of rows) (byMeasure.get(r.measure) ?? byMeasure.set(r.measure, []).get(r.measure)!).push(r);
      for (const [measure, rs] of byMeasure) {
        const cat = measure.includes(".") ? measure.slice(measure.indexOf(".") + 1) : undefined;
        labels.set(`${s.dataset}|${measure}`, cat ? `${catLabel.get(cat) ?? cat} (${name})` : name);
        // The span: up to the last month reported in full, at most ten years.
        const city0 = rs[0]!.cs.map(Number);
        const end = lastFullMonth(city0) + 1 - (SETTLE[s.dataset] ?? 0);
        // A dataset that stopped reporting a year ago tells nothing about now.
        if (rs[0]!.m0 + end - 1 < nowYm - 12) continue;
        const start = Math.max(0, end - RULES.maxMonths);
        const city = city0.slice(start, end);
        const ys = rs.map((r) => r.ns.slice(start, end).map(Number));
        const m0 = rs[0]!.m0 + start;
        const step = cityStep(city);
        if (step) {
          const at = m0 + step.at;
          steps.push({ kind: "data_change", dataset: s.dataset, measure, ...(cat ? { cat } : {}), level: "city", geo_id: "nyc", place: "New York City",
            label: labels.get(`${s.dataset}|${measure}`)!, since: ymOf(at), from: ymOf(at), to: ymOf(at + 5),
            observed: Math.round(city.slice(step.at, step.at + 6).reduce((a, b) => a + b, 0)), expected: Math.round(city.slice(step.at - 6, step.at).reduce((a, b) => a + b, 0)),
            ratio: step.ratio, ratio_lo: step.ratio, ratio_hi: step.ratio, q: 0, p_confirm: 0,
            months: city.slice(Math.max(0, step.at - 12), step.at + 12).map((v, i) => [ymOf(m0 + Math.max(0, step.at - 12) + i), v, 0]),
            go: { layers: [s.dataset, "boro"], ...(cat ? { cat } : {}) } });
        }
        const k = burstiness(ys, city);
        // Borough totals (NTA codes start with the borough), to tell a borough-wide shift from a neighborhood's.
        const boros = new Map<string, number[]>();
        if (level === "nta")
          rs.forEach((r, i) => {
            const b = r.geo_id.slice(0, 2);
            const acc = boros.get(b) ?? boros.set(b, Array.from({ length: city.length }, () => 0)).get(b)!;
            ys[i]!.forEach((v, t) => (acc[t]! += v));
          });
        rs.forEach((r, i) => {
          const y = ys[i]!;
          if (!eligible(y) || (r.units != null && r.units < MIN_HOMES)) return;
          const phi = dispersionOf(y, k);
          const base = { dataset: s.dataset, measure, ...(cat ? { cat } : {}), level: level as "nta" | "zip", geo_id: r.geo_id, y, city, boro: boros.get(r.geo_id.slice(0, 2)), m0 };
          const a = anomaly(y, city, phi);
          if (a) tests.anomaly.push({ c: a, ...base });
          const c = changepoint(y, city, phi);
          if (c) tests.changepoint.push({ c, ...base });
        });
      }
    }

    const families: FindingsFile["families"] = {};
    const fresh: Fresh[] = [...steps];
    const passed: Record<string, (Test & { q: number })[]> = {};
    for (const kind of ["anomaly", "changepoint"] as const) {
      const sel = selectFamily(tests[kind]);
      passed[kind] = sel.filter((t) => t.pass);
      families[kind] = { tested: sel.length, discovered: sel.filter((t) => t.q <= RULES.fdr).length, confirmed: passed[kind]!.length };
    }
    families.data_change = { tested: 0, discovered: steps.length, confirmed: steps.length };

    // Many places shifting in the same month is a record-keeping change, not many stories.
    const held = new Set<string>(), drift = new Set<string>();
    const cluster = new Map<string, (Test & { q: number })[]>();
    for (const t of passed.changepoint!) {
      const key = `${t.dataset}|${t.measure}`;
      (cluster.get(key) ?? cluster.set(key, []).get(key)!).push(t);
    }
    for (const [key, ts] of cluster) {
      const at = (t: Test) => t.m0 + t.c.start;
      for (const t of ts) {
        const near = ts.filter((u) => Math.abs(at(u) - at(t)) <= 1);
        if (near.length >= 5 && near.length >= 0.3 * ts.length) near.forEach((u) => held.add(`${key}|${u.geo_id}`));
      }
      // Records moving between neighbouring places (a geocoder or a booking location changed): a fall
      // in one place beside a rise in another of the same borough within two months. Both are held.
      if (ts[0]!.level === "nta")
        for (const t of ts)
          for (const u of ts)
            if (u !== t && u.c.dir !== t.c.dir && u.geo_id.slice(0, 2) === t.geo_id.slice(0, 2) && Math.abs(at(u) - at(t)) <= 2) {
              held.add(`${key}|${t.geo_id}`);
              held.add(`${key}|${u.geo_id}`);
            }
      // Or drifting over two years from several places to one in the same borough.
      if (ts[0]!.level === "nta")
        for (const b of new Set(ts.map((t) => t.geo_id.slice(0, 2)))) {
          const inB = ts.filter((t) => t.geo_id.slice(0, 2) === b);
          for (const id of balancing(inB.map((t) => ({ id: t.geo_id, dir: t.c.dir, at: at(t), excess: t.c.observed - t.c.expected })))) drift.add(`${key}|${id}`);
        }
      for (const s of steps.filter((s) => `${s.dataset}|${s.measure}` === key))
        for (const t of ts) if (Math.abs(at(t) - (Number(s.since!.slice(0, 4)) * 12 + Number(s.since!.slice(5)) - 1)) <= 1) held.add(`${key}|${t.geo_id}`);
    }

    // Two more reasons to hold a shift. The whole borough moved the same way (a precinct or borough
    // office changed practice, or a real borough-wide change that is not this neighborhood's story);
    // or the place went back to the level it had before a one-off campaign set its earlier share.
    const boroWide = new Set<string>(), returned = new Set<string>();
    const windows = (kind: "anomaly" | "changepoint", t: Test) =>
      kind === "anomaly" ? { after: range(t.c.start, t.y.length), before: range(t.c.start - RULES.baseline, t.c.start) } : { after: range(t.c.start, t.y.length), before: range(0, t.c.start) };
    for (const kind of ["anomaly", "changepoint"] as const)
      for (const t of passed[kind]!) {
        const key = `${t.dataset}|${t.measure}|${t.geo_id}`, w = windows(kind, t);
        if (t.boro && sameLevel(t.y, t.boro, w.after, w.before, t.c.dir)) boroWide.add(`${kind}|${key}`);
        const older = kind === "changepoint" ? olderWindow(t.c.start) : null;
        if (older && sameLevel(t.y, t.city, w.after, older, t.c.dir)) returned.add(`${kind}|${key}`);
      }
    const kept = (kind: "anomaly" | "changepoint", t: Test) => !boroWide.has(`${kind}|${t.dataset}|${t.measure}|${t.geo_id}`) && !returned.has(`${kind}|${t.dataset}|${t.measure}|${t.geo_id}`);

    const placeName = (t: Test) => (t.level === "nta" ? places.nta[t.geo_id]?.[0] ?? t.geo_id : `ZIP ${t.geo_id}`);
    const toFresh = (kind: FindingKind, t: Test & { q: number }): Fresh => {
      const T = t.y.length, c = t.c;
      const base0 = kind === "anomaly" ? c.start - RULES.baseline : 0;
      const by = t.y.slice(base0, c.start).reduce((a, b) => a + b, 0), bc = t.city.slice(base0, c.start).reduce((a, b) => a + b, 0);
      const share = bc > 0 ? by / bc : 0;
      const from = Math.max(0, T - 36);
      return {
        kind, dataset: t.dataset, measure: t.measure, ...(t.cat ? { cat: t.cat } : {}), level: t.level, geo_id: t.geo_id, place: placeName(t),
        label: labels.get(`${t.dataset}|${t.measure}`)!, ...(kind === "changepoint" ? { since: ymOf(t.m0 + c.start) } : {}),
        from: ymOf(t.m0 + c.start), to: ymOf(t.m0 + T - 1),
        observed: Math.round(c.observed), expected: Math.round(c.expected * 10) / 10,
        ratio: c.test.ratio, ratio_lo: c.test.lo, ratio_hi: c.test.hi, q: t.q, p_confirm: c.pConfirm,
        months: t.y.slice(from).map((v, i) => [ymOf(t.m0 + from + i), v, Math.round(share * t.city[from + i]! * 10) / 10]),
        go: { layers: [t.dataset, "boro"], focus: `${t.level}:${t.geo_id}`, ...(t.cat ? { cat: t.cat } : {}) },
      };
    };
    const cps = new Map<string, Test & { q: number }>();
    for (const t of passed.changepoint!) if (!held.has(`${t.dataset}|${t.measure}|${t.geo_id}`) && !drift.has(`${t.dataset}|${t.measure}|${t.geo_id}`) && kept("changepoint", t)) { cps.set(`${t.dataset}|${t.measure}|${t.geo_id}`, t); fresh.push(toFresh("changepoint", t)); }
    for (const t of passed.anomaly!) {
      if (!kept("anomaly", t)) continue;
      // A recent shift already tells the anomaly's story.
      const cp = cps.get(`${t.dataset}|${t.measure}|${t.geo_id}`);
      if (cp && cp.c.start >= cp.y.length - 12) continue;
      fresh.push(toFresh("anomaly", t));
    }

    // Owner networks against buildings like theirs (ADR 0020): always reviewed by a person.
    const nets = paths.warehouse("owners", "networks.json");
    const skipped = new Set<string>();
    if (hasLotWarehouse() && existsSync(nets)) {
      const nj = (await Bun.file(nets).json()) as { networks: Record<string, [string, number, number, boolean]>; lots: Record<string, string> };
      const meta = new Map(Object.entries(nj.networks).map(([id, [name, n, units, office]]) => [id, { name, n, units, office }]));
      const members = new Map(Object.entries(nj.lots));
      const data = await loadLots(d);
      const r = testNetworks(data, members, meta);
      families.network = { tested: r.tested, discovered: r.discovered, confirmed: r.passed.length };
      await mkdir(paths.work("findings"), { recursive: true });
      const months = await networkMonths(d, data, members, r.passed, paths.work("findings", "lots.jsonl"));
      const notes: Record<string, string> = {};
      for (const x of r.passed) {
        const f = networkFresh(x, meta.get(x.id)!, months.get(`${x.id}|${x.key}`) ?? [], data.measures.get(x.key));
        fresh.push(f);
        notes[findingId(f)] = `${x.above} of ${x.lots} lots above what buildings like them would have; ${x.worstOut.toFixed(1)}× with the worst lot left out; ${x.ratioPrev.toFixed(1)}× in ${x.year - 1}`;
      }
      await Bun.write(NOTES(), JSON.stringify(notes));
      log(`discover: ${r.tested.toLocaleString()} network tests, ${r.discovered} past the bar, ${r.held} held the year before and across their lots, ${r.passed.length} after one per network and lane, in ${new Set(r.passed.map((x) => x.id)).size} networks`);
    } else {
      skipped.add("network");
      log("discover: no lot warehouse or owner networks yet (run buildings:build and owners:build), so no network tests; earlier network findings are kept as they were");
    }

    const prev = (await readFindings(store)).file;
    const today = new Date().toISOString().slice(0, 10);
    const findings = merge(fresh, prev, { approved: new Set(await readApproved()), autopublish: process.env.FINDINGS_AUTOPUBLISH === "1", today, skipped });
    const file: FindingsFile = { schema_version: FINDINGS_SCHEMA_VERSION, generated_at: new Date().toISOString(), data_versions: versions, fdr: RULES.fdr, families, findings };
    const ver = await publishFindings(store, checkFindingsFile(file));
    const n = (s: Finding["status"]) => findings.filter((f) => f.status === s).length;
    log(`discover: ${families.anomaly?.tested ?? 0} anomaly and ${families.changepoint?.tested ?? 0} changepoint tests; ` +
      `${families.anomaly?.confirmed ?? 0} + ${families.changepoint?.confirmed ?? 0} held, ${held.size} held back as data changes, ${drift.size} as drift within a borough, ${boroWide.size} as borough-wide, ${returned.size} as returns to an older level, ${steps.length} citywide jumps; ` +
      `${n("published")} published, ${n("review")} for review (${paths.work("findings", "review.md")}), ${n("retired")} retired; ${ver}`);
    for (const f of findings.filter((f) => f.status !== "retired").slice(0, 5)) log(`  ${f.status}: ${f.text} (since ${f.since ? monthWords(f.since) : f.from})`);
  } finally {
    d.close();
  }
}

/** Approve findings waiting for review (ids, or --all), record them, and republish without a rescan. */
export async function approve(args: string[]) {
  const store = openStore();
  const { file } = await readFindings(store);
  if (!file) throw new Error("no findings published yet: run `bun pipeline discover` first");
  const waiting = file.findings.filter((f) => f.status === "review").map((f) => f.id);
  // --all never covers network findings: each one names a landlord and is approved by its id.
  const ids = args.includes("--all") ? waiting.filter((id) => !id.startsWith("network~")) : args.filter((a) => waiting.includes(a));
  const unknown = args.filter((a) => a !== "--all" && !waiting.includes(a));
  if (unknown.length) log(`not waiting for review: ${unknown.join(", ")}`);
  if (!ids.length) return log("nothing to approve");
  const approved = [...new Set([...(await readApproved()), ...ids])].sort();
  await Bun.write(APPROVED, JSON.stringify(approved, null, 1) + "\n");
  const next = { ...file, findings: file.findings.map((f) => (ids.includes(f.id) ? { ...f, status: "published" as const } : f)) };
  log(`approved ${ids.length}; ${await publishFindings(store, next)}`);
}
