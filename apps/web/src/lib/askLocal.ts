// Questions Ask answers from the screen and the address index, with no model call (ADR 0015):
// a building named by its address, "this building" when one is on screen, and two addresses to
// compare. Each becomes a query on lot entities (`op=profile&e=lot:…&m=@home`, or `op=compare`).
import { serializeQuery, type EntityRef, type Query, type ViewSearch } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { bblOfAddress } from "./building";
import { profileQuestion } from "./profile";

const SUFFIX = "st|street|ave|avenue|av|blvd|boulevard|rd|road|pl|place|dr|drive|ln|lane|ct|court|ter|terrace|pkwy|parkway|way|sq|square|plaza|tpke|turnpike|hwy|highway|loop|row|walk|crescent";
/** A house number and a street: "475 Tompkins Ave", "30-12 31st St", "1 Broadway". */
const ADDRESS_RE = new RegExp(String.raw`\b(\d+[A-Za-z]?(?:-\d+)?\s+(?:(?:[NSEW]\.?|north|south|east|west)\s+)?(?:broadway|bowery|(?:[A-Za-z0-9.'-]+\s+){1,4}?(?:${SUFFIX})))\b\.?`, "gi");

/** Up to `max` addresses in a question, in the order asked. */
export function addressesIn(q: string, max = 4): string[] {
  const out: string[] = [];
  for (const m of q.matchAll(ADDRESS_RE)) {
    const a = m[1]!.replace(/\s+/g, " ").trim();
    // "2019 to 2024 rent" or "311 complaints on 5th Ave" is not an address.
    if (/^(19|20)\d\d\s/.test(a) || /^311\s/.test(a)) continue;
    if (!out.some((x) => x.toLowerCase() === a.toLowerCase())) out.push(a);
    if (out.length >= max) break;
  }
  return out;
}

const THIS_LOT_RE = /\b(this|my|our|the|that) (building|address|apartment|apt|place|block|street|landlord|owner)\b|\bnext door\b|\bwho owns (it|this)\b/i;
/** The question is about the building on screen. */
export const asksThisLot = (q: string) => THIS_LOT_RE.test(q);

const COMPARE_RE = /\b(compare|vs\.?|versus|or|better|which (one|is))\b/i;

export const lotQuery = (bbls: string[]): Query => ({
  op: bbls.length > 1 ? "compare" : "profile",
  entities: bbls.map((id): EntityRef => ({ kind: "lot", id })),
  measures: [{ preset: "home" }],
  time: { kind: "latest" },
  norm: { kind: "raw" },
});

/**
 * What a building question needs before it can open, decided without the network: the addresses
 * to resolve, or the lot already on screen. Undefined when the question is not about a building.
 */
export function lotPlan(q: string, onScreen: string | undefined): { addresses: string[] } | { bbls: string[] } | undefined {
  const a = addressesIn(q);
  if (a.length >= 2 && COMPARE_RE.test(q)) return { addresses: a.slice(0, 4) };
  if (a.length === 1) return { addresses: a };
  if (!a.length && onScreen && asksThisLot(q)) return { bbls: [onScreen] };
  return undefined;
}

const LANDLORD_Q = /\b(worst|bad|most|top|biggest|which)\b.*\b(landlords?|owners?|management compan(?:y|ies)|property managers?)\b/i;
/** The landlords index's measures, by the words that ask for them. */
export function landlordMeasure(q: string): string | undefined {
  if (!LANDLORD_Q.test(q) || /\b(this|my|our)\b/i.test(q)) return undefined;
  const s = q.toLowerCase();
  return /evict/.test(s) ? "evict" : /court|litigat|harass|su(e|ed|ing)\b/.test(s) ? "litig" : /complain/.test(s) ? "hpdcomp" : "hpdviol";
}
export const landlordQuery = (cat: string): Query => ({ op: "rank", entities: [], measures: [{ dataset: "landlords", cat }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } });

/**
 * The answer to a question Ask can give from the screen alone: a profile of the place on screen,
 * or the home view for the buildings asked about. Undefined sends the question to the models,
 * as does an address the index can't find. Loaded only when a question is asked.
 */
export async function localRoute(q: string, c: { search: Pick<ViewSearch, "sel" | "focus">; boot: Boot; building?: string; canCompare: boolean; signal: AbortSignal; onStep: (s: string) => void }):
  Promise<{ kind: "query"; query: Query } | { kind: "href"; href: string } | undefined> {
  const prof = profileQuestion(q, c.search);
  if (prof) return { kind: "query", query: prof };
  const lm = c.boot.root.datasets.landlords ? landlordMeasure(q) : undefined;
  if (lm) return { kind: "query", query: landlordQuery(lm) };
  const plan = c.canCompare && c.boot.root.datasets.buildings ? lotPlan(q, c.building) : undefined;
  if (!plan) return undefined;
  c.onStep("addresses" in plan ? "Finding the address in the city's address points" : "Reading the building on screen");
  const bbls = "bbls" in plan ? plan.bbls : await Promise.all(plan.addresses.map((a) => bblOfAddress(c.boot, a, c.signal).catch(() => undefined)));
  if (bbls.some((b) => !b)) return undefined;
  const sq = serializeQuery(lotQuery(bbls as string[]));
  return { kind: "href", href: `/compare?${new URLSearchParams({ e: sq.e! })}` };
}
