// How an owner network's link keys read on a page (ADR 0013). People are never named: a person key
// reads as "a head officer", and an address that may be a home reads as withheld.
import type { NetworkKey } from "@bludhaven/schema/owners";
import { prettyAddress, prettyOwner } from "../dossier/format";

/** "Corporate owner Acme 1 LLC", "Business address 185 Madison Avenue", "A head officer or owner (name not shown)". */
export function keyText(k: NetworkKey) {
  if (k.k === "org") return `Owner named ${k.label ? prettyOwner(k.label) : "(not shown)"}`;
  if (k.k === "addr") return k.label ? `Business address ${prettyAddress(k.label)}` : "A business address (not shown; it may be a home)";
  if (k.k === "deed") return `A deed for $100 or less from ${k.label ? prettyOwner(k.label) : "one company"} to ${k.to ? prettyOwner(k.to) : "another"}`;
  return "A head officer or owner (name not shown)";
}

/** The short form for chips: "Acme 1 LLC", "185 Madison Avenue", "address withheld", "officer". */
export function keyChip(k: NetworkKey) {
  if (k.k === "org") return k.label ? prettyOwner(k.label) : "owner";
  if (k.k === "addr") return k.label ? prettyAddress(k.label)! : "address withheld";
  if (k.k === "deed") return k.to ? `deed to ${prettyOwner(k.to)}` : "nominal deed";
  return "officer, name withheld";
}

/**
 * Column heads for the proof sheet, one per key in order: "Office", "Officer A", "Kew Gardens
 * Hills", "Deed". People and withheld addresses are numbered, never named.
 */
export function keyHeads(keys: NetworkKey[]) {
  let people = 0, offices = 0;
  return keys.map((k) => {
    if (k.k === "person") return `Officer ${String.fromCharCode(65 + Math.min(25, people++))}`;
    if (k.k === "addr" && !k.label) return offices++ ? `Office ${offices}` : "Office";
    if (k.k === "addr") return prettyAddress(k.label!) ?? "Office";
    if (k.k === "deed") return "Deed";
    return k.label ? prettyOwner(k.label).replace(/,?\s+(L\.?L\.?C\.?|INC\.?|CORP\.?|LP)$/i, "") : "Owner";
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
  return looksLikeAddress(name) ? "An unnamed landlord group" : prettyOwner(name);
}

/** Who a building's landlord is: its own owner of record first (audit M), else the network's name. */
export function landlordName(lotOwner: string | null | undefined, net: { name: string; office?: boolean } | null | undefined) {
  if (lotOwner && !looksLikeAddress(lotOwner)) return prettyOwner(lotOwner);
  return net ? networkTitle(net.name, net.office) : lotOwner ? "Owner not named" : null;
}

/** One sentence on what joins a network: "12 shared owner names, 3 business addresses and 4 people". */
export function linkedBy(keys: NetworkKey[]) {
  const n = { org: 0, addr: 0, person: 0, deed: 0 };
  for (const k of keys) if (k.n >= 2 || (k.k === "deed" && k.n >= 1)) n[k.k]++;
  const parts = [
    n.org ? (n.org === 1 ? "the same company name on several lots" : `${n.org} company names that each own several lots`) : "",
    n.addr ? (n.addr === 1 ? "a shared business address" : `${n.addr} shared business addresses`) : "",
    n.person ? (n.person === 1 ? "one officer who signs for several buildings" : `${n.person} officers who each sign for several buildings`) : "",
    n.deed ? (n.deed === 1 ? "a sale between its own companies" : `${n.deed} sales between its own companies`) : "",
  ].filter(Boolean);
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export const BORO_NAME: Record<string, string> = { "1": "Manhattan", "2": "the Bronx", "3": "Brooklyn", "4": "Queens", "5": "Staten Island" };
