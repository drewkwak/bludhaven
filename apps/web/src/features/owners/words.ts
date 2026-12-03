// How an owner network's link keys read on a page (ADR 0013). People are never named: a person key
// reads as "a head officer", and an address that may be a home reads as withheld.
import type { NetworkKey } from "@bludhaven/schema/owners";
import { prettyAddress, prettyOwner } from "../dossier/format";
import { m } from "../../paraglide/messages.js";

/** "Corporate owner Acme 1 LLC", "Business address 185 Madison Avenue", "A head officer or owner (name not shown)". */
export function keyText(k: NetworkKey) {
  if (k.k === "org") return k.label ? m.side_owner_key_org({ name: prettyOwner(k.label) }) : m.side_owner_key_org_hidden();
  if (k.k === "addr") return k.label ? m.side_owner_key_addr({ address: prettyAddress(k.label) ?? k.label }) : m.side_owner_key_addr_hidden();
  if (k.k === "deed")
    return m.side_owner_key_deed({ from: k.label ? prettyOwner(k.label) : m.side_owner_key_deed_from(), to: k.to ? prettyOwner(k.to) : m.side_owner_key_deed_to() });
  return m.side_owner_key_person();
}

/** The short form for chips: "Acme 1 LLC", "185 Madison Avenue", "address withheld", "officer". */
export function keyChip(k: NetworkKey) {
  if (k.k === "org") return k.label ? prettyOwner(k.label) : m.side_owner_chip_owner();
  if (k.k === "addr") return k.label ? prettyAddress(k.label)! : m.side_owner_chip_addr();
  if (k.k === "deed") return k.to ? m.side_owner_chip_deed({ name: prettyOwner(k.to) }) : m.side_owner_chip_nominal();
  return m.side_owner_chip_person();
}

/**
 * Column heads for the proof sheet, one per key in order: "Office", "Officer A", "Kew Gardens
 * Hills", "Deed". People and withheld addresses are numbered, never named.
 */
export function keyHeads(keys: NetworkKey[]) {
  let people = 0, offices = 0;
  return keys.map((k) => {
    if (k.k === "person") return m.side_owner_head_officer({ letter: String.fromCharCode(65 + Math.min(25, people++)) });
    if (k.k === "addr" && !k.label) return offices++ ? m.side_owner_head_office_n({ n: String(offices) }) : m.side_owner_head_office();
    if (k.k === "addr") return prettyAddress(k.label!) ?? m.side_owner_head_office();
    if (k.k === "deed") return m.side_owner_head_deed();
    return k.label ? prettyOwner(k.label).replace(/,?\s+(L\.?L\.?C\.?|INC\.?|CORP\.?|LP)$/i, "") : m.side_owner_head_owner();
  });
}

const COMPANY = /\b(LLC|INC|CORP|CO|LP|LTD|ASSOC\w*|HDFC|REALTY|MGMT|MANAGEMENT|PROPERT\w*|HOLDINGS?|TRUST|PARTNERS|ASSOCIATES)\b\.?/i;

/** A street address rather than a company: "97-20 57TH AVENUE", "1200 GRAND CONCOURSE" (but not "1200 GRAND CONCOURSE LLC"). */
export const looksLikeAddress = (name: string) => /^\d+[A-Z]?(-\d+)?\s+\S/i.test(name.trim()) && !COMPANY.test(name);

/**
 * A landlord network's name: its organization ("Acme Management LLC"). An address is never a name
 * (QA-91, audit M): older sets named office networks by their address, and those read as unnamed.
 */
export function networkTitle(name: string, _office?: boolean) {
  return looksLikeAddress(name) ? m.side_owner_unnamed() : prettyOwner(name);
}

/** Who a building's landlord is: its own owner of record first (audit M), else the network's name. */
export function landlordName(lotOwner: string | null | undefined, net: { name: string; office?: boolean } | null | undefined) {
  if (lotOwner && !looksLikeAddress(lotOwner)) return prettyOwner(lotOwner);
  return net ? networkTitle(net.name, net.office) : lotOwner ? m.side_owner_not_named() : null;
}

/** One sentence on what joins a network: "12 shared owner names, 3 business addresses and 4 people". */
export function linkedBy(keys: NetworkKey[]) {
  const n = { org: 0, addr: 0, person: 0, deed: 0 };
  for (const k of keys) if (k.n >= 2 || (k.k === "deed" && k.n >= 1)) n[k.k]++;
  const parts = [
    n.org ? m.side_owner_link_org({ count: n.org, n: String(n.org) }) : "",
    n.addr ? m.side_owner_link_addr({ count: n.addr, n: String(n.addr) }) : "",
    n.person ? m.side_owner_link_person({ count: n.person, n: String(n.person) }) : "",
    n.deed ? m.side_owner_link_deed({ count: n.deed, n: String(n.deed) }) : "",
  ].filter(Boolean);
  return andList(parts);
}

/** "a, b and c" in the page's language (no serial comma in English, "y" in Spanish). */
export function andList(items: string[]) {
  return items.length <= 1 ? items.join("") : m.side_and({ a: items.slice(0, -1).join(", "), b: items[items.length - 1]! });
}

/** A borough by its BBL digit: "the Bronx" in a sentence; `short` drops the article for labels. */
export function boroName(digit: string, short = false): string | undefined {
  switch (digit) {
    case "1": return m.side_boro_1();
    case "2": return short ? m.side_boro_short_2() : m.side_boro_2();
    case "3": return m.side_boro_3();
    case "4": return m.side_boro_4();
    case "5": return m.side_boro_5();
    default: return undefined;
  }
}

