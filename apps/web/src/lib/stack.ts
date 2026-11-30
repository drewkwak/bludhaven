// Stacked searches (Andrew, Nov 30: "People just would want to search and then add another search on
// top of their previous one"). With a measure on the map for one place, a new search for another
// measure, with no other place named, is added beside it instead of replacing it. "Start over" and
// the × on each chip take it apart again.
import { LAYER_INFO } from "@bludhaven/catalog";
import { parseSel, type LayerId, type MeasureRef, type ViewSearch } from "@bludhaven/schema";
import type { Parsed } from "./parse";
import { measuresOf } from "./profileRef";
import { MAX_MEASURES, refKey } from "./measures";

type Now = Pick<ViewSearch, "query" | "layers" | "cat" | "focus" | "sel" | "rank">;

/** The measures on the map now: a stack, or the one dataset layer (rent is not a measure here). */
export function measuresOn(now: Now): MeasureRef[] {
  const several = measuresOf(now.query);
  if (several) return several;
  if (now.query) return [];
  const ds = now.layers.find((l) => l !== "rent" && l !== "boro" && LAYER_INFO[l]?.overlay);
  return ds ? [now.cat ? { dataset: ds, cat: now.cat } : { dataset: ds }] : [];
}

/** The place the stack is about: a focus, or the selected neighborhood, or a selected tract's neighborhood. */
export function stackPlace(now: Now, ntaOf: (tract: string) => string | undefined): string | undefined {
  if (now.focus?.startsWith("nta:")) return now.focus;
  const sel = now.sel.length === 1 ? parseSel(now.sel[0]!) : undefined;
  if (sel?.kind === "nta") return `nta:${sel.id}`;
  const nta = sel?.kind === "tract" ? ntaOf(sel.id) : undefined;
  return nta ? `nta:${nta}` : undefined;
}

/** The one measure a parsed search names on its own ("rats", "noise complaints"), if that is all it asks. */
export function measureAsked(p: Parsed): MeasureRef | undefined {
  const { layers, cat, ...rest } = p.patch;
  if (p.compare || p.set || p.refersBack || Object.keys(rest).length) return undefined;
  const ds = (layers ?? []).filter((l: LayerId) => l !== "boro");
  if (ds.length !== 1 || ds[0] === "rent" || !LAYER_INFO[ds[0]!]?.overlay) return undefined;
  return cat ? { dataset: ds[0]!, cat } : { dataset: ds[0]! };
}

export type Stacked = { refs: MeasureRef[]; focus: string } | { full: true };

/**
 * A new search stacks onto the view when a measure is on the map for a place and the search names one
 * other measure, for no other place. Undefined: it is a new question, as before.
 */
export function stackOnto(now: Now, p: Parsed, ntaOf: (tract: string) => string | undefined): Stacked | undefined {
  const next = measureAsked(p);
  const have = measuresOn(now);
  const focus = stackPlace(now, ntaOf);
  if (!next || !have.length || !focus) return undefined;
  if (p.place && !(p.place.kind === "nta" && focus === `nta:${p.place.id}`)) return undefined;
  if (have.some((r) => refKey(r) === refKey(next) || (!r.cat && !next.cat && r.dataset === next.dataset)))
    return undefined;
  if (have.length >= MAX_MEASURES) return { full: true };
  return { refs: [...have, next], focus };
}

/** The one overlay measure a parsed piece of a question names, whatever place it also names. */
function measureIn(p: Parsed): MeasureRef | undefined {
  if (p.compare || p.set) return undefined;
  const ds = (p.patch.layers ?? []).filter((l: LayerId) => l !== "boro" && l !== "rent" && LAYER_INFO[l]?.overlay);
  if (ds.length !== 1) return undefined;
  return p.patch.cat ? { dataset: ds[0]!, cat: p.patch.cat } : { dataset: ds[0]! };
}

/**
 * Several measures named in one question ("rats, noise complaints and heat complaints in Bed-Stuy"):
 * each piece between commas and "and" is read on its own, and two or more measures stack at once.
 * The place is the one the question names, or the one on the map. Undefined: not a list of measures.
 */
export function stackListed(
  now: Now, text: string, p: Parsed, parse: (piece: string) => Parsed, ntaOf: (tract: string) => string | undefined,
): Stacked | undefined {
  const pieces = text.split(/\s*(?:,|;|&|\+|\band\b|\bplus\b)\s*/i).filter((x) => x.trim());
  if (pieces.length < 2 || p.compare) return undefined;
  const refs: MeasureRef[] = [];
  for (const piece of pieces) {
    const r = measureIn(parse(piece));
    if (r && !refs.some((x) => refKey(x) === refKey(r))) refs.push(r);
  }
  if (refs.length < 2) return undefined;
  const focus = p.place ? (p.place.kind === "nta" ? `nta:${p.place.id}` : undefined) : stackPlace(now, ntaOf);
  if (!focus) return undefined;
  if (refs.length > MAX_MEASURES) return { full: true };
  return { refs, focus };
}
