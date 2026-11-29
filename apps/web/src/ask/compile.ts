// AskSpec → the app's own URL state, checked against the catalog. Whatever chose the spec (the
// decision model, the small model or a test), this is the only way an answer becomes a view, so a
// dataset, category or place the catalog lacks is an error with a reason, never a guess.
import { checkHeadline, parseSearch, serializeSearch, type Step, type ViewSearch } from "@bludhaven/schema";
import { parseQuestion } from "../lib/parse";
import type { AskCatalog } from "./catalog";

export interface AskSpec {
  dataset: string;
  cat?: string;
  /** A place phrase ("bed stuy", "queens"); resolved against the gazetteer. */
  place?: string;
  lens?: "amount" | "change";
  rank?: "top" | "bottom";
  year?: number;
  from?: number;
  level?: "tract" | "nta" | "zip";
  nycha?: "only" | "around" | "inside" | "outside" | "compare";
  view?: "map" | "chart" | "table";
  headline?: string;
}

export type Compiled =
  | { ok: true; search: Record<string, string | number>; headline: string; assumptions: string[]; followups: string[] }
  | { ok: false; error: string };

const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"];

export function resolvePlace(cat: AskCatalog, phrase: string) {
  const p = parseQuestion(` ${phrase} `, cat.places).place;
  return p && p.kind !== "address" ? p : undefined;
}

export function compile(cat: AskCatalog, spec: AskSpec, q: string): Compiled {
  const ds = cat.byId.get(spec.dataset);
  if (!ds) return { ok: false, error: `unknown dataset "${spec.dataset}"; use find_datasets` };
  if (spec.cat && !ds.categories.some((c) => c.key === spec.cat)) return { ok: false, error: `"${spec.cat}" is not a category of ${ds.id}; categories: ${ds.categories.map((c) => c.key).join(", ") || "none"}` };
  for (const y of [spec.year, spec.from]) if (y !== undefined && (y < ds.years[0] || y > ds.years[1])) return { ok: false, error: `${ds.name} covers ${ds.years[0]} to ${ds.years[1]}` };
  if (spec.level && !ds.levels.includes(spec.level)) return { ok: false, error: `${ds.id} has levels ${ds.levels.join(", ")}` };

  const raw: Record<string, unknown> = { q: q.slice(0, 200) };
  const place = spec.place ? resolvePlace(cat, spec.place) : undefined;
  if (spec.place && !place) return { ok: false, error: `no NYC place matches "${spec.place}"; use resolve_place` };
  if (place?.kind === "nta" || place?.kind === "borough") raw.focus = `${place.kind}:${place.id}`;
  else if (place?.kind === "tract") raw.sel = `tract:${place.id}`;
  const steps: Step[] = [];
  if (spec.nycha) {
    steps.push({ kind: "set", set: "nycha" });
    if (spec.nycha !== "only") {
      if (ds.id !== "rent") return { ok: false, error: "only rent can be measured around NYCHA so far" };
      steps.push({ kind: "measure", measure: "rent", rel: spec.nycha, ref: 0 });
    }
  }
  if (ds.id === "rent") {
    raw.layers = "rent,boro";
    raw.lens = spec.lens ?? (spec.from ? "change" : "amount");
  } else {
    raw.layers = `${ds.id},boro`;
    if (spec.cat) raw.cat = spec.cat;
  }
  if (spec.year) raw.year = spec.year;
  if (spec.from) raw.from = spec.from;
  if (spec.rank) raw.rank = spec.rank;
  // A focused place is drawn tract by tract, so a level only applies to citywide views.
  if (spec.level && !raw.focus && !raw.sel) raw.level = spec.level;
  if (spec.view && spec.view !== "map") raw.view = spec.view;
  const s: ViewSearch = { ...parseSearch(raw), steps };
  if (spec.nycha === "only") s.layers = ["rent", "boro"];

  // A label with a digit ("C1 walk-up") would read as a number in the headline, so it stays out of it.
  const catLabel = ds.categories.find((c) => c.key === spec.cat)?.label.toLowerCase().replace(/^.*\d.*$/, "") || undefined;
  const measure = ds.kind === "rent" ? (s.lens === "change" ? "change in typical rent" : "typical tract median rent") : `${catLabel ? `${catLabel} ` : ""}${ds.noun}`;
  let headline = spec.headline;
  if (headline) {
    const bad = checkHeadline(headline, [spec.year, spec.from].filter((y): y is number => !!y));
    if (bad) return { ok: false, error: `headline rejected: ${bad}. Use slots like {value}, {place}, {period}, {top}, {topValue}; never write numbers` };
  } else if (spec.nycha === "only") headline = "NYCHA developments in {place}.";
  else if (spec.nycha) headline = `{value} ${measure} in tracts ${spec.nycha === "compare" ? "near and away from" : spec.nycha} NYCHA developments, {period}.`;
  else if (spec.rank) headline = `${spec.rank === "top" ? "Most" : "Least"} ${measure} in {place}: {${spec.rank}}, at {${spec.rank}Value} ({period}).`;
  else headline = `{value} ${measure} in {place}, {period}.`;

  const assumptions: string[] = [];
  if (ds.kind === "rent") {
    assumptions.push("Typical tract: the median of tract medians");
    if (s.dollars === "real") assumptions.push("In 2025 dollars");
  } else assumptions.push(`Counted per ${s.level === "tract" ? "census tract" : s.level}, latest full year unless one is named`);
  if (place?.kind === "nta") assumptions.push("2020 neighborhood boundaries");

  const where = place?.name ?? "the city";
  const followups: string[] = [];
  if (!spec.rank) followups.push(`Where in ${place?.kind === "borough" ? place.name : place ? BOROUGHS.find((b) => place.name.includes(b)) ?? "the city" : "the city"} is it highest?`);
  if (ds.kind === "rent" && s.lens === "amount") followups.push(`How has rent changed in ${where} since 2010?`);
  if (ds.categories.length && !spec.cat) followups.push(`Only ${ds.categories[0]!.label.toLowerCase()} ${ds.noun} in ${where}`);
  return { ok: true, search: serializeSearch(s), headline, assumptions, followups: followups.slice(0, 3) };
}
