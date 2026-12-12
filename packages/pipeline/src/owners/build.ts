// bun pipeline owners:pull & owners:build. HPD registrations/contacts pull, input loaders, and
// owner networks (ADR 0013): one JSON file per network under pub/owners/<set>/n/ and a lot index
// under pub/owners/<set>/lots/. People's names are hashed with a per-run salt and never stored.
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir } from "node:fs/promises";
import { CITY_FRAME, cityXY, networkShard, NETWORKS_FORMAT, type NetworkFile, type NetworkIndex, type NetworkKey, type NetworkLot } from "@bludhaven/schema/owners";
import { lotRaw, pullCsv, rowsUpdatedAt } from "../buildings/pull";
import { config, paths } from "../config";
import { q, withDuck, type Duck } from "../duck";
import { SQL_BBL10 } from "../io/fields";
import { log } from "../log";
import { pool } from "../publish/pool";
import { openStore, PUB, publishSet, readControl, readPubJson } from "../publish/publish";
import { ACRIS, readDeeds } from "./acris";
import { resolve, RULES, sqlNoOwner, type Contact, type LotFact, type Network } from "./resolve";

const LOT_CAP = 1500;
const KEY_CAP = 400;
const ORG_CAP = 400;

export const ownersRaw = (...p: string[]) => paths.raw("owners", ...p);

export const HPD_REGISTRATIONS = {
  id: "tesw-yqqr",
  file: "registrations.csv",
  select: "registrationid, buildingid, boroid, block, lot, bin, housenumber, streetname, zip, lastregistrationdate, registrationenddate",
  order: "registrationid",
} as const;

/** No title, no apartment-level detail beyond the business address's unit, which the build drops. */
export const HPD_CONTACTS = {
  id: "feu5-w2e2",
  file: "contacts.csv",
  select: "registrationcontactid, registrationid, type, contactdescription, corporationname, firstname, middleinitial, lastname, businesshousenumber, businessstreetname, businessapartment, businesscity, businessstate, businesszip",
  order: "registrationcontactid",
} as const;

export async function pullOwners(opts: { force?: boolean } = {}) {
  await mkdir(ownersRaw(), { recursive: true });
  for (const t of [HPD_REGISTRATIONS, HPD_CONTACTS]) {
    try {
      const stamp = await rowsUpdatedAt(t.id);
      const meta = ownersRaw(`${t.id}.meta.json`);
      const prev = (await Bun.file(meta).exists()) ? ((await Bun.file(meta).json()) as { rowsUpdatedAt: number }) : undefined;
      if (!opts.force && prev?.rowsUpdatedAt === stamp && (await Bun.file(ownersRaw(t.file)).exists())) {
        log(`owners/${t.id}: unchanged, skipped`);
        continue;
      }
      const t0 = performance.now();
      const n = await pullCsv(t.id, [{ $select: t.select, $order: t.order }], ownersRaw(t.file));
      await Bun.write(meta, JSON.stringify({ rowsUpdatedAt: stamp, pulledAt: new Date().toISOString() }));
      log(`owners/${t.id}: ${n.toLocaleString()} rows in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    } catch (e) {
      log(`owners/${t.id}: pull failed, skipped (${String(e).slice(0, 300)})`);
    }
  }
}

export async function plutoFile() {
  const dir = lotRaw("pluto");
  const f = (await readdir(dir).catch(() => [] as string[])).filter((x) => /^\d{4}-\d{2}-\d{2}\.csv$/.test(x)).sort().pop();
  return f ? { file: `${dir}/${f}`, asOf: f.slice(0, 10) } : undefined;
}

export async function loadFacts(d: Duck, file: string) {
  const rows = await d.all<LotFact>(`SELECT ${SQL_BBL10("bbl")} bbl, nullif(upper(trim(address)), '') a, nullif(trim(zipcode), '') z,
      CASE WHEN NOT ${sqlNoOwner("ownername")} THEN upper(trim(ownername)) END o, TRY_CAST(unitsres AS INT) u, CAST(TRY_CAST(landuse AS INT) AS VARCHAR) lu,
      nullif(upper(trim(bldgclass)), '') c, TRY_CAST(longitude AS DOUBLE) lon, TRY_CAST(latitude AS DOUBLE) lat
    FROM read_csv(${q(file)}, header=true, all_varchar=true)
    QUALIFY row_number() OVER (PARTITION BY bbl ORDER BY address NULLS LAST) = 1`);
  return new Map(rows.filter((r) => /^[1-5]\d{9}$/.test(r.bbl)).map((r) => [r.bbl, r]));
}

/** Contacts on registrations that are current: ended less than RULES.currentDays ago. */
export async function loadContacts(d: Duck, regs: string, contacts: string) {
  const asOf = await d.one<{ d: string | null }>(`SELECT max(TRY_CAST(lastregistrationdate AS DATE))::VARCHAR d FROM read_csv(${q(regs)}, header=true, all_varchar=true)`);
  const rows = await d.all<Contact>(`
    WITH r AS (
      SELECT registrationid reg, trim(boroid) || lpad(CAST(TRY_CAST(block AS INT) AS VARCHAR), 5, '0') || lpad(CAST(TRY_CAST(lot AS INT) AS VARCHAR), 4, '0') bbl
      FROM read_csv(${q(regs)}, header=true, all_varchar=true)
      WHERE TRY_CAST(registrationenddate AS DATE) >= current_date - INTERVAL ${RULES.currentDays} DAY
    )
    SELECT r.bbl, r.reg, c.type, nullif(trim(c.corporationname), '') corp, nullif(trim(c.firstname), '') first, nullif(trim(c.lastname), '') last,
      nullif(trim(c.businesshousenumber), '') house, nullif(trim(c.businessstreetname), '') street, nullif(trim(c.businesszip), '') zip
    FROM read_csv(${q(contacts)}, header=true, all_varchar=true) c JOIN r ON r.reg = c.registrationid
    WHERE c.type IN ('HeadOfficer', 'IndividualOwner', 'CorporateOwner', 'JointOwner') AND regexp_matches(r.bbl, '^[1-5]\\d{9}$')`);
  return { rows, asOf: asOf?.d ?? null };
}

export const networkId = (anchor: string) => createHash("sha256").update(`network:${anchor}`).digest("hex").slice(0, 10);

/** The published file for one network. Person keys keep only their kind and count. */
export function networkFile(n: Network, facts: Map<string, LotFact>, asOf: NetworkFile["asOf"]): NetworkFile {
  const keys = n.keys.slice(0, KEY_CAP);
  const at = new Map(keys.map((k, i) => [k.key, i]));
  const via = new Map<string, number[]>();
  for (const k of keys) for (const b of k.lots) (via.get(b) ?? via.set(b, []).get(b)!).push(at.get(k.key)!);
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
  const cur = await readControl(store, "owners");
  if (cur && !cur.paused) {
    const m = await readPubJson<{ headline?: { set?: string } }>(store, `manifests/owners/${cur.current}.json`);
    if (m?.headline?.set === set) return log(`owners: set ${set} is already current`);
  }
  const { facts, c } = await withDuck(async (d) => ({ facts: await loadFacts(d, pluto.file), c: await loadContacts(d, regs, contacts) }));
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
      (index.get(sh) ?? index.set(sh, {}).get(sh)!)[b] = [f.id, f.name, f.n, f.units];
    }
  }
  if (await store.exists(PUB + done)) log(`owners: set ${set} already written`);
  else {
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
  const v = await publishSet(store, {
    dataset: "owners",
    source_updated_at: { [HPD_REGISTRATIONS.id]: c.asOf ?? "", "64uk-42ks": pluto.asOf, ...(hasDeeds ? { [ACRIS.master]: acrisAsOf ?? "" } : {}) },
    inputs: { [HPD_REGISTRATIONS.id]: "raw/owners", [HPD_CONTACTS.id]: "raw/owners", ...(hasDeeds ? { [ACRIS.master]: "raw/owners", [ACRIS.parties]: "raw/owners", [ACRIS.legals]: "raw/owners" } : {}) },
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
