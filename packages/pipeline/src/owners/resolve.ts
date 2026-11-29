// Owner networks, the pure part (ADR 0013): which lots may carry keys, which keys each lot gets,
// which keys are dropped as too broad, and the connected sets of lots that remain.
//
// People's names arrive here only to be hashed by the `hash` the caller passes (salted, kept in
// memory). Nothing in the result holds a name of a person or a hash of one.
import { addressKey, orgKey, type KeyKind } from "@bludhaven/schema/owners";

export interface LotFact {
  bbl: string;
  /** PLUTO address and ZIP. */
  a: string | null;
  z: string | null;
  /** PLUTO owner of record. */
  o: string | null;
  u: number | null;
  lu: string | null;
  c: string | null;
  lon: number | null;
  lat: number | null;
}

/** One HPD registration contact, already joined to its registration's lot. */
export interface Contact {
  bbl: string;
  reg: string;
  type: string;
  corp: string | null;
  first: string | null;
  last: string | null;
  house: string | null;
  street: string | null;
  zip: string | null;
}

/** A nominal ACRIS deed from one organization to another, on one lot (owners:acris). */
export interface Deed {
  bbl: string;
  grantor: string;
  grantee: string;
}

/** Contact types that speak for the owner. Agents and site managers serve many owners. */
export const OWNER_TYPES = new Set([
  "HeadOfficer",
  "IndividualOwner",
  "CorporateOwner",
  "JointOwner",
]);
const PERSON_TYPES = new Set(["HeadOfficer", "IndividualOwner", "JointOwner"]);

/** Owners that read as an organization (the same list as ADR 0011's rule). */
export const ORG =
  /\b(LLC|L L C|INC|CORP|CORPORATION|COMPANY|CO|LP|L P|LLP|LTD|ASSOC|ASSOCIATES|ASSOCIATION|AUTHORITY|REALTY|PROPERTIES|PROPERTY|HOLDINGS|PARTNERS|PARTNERSHIP|FUND|BANK|CHURCH|MANAGEMENT|MGMT|DEVELOPMENT|VENTURES|GROUP|ENTERPRISES|INVESTORS|EQUITIES|CAPITAL|HOUSING)\b/;
/** Co-ops and condominiums: owned by their residents, and registered at their managing agent's office. */
export const COOP =
  /\b(OWNERS? (CORP|INC|CORPORATION)|TENANTS? (CORP|INC|CORPORATION)|APARTMENTS? (CORP|INC|CORPORATION)|HOUSING DEVELOPMENT FUND|HDFC|BOARD OF MANAGERS|CONDOMINIUM|CONDO|COOPERATIVE|CO OP|COOP|MUTUAL HOUSING|HOUSING CO INC|HOUSING CORP)\b/;
/** Public owners: not a landlord group in the sense people ask about, and large enough to swamp the graph. */
export const PUBLIC =
  /\b(TRANSPORTATION AUTH|NYC HEALTH|HEALTH AND HOSPITALS|NYC HOUSING AUTH|NEW YORK CITY HOUSING AUTH|NYCHA|HOUSING AUTHORITY|CITY OF NEW YORK|NYC DCAS|DEPT OF|DEPARTMENT OF|HOUSING PRESERVATION|UNITED STATES|US GOVT|U S GOVT|STATE OF NEW YORK|PEOPLE OF THE STATE|DORMITORY AUTH|URBAN DEV|BATTERY PARK CITY|SCHOOL CONSTRUCTION|TRANSIT AUTH|PORT AUTHORITY|ECONOMIC DEVELOPMENT CORP|CITY HOUSING DEVELOPMENT CORP)/;
/** Banks and trustees: they hold lots for many unrelated trusts and borrowers. */
export const TRUSTEE =
  /\b(BANK|BANCORP|NATIONAL ASSOC|NATIONAL ASSN|SAVINGS|MORTGAGE|AS TRUSTEE|TRUST CO|TRUST COMPANY|FANNIE MAE|FREDDIE MAC|FEDERAL HOME LOAN|SECRETARY OF HOUSING)/;
const NO_OWNER =
  /^(UNAVAILABLE OWNER|NOT ON FILE|UNKNOWN|OWNER UNKNOWN|UNKNOWN OWNER)$/;
/** Legal-form and filler words: what is left after dropping them must still name something. */
const FORM =
  /\b(LLC|INC|CORP|CO|LP|LLP|LTD|ASSOC|PLLC|PC|THE|OF|AND|OWNER|OWNERS|NA|N A|NONE|SAME|AS|ABOVE|SEE|UNKNOWN|TBD)\b/g;
/** An organization key that names a legal entity, not a filler like "LLC" or "SAME AS ABOVE". */
export const namesSomething = (key: string) =>
  key.replace(FORM, "").replace(/[^A-Z0-9]/g, "").length >= 3;

export const RULES = {
  /**
   * A business address links on its own only when this many people or fewer stand behind it: an
   * owner's own office. Past that it is a firm that serves many owners, and only a person at that
   * address (name and address together) links.
   */
  addrMaxPeople: 3,
  /** ...or this many, when each has at least `addrLotsPerPerson` lots there: a landlord's office with a few principals. */
  addrMaxPrincipals: 8,
  addrLotsPerPerson: 10,
  /** At a firm's address, one person links at most this many lots; past it they are likely the firm's staff. */
  firmPersonLots: 25,
  /** A key on this many lots or fewer that alone joins two groups of `bridgeSide` lots or more is cut. */
  bridgeKeyLots: 3,
  bridgeSide: 5,
  /** Any key that would join more lots than this is dropped. */
  maxKeyLots: 2500,
  /** A network needs this many lots, one with at least `minHomes` homes. */
  minLots: 2,
  minHomes: 3,
  /** Registrations that ended more than this many days ago are not current. */
  currentDays: 365,
} as const;

const up = (s: string | null | undefined) => (s ?? "").toUpperCase().trim();

/** Union-find over lots: the connected sets the keys make, the keys of each, and the sets' sizes, largest first. */
function components(live: [string, KeyInfo][]) {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let y = x;
    while (y !== r) {
      const n = parent.get(y)!;
      parent.set(y, r);
      y = n;
    }
    return r;
  };
  for (const [, k] of live) {
    let first: string | undefined;
    for (const b of k.lots) {
      if (!parent.has(b)) parent.set(b, b);
      if (first === undefined) {
        first = b;
        continue;
      }
      const ra = find(first),
        rb = find(b);
      if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
    }
  }
  const groups = new Map<string, string[]>();
  for (const b of parent.keys()) {
    const r = find(b);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = []));
    g.push(b);
  }
  const keysOf = new Map<string, [string, KeyInfo][]>();
  for (const e of live) {
    const r = find(e[1].lots.values().next().value!);
    let l = keysOf.get(r);
    if (!l) keysOf.set(r, (l = []));
    l.push(e);
  }
  const sizes = [...groups.values()].map((g) => g.length).sort((a, b) => b - a);
  return { groups, keysOf, find, sizes };
}

/** One- and two-family homes, co-ops, condominiums and public lots carry no keys and join no network. */
export function eligible(l: LotFact) {
  if (l.u === 1 || l.u === 2 || l.lu === "1") return false;
  const c = up(l.c);
  if (/^[ABR]/.test(c) || ["C6", "C8", "D0", "D4"].includes(c)) return false;
  const o = up(l.o);
  if (COOP.test(orgKey(o)) || PUBLIC.test(o) || TRUSTEE.test(o)) return false;
  return true;
}

/** A lot whose own address may be shown as a business address: three or more homes, or not residential. */
export const publicAddress = (l: LotFact) =>
  (l.u ?? 0) >= 3 || ((l.u ?? 0) === 0 && !!l.lu && !["1", "2"].includes(l.lu));

/** PLUTO's "350 5 AVENUE" as an address key with the lot's ZIP. */
export function plutoAddressKey(a: string | null, z: string | null) {
  const m = /^(\d[0-9A-Z]*(?:-\d+[A-Z]?)?)\s+(.+)$/.exec(up(a));
  return m ? addressKey(m[1], m[2], z) : null;
}

const personName = (c: Contact) => {
  const f = up(c.first).replace(/[^A-Z]/g, "");
  const l = up(c.last).replace(/[^A-Z]/g, "");
  return f && l.length >= 2 ? `${f} ${l}` : null;
};

interface KeyInfo {
  kind: KeyKind;
  lots: Set<string>;
  /** Organization spellings and address spellings, with how often each was seen. */
  spell: Map<string, number>;
  /** Distinct person keys on the registrations that carry this address. */
  people?: Set<string>;
  /** For a person key, the address key they were seen at. */
  at?: string;
  /** For a deed key: the lots the deeds were recorded on (what it shows, and its weight as a bridge), and the grantee's spellings. */
  deedLots?: Set<string>;
  to?: Map<string, number>;
}

export interface Network {
  id: string;
  /** The key the network is named after ("org:..." or "addr:..."), for a stable id. */
  anchor: string;
  name: string;
  lots: string[];
  /** Keys that link at least two of its lots, with the lots that carry each. */
  keys: {
    key: string;
    kind: KeyKind;
    label: string | null;
    hidden?: "person" | "home";
    to?: string;
    lots: string[];
  }[];
  /** Named after a business address rather than an organization. */
  office?: true;
  /** Every organization named on its lots, most lots first. */
  orgs: [string, number][];
  /** Each lot's own organization (its HPD corporate owner, else its PLUTO owner), when there is one. */
  lotOrg: Map<string, string>;
}

export interface Resolved {
  networks: Network[];
  stats: {
    lots: number;
    eligible: number;
    keys: Record<KeyKind, number>;
    droppedAddresses: number;
    droppedBroad: number;
    cutBridges: number;
    largest: number;
  };
}

/**
 * The networks. `hash` turns a person's name and ZIP into an opaque key; the caller salts it and
 * keeps the salt in memory. `id` turns an anchor key into the network's public id.
 */
export function resolve(
  facts: Map<string, LotFact>,
  contacts: Contact[],
  hash: (s: string) => string,
  id: (anchor: string) => string,
  deeds: Deed[] = [],
): Resolved {
  const keys = new Map<string, KeyInfo>();
  const regPeople = new Map<string, Set<string>>();
  const regAddrs = new Map<string, Set<string>>();
  const ok = new Map<string, boolean>();
  const isOk = (bbl: string) => {
    let v = ok.get(bbl);
    if (v === undefined) {
      const f = facts.get(bbl);
      v = !!f && eligible(f);
      ok.set(bbl, v);
    }
    return v;
  };
  const add = (key: string, kind: KeyKind, bbl: string, spelling?: string) => {
    let k = keys.get(key);
    if (!k) keys.set(key, (k = { kind, lots: new Set(), spell: new Map() }));
    k.lots.add(bbl);
    if (spelling) k.spell.set(spelling, (k.spell.get(spelling) ?? 0) + 1);
  };

  // A registration whose corporate owner reads as a co-op or a public body carries no keys at all.
  const skipReg = new Set<string>();
  for (const c of contacts) {
    if (c.type !== "CorporateOwner") continue;
    const k = orgKey(up(c.corp));
    if (COOP.test(k) || PUBLIC.test(up(c.corp)) || TRUSTEE.test(up(c.corp)))
      skipReg.add(c.reg);
  }

  const orgOf = new Map<string, string>();
  for (const c of contacts) {
    if (!OWNER_TYPES.has(c.type) || skipReg.has(c.reg) || !isOk(c.bbl))
      continue;
    if (c.type === "CorporateOwner" && c.corp && up(c.corp)) {
      const k = orgKey(c.corp);
      if (namesSomething(k)) {
        add(`org:${k}`, "org", c.bbl, up(c.corp).replace(/\s+/g, " "));
        orgOf.set(c.bbl, `org:${k}`);
      }
    }
    const ak = addressKey(c.house, c.street, c.zip);
    if (!ak) continue;
    add(
      `addr:${ak}`,
      "addr",
      c.bbl,
      `${up(c.house)} ${up(c.street).replace(/\s+/g, " ")}`,
    );
    let s = regAddrs.get(c.reg);
    if (!s) regAddrs.set(c.reg, (s = new Set()));
    s.add(`addr:${ak}`);
    if (PERSON_TYPES.has(c.type)) {
      const n = personName(c);
      if (n) {
        // The same name at the same business address: one person, as far as the records can tell.
        const pk = `person:${hash(`${n}|${ak}`)}`;
        add(pk, "person", c.bbl);
        keys.get(pk)!.at = `addr:${ak}`;
        let p = regPeople.get(c.reg);
        if (!p) regPeople.set(c.reg, (p = new Set()));
        p.add(pk);
      }
    }
  }
  // PLUTO's owner of record, when it reads as an organization, links lots HPD does not register.
  for (const f of facts.values()) {
    if (!f.o || !isOk(f.bbl)) continue;
    const o = up(f.o);
    const k = orgKey(o);
    if (NO_OWNER.test(o) || !ORG.test(k) || TRUSTEE.test(o)) continue;
    if (!namesSomething(k)) continue;
    add(`org:${k}`, "org", f.bbl, o);
    if (!orgOf.has(f.bbl)) orgOf.set(f.bbl, `org:${k}`);
  }
  // Nominal deeds between two organizations join both organizations' lots and the deed's own lot.
  // Only lots that may carry keys count, and a deed between two spellings of one name adds nothing.
  for (const d of deeds) {
    if (!isOk(d.bbl)) continue;
    const a = orgKey(d.grantor),
      b = orgKey(d.grantee);
    if (a === b || !namesSomething(a) || !namesSomething(b)) continue;
    const key = `deed:${a}>${b}`;
    let k = keys.get(key);
    if (!k)
      keys.set(
        key,
        (k = {
          kind: "deed",
          lots: new Set(),
          spell: new Map(),
          deedLots: new Set(),
          to: new Map(),
        }),
      );
    k.deedLots!.add(d.bbl);
    k.spell.set(d.grantor, (k.spell.get(d.grantor) ?? 0) + 1);
    k.to!.set(d.grantee, (k.to!.get(d.grantee) ?? 0) + 1);
  }
  for (const [key, k] of keys) {
    if (k.kind !== "deed") continue;
    for (const l of k.deedLots!) k.lots.add(l);
    for (const o of key.slice(5).split(">"))
      for (const l of keys.get(`org:${o}`)?.lots ?? []) k.lots.add(l);
  }
  // Which people stand behind each address.
  for (const [reg, addrs] of regAddrs) {
    const ppl = regPeople.get(reg);
    if (!ppl) continue;
    for (const a of addrs) {
      const k = keys.get(a)!;
      k.people ??= new Set();
      for (const p of ppl) k.people.add(p);
    }
  }

  /** An address that serves many owners: a management firm, a law office, a registered agent. */
  const firm = (k: KeyInfo | undefined) => {
    const ppl = k?.people?.size ?? 0;
    return (
      ppl > RULES.addrMaxPeople &&
      !(
        ppl <= RULES.addrMaxPrincipals &&
        k!.lots.size >= ppl * RULES.addrLotsPerPerson
      )
    );
  };
  let droppedAddresses = 0,
    droppedBroad = 0;
  let live: [string, KeyInfo][] = [];
  for (const [key, k] of keys) {
    if (k.lots.size < 2) continue;
    if (k.kind === "addr" && firm(k)) {
      droppedAddresses++;
      continue;
    }
    if (
      k.kind === "person" &&
      firm(keys.get(k.at!)) &&
      k.lots.size > RULES.firmPersonLots
    ) {
      droppedBroad++;
      continue;
    }
    if (k.lots.size > RULES.maxKeyLots) {
      droppedBroad++;
      continue;
    }
    live.push([key, k]);
  }

  // Connected sets of lots, then cut weak bridges: a key on a few lots that alone holds two sizable
  // groups together is how two landlords get merged (a sold building still registered to the old
  // owner, a typo shared by two LLCs). Cut it and look again, until nothing changes.
  let { groups, keysOf } = components(live);
  let cutBridges = 0;
  for (let pass = 0; pass < 6; pass++) {
    const cut = new Set<string>();
    for (const [r, ks] of keysOf) {
      if ((groups.get(r)?.length ?? 0) < 2 * RULES.bridgeSide) continue;
      for (const [key, k] of ks) {
        if ((k.deedLots ?? k.lots).size > RULES.bridgeKeyLots) continue;
        const sizes = components(
          ks.filter(([x]) => x !== key && !cut.has(x)),
        ).sizes;
        if ((sizes[1] ?? 0) >= RULES.bridgeSide) {
          cut.add(key);
          break;
        }
      }
    }
    if (!cut.size) break;
    cutBridges += cut.size;
    live = live.filter(([key]) => !cut.has(key));
    ({ groups, keysOf } = components(live));
  }

  // Addresses that may be shown: the address of a lot with three or more homes, or a non-residential lot.
  const shown = new Set<string>();
  for (const f of facts.values()) {
    if (!publicAddress(f)) continue;
    const k = plutoAddressKey(f.a, f.z);
    if (k) shown.add(`addr:${k}`);
  }
  const top = (m: Map<string, number>) =>
    [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ??
    null;

  const networks: Network[] = [];
  const used = new Set<string>();
  let largest = 0;
  for (const [r, lots] of groups) {
    if (lots.length < RULES.minLots) continue;
    if (!lots.some((b) => (facts.get(b)?.u ?? 0) >= RULES.minHomes)) continue;
    lots.sort(
      (a, b) =>
        (facts.get(b)?.u ?? 0) - (facts.get(a)?.u ?? 0) || (a < b ? -1 : 1),
    );
    largest = Math.max(largest, lots.length);
    const lotSet = new Set(lots);
    const ks = (keysOf.get(r) ?? [])
      .map(([key, k]) => {
        const label = k.kind === "person" ? null : top(k.spell);
        const hidden =
          k.kind === "person"
            ? ("person" as const)
            : k.kind === "addr" && !shown.has(key)
              ? ("home" as const)
              : undefined;
        const to = k.to ? top(k.to) : null;
        const on = k.deedLots
          ? [...k.deedLots].filter((b) => lotSet.has(b))
          : [...k.lots];
        return {
          key,
          kind: k.kind,
          label: hidden ? null : label,
          ...(hidden ? { hidden } : {}),
          ...(to ? { to } : {}),
          lots: on.sort(),
        };
      })
      .sort(
        (a, b) => b.lots.length - a.lots.length || (a.key < b.key ? -1 : 1),
      );
    const lotOrg = new Map<string, string>();
    const orgN = new Map<string, number>();
    for (const b of lots) {
      const ok = orgOf.get(b);
      const label = ok ? top(keys.get(ok)!.spell) : null;
      if (!label) continue;
      lotOrg.set(b, label);
      orgN.set(label, (orgN.get(label) ?? 0) + 1);
    }
    const orgs = [...orgN].sort(
      (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1),
    );
    // Named after the organization on most lots, unless a shown business address links many more:
    // a landlord with a hundred one-building LLCs is better known by its office.
    const named = ks.find((k) => k.kind === "org" && k.label);
    const office = ks.find((k) => k.kind === "addr" && k.label);
    const byOffice =
      !!office && (!named || office.lots.length >= 3 * named.lots.length);
    const anchor = byOffice
      ? office!.key
      : named
        ? named.key
        : `addr:${plutoAddressKey(facts.get(lots[0]!)?.a ?? null, facts.get(lots[0]!)?.z ?? null) ?? lots[0]}`;
    const name = byOffice
      ? office!.label!
      : (named?.label ?? facts.get(lots[0]!)?.a ?? lots[0]!);
    let nid = id(anchor);
    for (let i = 1; used.has(nid); i++) nid = id(`${anchor}#${i}`);
    used.add(nid);
    networks.push({
      id: nid,
      anchor,
      name,
      lots,
      keys: ks,
      orgs,
      lotOrg,
      ...(byOffice ? { office: true } : {}),
    });
  }
  networks.sort(
    (a, b) => b.lots.length - a.lots.length || (a.id < b.id ? -1 : 1),
  );
  const count = (k: KeyKind) => live.filter(([, x]) => x.kind === k).length;
  return {
    networks,
    stats: {
      lots: facts.size,
      eligible: [...facts.values()].filter(eligible).length,
      keys: {
        org: count("org"),
        addr: count("addr"),
        person: count("person"),
        deed: count("deed"),
      },
      droppedAddresses,
      droppedBroad,
      cutBridges,
      largest,
    },
  };
}
