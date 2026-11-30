// Stacked searches (Andrew, Nov 30: "People just would want to search and then add another search on
// top of their previous one"). With a measure on the map for one place, a new search for another
// measure, with no other place named, is added beside it instead of replacing it. "Start over" and
// the × on each chip take it apart again.
import { LAYER_INFO } from "@bludhaven/catalog";
import { parseSel, type LayerId, type MeasureRef, type ViewSearch } from "@bludhaven/schema";
import type { Parsed } from "./parse";
import type { Places } from "./data";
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

/**
 * Every measure a parsed search names ("rats, noise and heat"): the ones the map can line up, in
 * order. One measure, or none, is not a list.
 */
export function measuresAsked(p: Parsed): MeasureRef[] | undefined {
  const { layers: _l, cat: _c, ...rest } = p.patch;
  if (!p.measures || p.compare || p.set || p.refersBack) return undefined;
  if (Object.keys(rest).some((k) => k !== "lens" && k !== "dollars")) return undefined;
  const refs = p.measures.filter((m) => m.dataset !== "rent" && LAYER_INFO[m.dataset as LayerId]?.overlay) as MeasureRef[];
  return refs.length > 1 ? refs : undefined;
}

/**
 * The place on screen: the one selected area, else the focus. A neighborhood in parts ("Astoria" is
 * QN0103+QN0104, QA-156) counts when every part is known, under the parts' shared name.
 */
export function shownPlace(now: Pick<ViewSearch, "sel" | "focus">, places: Places | undefined): Parsed["place"] {
  const ref = now.sel.length === 1 ? now.sel[0] : now.focus && !now.focus.includes(",") ? now.focus : undefined;
  const [kind, id] = (ref ?? "").split(":") as [string, string | undefined];
  const t = kind === "tract" && id ? places?.tract[id] : undefined;
  if (t) return { kind: "tract", id: id!, name: `${t[0]}, ${t[2]}`, center: [t[3], t[4]] };
  const parts = kind === "nta" && id ? id.split("+").map((x) => places?.nta[x]) : [];
  const n = parts[0];
  if (!n || parts.some((x) => !x)) return undefined;
  const name = parts.length > 1 ? n[0].replace(/\s*\([^)]*\)\s*$/, "") : n[0];
  return { kind: "nta", id: id!, name, center: [n[2], n[3]] };
}

/** The place a search is about: the one it names, else, for a measure asked alone, the place on screen (QA-156). */
export function placeOf(p: Parsed, shown: Parsed["place"]): Parsed["place"] {
  return p.place ?? (shown && (measuresAsked(p) || measureAsked(p)) ? shown : undefined);
}

/** What a search adds: every measure it names, or its one measure. */
const asked = (p: Parsed): MeasureRef[] => measuresAsked(p) ?? (measureAsked(p) ? [measureAsked(p)!] : []);

/** Measures past the cap, by name, so none is dropped without a word. */
export type Stacked = { refs: MeasureRef[]; focus: string; dropped?: MeasureRef[] } | { full: true };

/**
 * A new search stacks onto the view when a measure is on the map for a place and the search names one
 * other measure, for no other place. Undefined: it is a new question, as before.
 */
export function stackOnto(now: Now, p: Parsed, ntaOf: (tract: string) => string | undefined): Stacked | undefined {
  const more = asked(p);
  const several = more.length > 1;
  // A search naming several measures for a place lines them all up there, stacked on nothing.
  const ownNta = p.place?.kind === "nta" ? p.place.id : p.place?.kind === "tract" ? ntaOf(p.place.id) : undefined;
  const own = several && ownNta ? `nta:${ownNta}` : undefined;
  const have = own ? [] : measuresOn(now);
  const focus = own ?? stackPlace(now, ntaOf);
  if (!more.length || !focus || (!have.length && !several)) return undefined;
  if (!own && p.place && !(p.place.kind === "nta" && focus === `nta:${p.place.id}`)) return undefined;
  const same = (a: MeasureRef, b: MeasureRef) => refKey(a) === refKey(b) || (!a.cat && !b.cat && a.dataset === b.dataset);
  const next = more.filter((m) => !have.some((r) => same(r, m)));
  if (!next.length) return undefined;
  if (have.length >= MAX_MEASURES) return { full: true };
  const all = [...have, ...next];
  const refs = all.slice(0, MAX_MEASURES);
  const dropped = all.slice(MAX_MEASURES);
  return { refs, focus, ...(dropped.length ? { dropped } : {}) };
}
