// How an owner network's link keys read on a page (ADR 0013). People are never named: a person key
// reads as "a head officer", and an address that may be a home reads as withheld.
import type { NetworkKey } from "@bludhaven/schema/owners";
import { prettyAddress, prettyOwner } from "../dossier/format";

/** "Corporate owner Acme 1 LLC", "Business address 185 Madison Avenue", "A head officer or owner (name not shown)". */
export function keyText(k: NetworkKey) {
  if (k.k === "org")
    return `Owner named ${k.label ? prettyOwner(k.label) : "(not shown)"}`;
  if (k.k === "addr")
    return k.label
      ? `Business address ${prettyAddress(k.label)}`
      : "A business address (not shown; it may be a home)";
  if (k.k === "deed")
    return `A deed for $100 or less from ${k.label ? prettyOwner(k.label) : "one company"} to ${k.to ? prettyOwner(k.to) : "another"}`;
  return "A head officer or owner (name not shown)";
}

/** The short form for chips: "Acme 1 LLC", "185 Madison Avenue", "address withheld", "officer". */
export function keyChip(k: NetworkKey) {
  if (k.k === "org") return k.label ? prettyOwner(k.label) : "owner";
  if (k.k === "addr")
    return k.label ? prettyAddress(k.label)! : "address withheld";
  if (k.k === "deed")
    return k.to ? `deed to ${prettyOwner(k.to)}` : "nominal deed";
  return "officer, name withheld";
}

/** "Acme Management LLC" or "the office at 185 Madison Avenue". */
export function networkTitle(name: string, office: boolean) {
  return office ? `Office at ${prettyAddress(name)}` : prettyOwner(name);
}

/** One sentence on what joins a network: "12 shared owner names, 3 business addresses and 4 people". */
export function linkedBy(keys: NetworkKey[]) {
  const n = { org: 0, addr: 0, person: 0, deed: 0 };
  for (const k of keys) if (k.n >= 2 || (k.k === "deed" && k.n >= 1)) n[k.k]++;
  const parts = [
    n.org
      ? `${n.org} owner ${n.org === 1 ? "name" : "names"} on more than one lot`
      : "",
    n.addr
      ? `${n.addr} shared business ${n.addr === 1 ? "address" : "addresses"}`
      : "",
    n.person
      ? `${n.person} head ${n.person === 1 ? "officer or owner" : "officers or owners"} who sign for more than one lot`
      : "",
    n.deed
      ? `${n.deed} nominal ${n.deed === 1 ? "deed" : "deeds"} between its companies`
      : "",
  ].filter(Boolean);
  return parts.length <= 1
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export const BORO_NAME: Record<string, string> = {
  "1": "Manhattan",
  "2": "the Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};
