// AskSpec → the app's own URL state, checked against the catalog. Whatever chose the spec (the
// decision model, the small model or a test), this is the only way an answer becomes a view, so a
// dataset, category or place the catalog lacks is an error with a reason, never a guess.
import { cleanProse } from "./guard";
import { checkHeadline, MAX_SEL, parseSearch, serializeSearch, WHERE_CMPS, type Step, type ViewSearch, type WhereCmp } from "@bludhaven/schema";
import { parseQuestion } from "../lib/parse";
import type { AskCatalog, AskDataset } from "./catalog";
import { lowerName } from "../lib/lowerName";
import { askWords, type CompileWords, type Level } from "./words";
import type { Locale } from "../paraglide/runtime.js";

export interface AskSpec {
  dataset: string;
  cat?: string;
  /** A place phrase ("bed stuy", "queens"); resolved against the gazetteer. */
  place?: string;
  /** Two to four places side by side ("astoria vs long island city"): all neighborhoods or all boroughs. */
  places?: string[];
  lens?: "amount" | "change";
  rank?: "top" | "bottom";
  year?: number;
  from?: number;
  level?: "tract" | "nta" | "zip";
  nycha?: "only" | "around" | "inside" | "outside" | "compare";
  view?: "map" | "chart" | "table";
  headline?: string;
  /** A second dataset that picks the areas (ADR 0012): where it is highest, lowest, present, absent, or "vs". */
  join?: { dataset: string; cat?: string; lens?: "amount" | "change"; cmp: WhereCmp };
}

export type Compiled =
  | { ok: true; search: Record<string, string | number>; headline: string; assumptions: string[]; followups: string[] }
  | { ok: false; error: string };

/** Words for the areas a join picks: "with the most evictions", "where rent rose the most". */
function joinPhrase(cw: CompileWords, b: AskDataset, j: NonNullable<AskSpec["join"]>, what: string): string {
  if (j.cmp === "vs") return "";
  if (b.kind === "rent") return j.cmp === "top" || j.cmp === "bottom" ? cw.joinRent(j.cmp, j.lens !== "amount") : "";
  return cw.joinCount(j.cmp, what);
}

/** The finest level both datasets publish (or the one asked for, if both have it). */
export function joinLevel(a: AskDataset, b: AskDataset, asked?: string): "tract" | "nta" | "zip" | undefined {
  return (["tract", "nta", "zip"] as const).find((l) => (!asked || l === asked) && a.levels.includes(l) && b.levels.includes(l));
}

/** Check a join against the catalog; the error says what the model can do instead. */
function checkJoin(cat: AskCatalog, a: AskDataset, spec: AskSpec, level: string | undefined): string | undefined {
  const j = spec.join!;
  const b = cat.byId.get(j.dataset);
  if (!b) return `unknown join dataset "${j.dataset}"; use find_datasets`;
  if (!(WHERE_CMPS as readonly string[]).includes(j.cmp)) return `join cmp must be one of ${WHERE_CMPS.join(", ")}`;
  if (spec.nycha) return "a question joins NYCHA or a second dataset, not both";
  if (b.kind === "rent" && j.cat) return "rent has no categories; use join.lens (amount or change)";
  if (b.kind === "rent" && (j.cmp === "any" || j.cmp === "none")) return "every tract has rent; use cmp top, bottom or vs";
  if (j.cat && !b.categories.some((c) => c.key === j.cat)) return `"${j.cat}" is not a category of ${b.id}; categories: ${b.categories.map((c) => c.key).join(", ") || "none"}`;
  if (b.id === a.id && (j.cat ?? "") === (spec.cat ?? "") && (b.kind !== "rent" || (j.lens ?? "change") === (spec.lens ?? "amount")))
    return "a join needs two different datasets (or two categories of one)";
  if (!joinLevel(a, b, level)) return `${a.id} has ${a.levels.join(", ")} and ${b.id} has ${b.levels.join(", ")}${level ? ` (asked: ${level})` : ""}, with no level in common, so they cannot be joined`;
  return undefined;
}

const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"];

export function resolvePlace(cat: AskCatalog, phrase: string) {
  const p = parseQuestion(` ${phrase} `, cat.places).place;
  return p && p.kind !== "address" ? p : undefined;
}

/** A ranking asked of one tract ranks the tracts of its neighborhood: that neighborhood's id. */
export const rankNeighborhood = (cat: AskCatalog, spec: Pick<AskSpec, "rank">, place?: { kind: string; id: string }) =>
  spec.rank && place?.kind === "tract" ? cat.places.tract[place.id]?.[1] : undefined;

const RENT_Q = /\b(rents?|rental|rented|renting|expensive|cheap\w*|pricey|priciest)\b/i;
const SALE_Q = /\b(sales?|sold|sell|buy|bought|purchase|condos?|co-?ops?|home prices?|property values?|assess\w*|valuations?)\b/i;
const CHANGE_Q = /\b(rose|rise|risen|rising|grew|grow|growing|fell|fall|falling|drop\w*|chang\w*|increas\w*|decreas\w*|since|over time|trend\w*)\b/i;
const AFFORDABLE_Q = /\b(affordable|subsidi[sz]ed|income[- ]restricted|housing new york|lottery|lotteries|new homes?|units? built)\b/i;
/** Years the question names (1900 to 2099). */
const YEARS_Q = /\b(19\d{2}|20\d{2})\b/g;

/**
 * A year the question names that the dataset does not cover. The small model, told the year is out
 * of range, dropped it and answered for the latest year ("citi bike trips in 2024" showed 2025), so
 * this is a refusal instead. Joined questions are left alone: the year may be the other dataset's.
 */
export function yearOutside(cat: AskCatalog, spec: Pick<AskSpec, "dataset" | "join">, q: string): number | undefined {
  const ds = cat.byId.get(spec.dataset);
  if (!ds || spec.join) return undefined;
  return [...q.matchAll(YEARS_Q)].map((m) => Number(m[1])).find((y) => y < ds.years[0] || y > ds.years[1]);
}

/** Sale prices, condo comparables and assessments read like rent to a model, but are not. */
const SALE_LIKE = (id: string) => id === "sales" || /(^|-)(sales?|condo\w*|comparable\w*|assess\w*|valuation\w*)(-|$)/.test(id);

/** A question that says rent, and nothing about sales or subsidized housing, is answered with rent
 * whatever was picked. Clef read "rent inside NYCHA developments" as affordable housing. */
export function rentGuard(spec: AskSpec, q: string): AskSpec {
  const wrong = SALE_LIKE(spec.dataset) || (spec.dataset === "affordable" && !AFFORDABLE_Q.test(q));
  if (spec.join || !RENT_Q.test(q) || SALE_Q.test(q) || /affordable housing/i.test(q) || !wrong) return spec;
  const { cat: _c, ...rest } = spec;
  return { ...rest, dataset: "rent", lens: CHANGE_Q.test(q) ? "change" : "amount" };
}

/**
 * Plain 311 is only the total of every request by ZIP. A question that names a kind of complaint
 * ("noise complaints", "heat") is answered with 311 by type and that kind, whatever was picked.
 */
export function typeGuard(cat: AskCatalog, spec: AskSpec, q: string): AskSpec {
  const x = cat.byId.get("311x");
  if (spec.dataset !== "311" || !x) return spec;
  const t = ` ${q.toLowerCase().replace(/[^a-z ]+/g, " ")} `;
  // The label's first word is what people say: "noise", "heat", "illegal parking" → "illegal".
  const hit = x.categories.find((c) => c.key !== "other" && t.includes(` ${c.label.toLowerCase().split(/[\s/-]+/)[0]}`));
  return hit ? { ...spec, dataset: "311x", cat: hit.key } : spec;
}

/**
 * `l` is the asking page's language: every word compile writes (headline templates, notes and
 * follow-ups) is in it. A model's own headline is kept only in English, the language the model writes;
 * another language gets the template, which says the same for a single map view.
 */
const CATCH_ALL = /^(other|others|misc\w*|all|general)\b/i;
const LATIN_ONLY = /^[\p{Script=Latin}\P{L}]*$/u;

/**
 * A dataset of many kinds answered as a whole, or by its catch-all kind, when the question names
 * something none of its words cover: "fires in the Bronx" as every 311 request in the Bronx,
 * "fireworks complaints" as 311's "other". That is a wrong number, not a close dataset, so the model
 * is told to pick the kind the question names or to say what's nearest.
 */
export function wholeForPart(ds: AskDataset, spec: Pick<AskSpec, "cat">, q: string): string | undefined {
  // Five or more: kinds of a thing, not a split such as day and night.
  if (ds.categories.length < 5 || !LATIN_ONLY.test(q)) return undefined;
  const c = spec.cat === undefined ? undefined : ds.categories.find((k) => k.key === spec.cat);
  if (c && CATCH_ALL.test(c.label) && !/\bother\b/i.test(q))
    return `"${c.label}" is a catch-all, not what the question names; use the category it names, or refuse naming the nearest data`;
  if (spec.cat !== undefined && spec.cat !== "") return undefined;
  const one = (w: string) => w.replace(/(ies|es|s)$/, "");
  const own = new Set(([ds.name, ds.noun, ...ds.words].join(" ").toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).map(one));
  const asked = q.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  // A word of the dataset's, or one that starts like it ("complain" and "complaints").
  const covered = (w: string) => own.has(one(w)) || (w.length >= 5 && [...own].some((o) => o.length >= 5 && (o.startsWith(w) || w.startsWith(o))));
  if (asked.length === 0 || asked.some(covered)) return undefined;
  return `${ds.id} with no category counts every kind of ${ds.noun}, and the question names none of them; use the category it names, or refuse naming the nearest data`;
}

export function compile(cat: AskCatalog, spec0: AskSpec, q: string, l: Locale = "en"): Compiled {
  const cw = askWords(l).compile;
  const spec = typeGuard(cat, cat.byId.has("rent") ? rentGuard(spec0, q) : spec0, q);
  const ds = cat.byId.get(spec.dataset);
  if (!ds) return { ok: false, error: `unknown dataset "${spec.dataset}"; use find_datasets` };
  if (spec.cat && !ds.categories.some((c) => c.key === spec.cat)) return { ok: false, error: `"${spec.cat}" is not a category of ${ds.id}; categories: ${ds.categories.map((c) => c.key).join(", ") || "none"}` };
  for (const y of [spec.year, spec.from]) if (y !== undefined && (y < ds.years[0] || y > ds.years[1])) return { ok: false, error: `${ds.name} covers ${ds.years[0]} to ${ds.years[1]}` };
  if (spec.level && !ds.levels.includes(spec.level)) return { ok: false, error: `${ds.id} has levels ${ds.levels.join(", ")}` };

  const raw: Record<string, unknown> = { q: q.slice(0, 200) };
  const place = spec.place ? resolvePlace(cat, spec.place) : undefined;
  if (spec.place && !place) return { ok: false, error: `no NYC place matches "${spec.place}"; use resolve_place` };
  // A ranking can't be inside one tract ("highest noise complaints here" on a tract): it ranks the
  // tracts of that tract's neighborhood, which the headline then names.
  const nta = rankNeighborhood(cat, spec, place);
  if (nta) raw.focus = `nta:${nta}`;
  else if (place?.kind === "nta" || place?.kind === "borough") raw.focus = `${place.kind}:${place.id}`;
  else if (place?.kind === "tract") raw.sel = `tract:${place.id}`;
  // Places side by side: the same as shift-clicking them, so the dossier splits into columns.
  let compared: NonNullable<ReturnType<typeof resolvePlace>>[] = [];
  if (spec.places?.length) {
    if (spec.join || spec.nycha || spec.rank) return { ok: false, error: "places compares areas side by side; it does not combine with join, nycha or rank" };
    for (const ph of spec.places.slice(0, 4)) {
      const p = resolvePlace(cat, ph);
      if (!p) return { ok: false, error: `no NYC place matches "${ph}"; use resolve_place` };
      compared.push(p);
    }
    compared = [...new Map(compared.map((p) => [`${p.kind}:${p.id}`, p])).values()];
    if (compared.length < 2) return { ok: false, error: "places needs two different places" };
    if (compared.some((p) => p.kind !== compared[0]!.kind) || !["nta", "borough"].includes(compared[0]!.kind)) return { ok: false, error: "places must all be neighborhoods or all boroughs" };
    // A neighborhood split into parts ("Bedford-Stuyvesant") brings each part, up to four columns.
    raw.sel = compared.flatMap((p) => p.id.split("+").map((id) => `${p.kind}:${id}`)).slice(0, MAX_SEL).join(",");
    delete raw.focus;
  }
  const steps: Step[] = [];
  const jb = spec.join ? cat.byId.get(spec.join.dataset) : undefined;
  if (spec.join) {
    const bad = checkJoin(cat, ds, spec, spec.level && !raw.focus && !raw.sel ? spec.level : undefined);
    if (bad) return { ok: false, error: bad };
    const x = jb!.kind === "rent" ? (spec.join.lens ?? "change") : spec.join.cat;
    // Joined at the finest level both publish; a ZIP-only dataset makes the whole view ZIP codes.
    const jl = joinLevel(ds, jb!, spec.level && !raw.focus && !raw.sel ? spec.level : undefined)!;
    if (jl !== "tract") raw.joinLevel = jl;
    steps.push({ kind: "where", dataset: jb!.id, cmp: spec.join.cmp, ...(x ? { x } : {}) });
  }
  if (spec.nycha) {
    steps.push({ kind: "set", set: "nycha" });
    if (spec.nycha !== "only") {
      steps.push({ kind: "measure", measure: ds.id === "rent" ? "rent" : "layer", rel: spec.nycha, ref: 0 });
    }
  }
  if (ds.id === "rent") {
    raw.layers = "rent,boro";
    // A start year with change words is a change, even when a follow-up carried "amount" over from
    // the current view ("rent in Harlem", then "what about since 2010").
    raw.lens = spec.from && CHANGE_Q.test(q) ? "change" : (spec.lens ?? (spec.from ? "change" : "amount"));
  } else {
    raw.layers = `${ds.id},boro`;
    if (spec.cat) raw.cat = spec.cat;
  }
  if (spec.year) raw.year = spec.year;
  if (spec.from) raw.from = spec.from;
  // A dataset asked over time with no start year reads the last five full years (the trend layout).
  else if (ds.kind !== "rent" && !spec.rank && !spec.join && !spec.nycha && CHANGE_Q.test(q)) raw.from = Math.max(ds.years[0], ds.years[1] - 6);
  if (spec.rank) raw.rank = spec.rank;
  // A focused place is drawn tract by tract, so a level only applies to citywide views.
  if (spec.level && !raw.focus && !raw.sel) raw.level = spec.level;
  if (raw.joinLevel) { raw.level = raw.joinLevel; delete raw.joinLevel; }
  if (compared[0]?.kind === "nta" && ds.levels.includes("nta")) raw.level = "nta";
  if (spec.view && spec.view !== "map") raw.view = spec.view;
  const s: ViewSearch = { ...parseSearch(raw), steps };
  if (spec.nycha === "only") s.layers = ["rent", "boro"];

  // A label with a digit ("C1 walk-up") would read as a number in the headline, so it stays out of it.
  // A label like "Schools (K-12)" would put a bare number in the headline; drop its parenthesis.
  const plain = (x?: string) => x?.replace(/\s*\([^)]*\d[^)]*\)/g, "").replace(/^.*\d.*$/, "").trim().toLowerCase() || undefined;
  const rawLabel = ds.categories.find((c) => c.key === spec.cat)?.label;
  const catLabel = plain(rawLabel);
  const lens = ds.kind === "rent" ? (s.lens === "change" ? "change" : "amount") : undefined;
  const measure = lens ? (lens === "change" ? cw.rent.change : cw.rent.amount) : cw.count(ds.noun, catLabel, rawLabel);
  const jRaw = jb && spec.join?.cat ? jb.categories.find((c) => c.key === spec.join!.cat)?.label : undefined;
  const jCatLabel = plain(jRaw);
  const jMeasure = jb ? (jb.kind === "rent" ? (spec.join!.lens === "amount" ? cw.rent.joinAmount : cw.rent.joinChange) : cw.count(jb.noun, jCatLabel, jRaw)) : "";
  const lv: Level = s.level === "nta" ? "nta" : s.level === "zip" ? "zip" : "tract";
  // A joined answer always takes our own template: its slots are the join's, and a model's wording
  // of "where" and "elsewhere" is the part most likely to be wrong.
  let headline = jb || compared.length || l !== "en" ? undefined : spec.headline;
  if (headline) {
    const bad = checkHeadline(headline, [spec.year, spec.from].filter((y): y is number => !!y));
    if (bad) return { ok: false, error: `headline rejected: ${bad}. Use slots like {value}, {place}, {period}, {top}, {topValue}; never write numbers` };
    // Checked as it would be shown: cleanProse folds full-width letters and drops hidden characters
    // first, so a disguised name can't pass, and the cleaned text is what goes on.
    const shown = cleanProse(headline, 1000);
    if (!shown) return { ok: false, error: "headline rejected: it can't be shown as written (a model name, a link, markup or hidden characters). Write one plain sentence about the data with slots" };
    headline = shown;
  } else if (jb && spec.join!.cmp === "vs") headline = cw.vs(measure, jMeasure, lv);
  else if (jb) headline = cw.join(measure, ds.kind === "rent", lv, joinPhrase(cw, jb, spec.join!, jb.kind === "rent" ? "" : jMeasure));
  else if (compared.length) {
    // Neighborhoods are read whole (each one's own median), not as a typical tract.
    headline = cw.sideBySide(s.level === "nta" && lens ? (lens === "change" ? cw.rent.joinChange : cw.rent.joinAmount) : measure);
  }
  else if (spec.nycha === "only") headline = cw.nychaOnly;
  else if (spec.nycha) headline = cw.nycha(measure, spec.nycha);
  else if (spec.rank) headline = cw.rank(spec.rank === "top", measure, lens);
  else headline = cw.value(measure, lens);

  const n = cw.notes;
  const assumptions: string[] = [];
  if (ds.kind === "rent") {
    assumptions.push(n.typicalTract);
    if (s.dollars === "real") assumptions.push(n.dollars);
  } else assumptions.push(n.countedPer(s.level));
  if (s.from != null && !spec.from) assumptions.push(n.since(s.from));
  if (place?.kind === "nta") assumptions.push(n.boundaries);
  if (jb) {
    assumptions.push(n.joinedBy(lv));
    if (s.level === "zip" && place) assumptions.push(n.zipsAround(place.name));
    if (spec.join!.cmp === "top" || spec.join!.cmp === "bottom") assumptions.push(n.fifth(spec.join!.cmp === "top", lv, jMeasure));
    if (spec.join!.cmp === "vs") assumptions.push(n.spearman);
    if (/\bbuildings?\b/i.test(q)) assumptions.push(n.byTract);
  }

  if (compared.length) assumptions.push(n.compared(compared.map((p) => p.name), compared[0]!.kind === "nta"));
  const where = place?.name ?? cw.theCity;
  const f = cw.followups;
  const followups: string[] = [];
  if (jb && spec.join!.cmp !== "vs") followups.push(f.lineUp(measure, jMeasure));
  if (!spec.rank && f.highest) followups.push(f.highest(place?.kind === "borough" ? place.name : place ? BOROUGHS.find((b) => place.name.includes(b)) ?? cw.theCity : cw.theCity));
  if (ds.kind === "rent" && s.lens === "amount" && f.rentSince) followups.push(f.rentSince(where));
  if (ds.categories.length && !spec.cat && f.only) followups.push(f.only(`${lowerName(ds.categories[0]!.label)} ${ds.noun}`, where));
  return { ok: true, search: serializeSearch(s), headline, assumptions, followups: followups.slice(0, 3) };
}
