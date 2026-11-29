// bun pipeline owners:build. Owner networks (ADR 0013): one JSON file per network under
// pub/owners/<set>/n/, and a lot index under pub/owners/<set>/lots/. <set> is a hash of the inputs
// and the rules, so a rebuild from the same inputs writes nothing.
//
// People's names are hashed here with a salt drawn for this run and never stored, so the hashes
// mean nothing outside this process. Only organizations, addresses and lots are written.
import { createHash, randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { CITY_FRAME, cityXY, networkShard, NETWORKS_FORMAT, type NetworkFile, type NetworkIndex, type NetworkKey, type NetworkLot } from "@bludhaven/schema/owners";
import { config, paths } from "../config";
import { Duck } from "../duck";
import { pool } from "../indexes/landlords";
import { log } from "../log";
import { openStore, publishDataset, PUB, readControl } from "../publish/publish";
import { loadContacts, loadFacts, ownersRaw, plutoFile } from "./load";
import { HPD_CONTACTS, HPD_REGISTRATIONS } from "./pull";
import { ACRIS, readDeeds } from "./acris";
import { resolve, RULES, type LotFact, type Network } from "./resolve";

/** Lots listed in a network file; `n` and `at` keep the whole network. */
const LOT_CAP = 1500;
const KEY_CAP = 400;
const ORG_CAP = 400;

export const networkId = (anchor: string) => createHash("sha256").update(`network:${anchor}`).digest("hex").slice(0, 10);

/** The published file for one network. Person keys keep only their kind and count. */
export function networkFile(n: Network, facts: Map<string, LotFact>, asOf: NetworkFile["asOf"]): NetworkFile {
  // Keys in the file: every org and shown address, and person keys as anonymous entries.
  const keys = n.keys.slice(0, KEY_CAP);
  const at = new Map(keys.map((k, i) => [k.key, i]));
  const via = new Map<string, number[]>();
  for (const k of keys) for (const b of k.lots) {
    let v = via.get(b);
    if (!v) via.set(b, (v = []));
    v.push(at.get(k.key)!);
  }
  const orgAt = new Map(n.orgs.slice(0, ORG_CAP).map(([o], i) => [o, i]));
  const boroughs: Record<string, number> = {};
  let units = 0;
  const pts: NetworkFile["at"] = [];
  for (const b of n.lots) {
    const f = facts.get(b);
    boroughs[b[0]!] = (boroughs[b[0]!] ?? 0) + 1;
    units += f?.u ?? 0;
    pts.push(f?.lon != null && f.lat != null ? [Math.round(f.lon * 1e5) / 1e5, Math.round(f.lat * 1e5) / 1e5, f.u ?? 0] : [0, 0, f?.u ?? 0]);
  }
  return {
    v: NETWORKS_FORMAT, id: n.id, name: n.name, ...(n.office ? { office: true as const } : {}), n: n.lots.length, units, boroughs,
    orgs: n.orgs.slice(0, ORG_CAP),
    keys: keys.map((k): NetworkKey => ({ k: k.kind, label: k.label, ...(k.hidden ? { hidden: k.hidden } : {}), n: k.lots.length, ...(k.to ? { to: k.to } : {}) })),
    lots: n.lots.slice(0, LOT_CAP).map((b): NetworkLot => [b, facts.get(b)?.a ?? null, facts.get(b)?.u ?? null, (via.get(b) ?? []).sort((x, y) => x - y), orgAt.get(n.lotOrg.get(b) ?? "") ?? -1]),
    at: pts, asOf,
  };
}

/** Every tax lot as a small square on a grid, in the city frame: the ground network maps draw on. */
export function citySvg(facts: Iterable<LotFact>, cell = 4) {
  const seen = new Set<number>();
  let d = "";
  for (const f of facts) {
    if (f.lon == null || f.lat == null) continue;
    const [x, y] = cityXY(f.lon, f.lat);
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    if (cx < 0 || cy < 0 || cx * cell > CITY_FRAME.w || cy * cell > CITY_FRAME.h || seen.has(cy * 10_000 + cx)) continue;
    seen.add(cy * 10_000 + cx);
    d += `M${cx * cell} ${cy * cell}h${cell - 1}v${cell - 1}h-${cell - 1}z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CITY_FRAME.w} ${CITY_FRAME.h}"><path fill="#1c2632" d="${d}"/></svg>`;
}

async function digest(files: string[]) {
  const h = createHash("sha256").update(`format ${NETWORKS_FORMAT} city 1 names 2\n${JSON.stringify(RULES)}\n`);
  for (const f of files) {
    const side = Bun.file(`${f}.sha256`);
    h.update(f.replace(config.dataDir, "")).update((await side.exists()) ? await side.text() : String(Bun.file(f).size));
  }
  return h.digest("hex").slice(0, 10);
}

export async function buildOwners() {
  const pluto = await plutoFile();
  const regs = ownersRaw(HPD_REGISTRATIONS.file), contacts = ownersRaw(HPD_CONTACTS.file);
  if (!pluto) throw new Error("no PLUTO facts: run bun pipeline buildings:pull pluto");
  if (!(await Bun.file(regs).exists()) || !(await Bun.file(contacts).exists())) throw new Error("no HPD registrations: run bun pipeline owners:pull");
  const deedFile = ownersRaw(ACRIS.file);
  const hasDeeds = await Bun.file(deedFile).exists();
  const set = await digest([pluto.file, regs, contacts, ...(hasDeeds ? [deedFile] : [])]);
  const base = `owners/${set}/`;
  const store = openStore();
  // Same inputs and rules as the published version: nothing to do (the daily refresh runs this).
  const cur = await readControl(store, "owners");
  if (cur && !cur.paused) {
    const m = await store.get(`${PUB}manifests/owners/${cur.current}.json`);
    const h = m ? (JSON.parse(new TextDecoder().decode(m)) as { headline?: { set?: string } }).headline : undefined;
    if (h?.set === set) return log(`owners: set ${set} is already current`);
  }
  const d = await Duck.open();
  const facts = await loadFacts(d, pluto.file);
  const c = await loadContacts(d, regs, contacts);
  d.close();
  const salt = randomBytes(32);
  const hash = (s: string) => createHash("sha256").update(salt).update(s).digest("base64url").slice(0, 22);
  const deeds = hasDeeds ? await readDeeds(deedFile) : [];
  const acrisAsOf = deeds.reduce((m, d) => (d.recorded > m ? d.recorded : m), "") || null;
  const r = resolve(facts, c.rows, hash, networkId, deeds);
  salt.fill(0);
  c.rows.length = 0;
  const asOf = { hpd: c.asOf, pluto: pluto.asOf, ...(hasDeeds ? { acris: acrisAsOf } : {}) };
  log(`owners: ${r.networks.length.toLocaleString()} networks from ${r.stats.eligible.toLocaleString()} eligible lots and ${deeds.length.toLocaleString()} deed lots (${r.stats.keys.deed} deed keys); ${r.stats.droppedAddresses} shared addresses, ${r.stats.droppedBroad} broad keys and ${r.stats.cutBridges} weak bridges dropped; largest ${r.stats.largest} lots`);

  let lotsIn = 0, unitsIn = 0;
  const done = `${base}done.json`;
  const index = new Map<string, NetworkIndex>();
  const files = r.networks.map((n) => networkFile(n, facts, asOf));
  for (const [i, f] of files.entries()) {
    lotsIn += f.n;
    unitsIn += f.units;
    for (const b of r.networks[i]!.lots) {
      const sh = networkShard(b);
      let m = index.get(sh);
      if (!m) index.set(sh, (m = {}));
      m[b] = [f.id, f.name, f.n, f.units];
    }
  }
  // For the network test (ADR 0020): which lots each network holds, kept in the local warehouse.
  await mkdir(paths.warehouse("owners"), { recursive: true });
  await Bun.write(paths.warehouse("owners", "networks.json"), JSON.stringify({
    networks: Object.fromEntries(files.map((f) => [f.id, [f.name, f.n, f.units, !!f.office]])),
    lots: Object.fromEntries(r.networks.flatMap((n, i) => n.lots.map((b) => [b, files[i]!.id]))),
  }));
  if (await store.exists(PUB + done)) log(`owners: set ${set} already written`);
  else {
    // R2 puts are latency-bound: one at a time, 11,880 files took ~50 minutes in Actions.
    let bytes = 0, put = 0;
    await pool(files, async (f) => {
      const body = JSON.stringify(f);
      bytes += body.length;
      await store.put(`${PUB}${base}n/${f.id}.json`, body, "application/json");
      if (++put % 2000 === 0) log(`owners: ${put.toLocaleString()} of ${files.length.toLocaleString()} network files`);
    });
    await pool([...index], ([sh, m]) => store.put(`${PUB}${base}lots/${sh}.json`, JSON.stringify(m), "application/json"));
    await store.put(`${PUB}${base}city.svg`, citySvg(facts.values()), "image/svg+xml");
    log(`owners: ${files.length.toLocaleString()} network files (${(bytes / 1e6).toFixed(1)} MB), ${index.size} lot shards`);
    await store.put(PUB + done, JSON.stringify({ set, at: new Date().toISOString() }));
  }

  const top = files.slice(0, 25).map((f) => [f.id, f.name, f.n, f.units]);
  const v = await publishDataset(store, {
    dataset: "owners",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { [HPD_REGISTRATIONS.id]: c.asOf ?? "", "64uk-42ks": pluto.asOf, ...(hasDeeds ? { [ACRIS.master]: acrisAsOf ?? "" } : {}) },
    watermark: null,
    inputs: { [HPD_REGISTRATIONS.id]: "raw/owners", [HPD_CONTACTS.id]: "raw/owners", ...(hasDeeds ? { [ACRIS.master]: "raw/owners", [ACRIS.parties]: "raw/owners", [ACRIS.legals]: "raw/owners" } : {}) },
    years: {},
    breaks: {},
    cubes: {},
    headline: { set, networks: files.length, lots: lotsIn, units: unitsIn, largest: r.stats.largest, eligible: r.stats.eligible, keys: r.stats.keys,
      droppedAddresses: r.stats.droppedAddresses, droppedBroad: r.stats.droppedBroad, asOf, top },
    files: { networks: `${base}n/`, lots: `${base}lots/`, city: `${base}city.svg` },
    changes: {
      kind: "publish",
      summary: `Owner networks: ${files.length.toLocaleString("en-US")} landlord groups covering ${lotsIn.toLocaleString("en-US")} lots and ${unitsIn.toLocaleString("en-US")} homes`,
      rows: { added: files.length, changed: 0, deleted: 0 },
    },
  });
  log(`owners: set ${set}; ${v}`);
}
