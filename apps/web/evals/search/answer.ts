// One word for what a search ended up showing, so a list of searches can say what each should show.
import { parseQuery, serializeChain, serializeQuery, type Chain, type Query } from "@bludhaven/schema";
import { routeSearch, type Decision } from "../../src/features/search/route";
import type { Env } from "./harness";
import { freshSearch } from "./harness";
import { parseQuestion } from "../../src/lib/parse";
import type { Here } from "../../src/lib/handoff";

/**
 * building: a building's report or a fact about it · place: a place's page or map with no measure ·
 * area: a measure shaded over areas · dots: a list of places or records as dots with cards ·
 * help: the Free help layer · rank / compare / trend / verdict: those answers about places ·
 * page: another page (a study, the parking map, a station) · choose: "which one?" with choices ·
 * unread: "couldn't read that" · dont-have: says what isn't held and offers the nearest thing ·
 * need: asks for the building or place it needs · model: left to the written-answer model ·
 * chain: measures chained over a level of areas (C14), its steps as the URL writes them ·
 * say: any other line under the box.
 */
export type Kind =
  | "building"
  | "place"
  | "area"
  | "dots"
  | "help"
  | "rank"
  | "compare"
  | "trend"
  | "verdict"
  | "page"
  | "choose"
  | "unread"
  | "dont-have"
  | "need"
  | "model"
  | "chain"
  | "say";
export interface Got {
  kind: Kind;
  subject?: string;
  place?: string;
  rule: string;
  local?: string;
}

const DOTS = new Set(["kinds", "restaurants", "violence", "alpr", "crimetypes"]);
export function ofQuery(q: Query): Omit<Got, "rule"> {
  // The answer reaches the screen through the URL: a query its own URL can't read back shows nothing.
  const back = parseQuery(serializeQuery(q));
  if (!back || JSON.stringify(back.measures) !== JSON.stringify(q.measures)) return { kind: "say", subject: "unreadable-url" };
  const m = q.measures[0];
  const ds = m && "dataset" in m ? m.dataset : undefined;
  const subject = ds ? `${ds}${m && "cat" in m && m.cat ? `:${m.cat}` : ""}` : undefined;
  const e = q.entities;
  const place = e.length ? e.map((x) => `${x.kind}:${x.id}`).join("|") : undefined;
  if (ds === "ask") return { kind: (m as { cat?: string }).cat?.startsWith("missing") ? "dont-have" : "need", subject };
  if (e.some((x) => x.kind === "lot")) return { kind: "building", subject, place };
  if (q.op === "records" && ds && DOTS.has(ds)) return { kind: "dots", subject, place };
  if (q.op === "rank") return { kind: "rank", subject, place };
  if (q.op === "trend") return { kind: "trend", subject, place };
  if (q.op === "compare")
    return { kind: e.length === 1 || subject?.includes("verdict") ? "verdict" : "compare", subject, place };
  return { kind: "area", subject, place };
}

export function ofHref(href: string): Omit<Got, "rule"> {
  if (href.startsWith("/b/")) {
    const section = href.split("#")[1];
    return { kind: "building", place: `lot:${href.slice(3, 13)}`, ...(section ? { subject: section } : {}) };
  }
  if (href.startsWith("/z/")) return { kind: "place", place: `zip:${href.slice(3, 8)}` };
  const u = new URL(href, "http://x");
  const layers = u.searchParams.get("layers") ?? "";
  if (/\bhelp\b|restrooms/.test(layers))
    return { kind: "help", subject: `help:${u.hash.replace(/^#hk=/, "") || "all"}` };
  if (/\basp\b/.test(layers) || /subway|priority/.test(layers)) return { kind: "page", subject: layers };
  const focus = u.searchParams.get("focus") ?? undefined;
  if (layers) return { kind: "area", subject: layers.split(",")[0], place: focus };
  // The home view names the part it leads with (`at=flood`), which says what the page answers.
  const at = u.searchParams.get("at");
  return { kind: "page", subject: `${href.split("?")[0]}${at ? `#${at}` : ""}` };
}

/** "zip city liquor.food-and-beverage-business:raw:ge:40~noise311:d:show": level, scope and steps. */
function chainSubject(c: Chain): string {
  const u = serializeChain(c);
  return [u.grain ?? "auto", u.scope ?? "city", u.chain].join(" ");
}

const placeRef = (p: { kind: string; id: string }) => `${p.kind}:${p.id}`;
/** `here`: the page the search was typed on (lib/handoff), as its search bar hands it over. */
export async function answerOf(text: string, env: Env, here?: Here): Promise<Got> {
  const search = freshSearch();
  const d: Decision = await routeSearch(text, { boot: env.boot, places: env.places, search, hits: [], active: 0, recipes: process.env.ASK_RECIPES === "on", ...(here ? { here } : {}) });
  const rule = d.rule;
  switch (d.do) {
    case "page":
      return { rule, ...ofHref(d.href) };
    case "hit":
      return { rule, kind: d.hit.href ? "page" : "building", ...(d.hit.at ? { subject: d.hit.at } : {}) };
    case "biz":
      return { rule, kind: "building", subject: `biz:${d.id}` };
    case "choose":
      return { rule, kind: "choose" };
    case "people": {
      const l = d.landing;
      return {
        rule,
        kind: "place",
        subject: "people",
        place: l?.do === "place" ? placeRef(l.place) : l?.do === "nav" ? l.patch.sel?.join("|") : undefined,
      };
    }
    case "say":
      return { rule, kind: rule === "nonsense" || rule === "unread" ? "unread" : rule.startsWith("dont-have") || rule === "unread-part" ? "dont-have" : "say" };
    case "stack":
      if (d.patch.chain) return { rule, kind: "chain", subject: chainSubject(d.patch.chain) };
      return { rule, kind: "area", place: d.patch.focus };
    case "place":
    case "nav": {
      const patch = d.patch ?? {};
      if (patch.chain) return { rule, kind: "chain", subject: chainSubject(patch.chain) };
      const layers = (patch.layers ?? []).filter((l) => l !== "boro");
      const place = d.do === "place" ? placeRef(d.place) : patch.sel?.join("|");
      // "are evictions rising": the map's change lens is the trend.
      if (patch.lens === "change" && layers[0]) return { rule, kind: "trend", subject: layers[0], place };
      // An answer opened with the map ("noise complaints from 2016 to 2025"): what the answer is.
      if (patch.query && !patch.rank) return { rule, ...ofQuery(patch.query) };
      if (d.do === "nav" && d.compare && (patch.sel?.length ?? 0) > 1)
        return { rule, kind: "compare", subject: layers[0] ?? (patch.lens ? "rent" : undefined), place };
      // A rank asked of the map: places in order, on the measure shown (rent when none is named).
      if (patch.rank)
        return {
          rule,
          kind: "rank",
          subject: layers[0] ? `${layers[0]}${patch.cat ? `:${patch.cat}` : ""}` : "rent",
          place,
        };
      if (layers[0] === "dcwp" && patch.cat) return { rule, kind: "dots", subject: `dcwp:${patch.cat}`, place };
      if (layers.length || patch.query)
        return {
          rule,
          kind: "area",
          subject: layers[0] ? `${layers[0]}${patch.cat ? `:${patch.cat}` : ""}` : "query",
          place,
        };
      // No measure: the map's own, rent. With no place either, that is the citywide rent map shown
      // for words it didn't read, the fallback this list exists to catch.
      if (!place) return { rule, kind: "area", subject: "rent(fallback)" };
      return { rule, kind: "place", subject: "rent", place };
    }
    case "ask": {
      const { localRoute } = await import("../../src/lib/askLocal");
      // About the page it was typed on: that place on screen, as the workspace reads it (features/shell).
      const lot = here?.ref.startsWith("bbl:") ? here.ref.slice(4) : undefined;
      const onPage = here && d.about ? { search: { ...search, sel: [here.ref], focus: undefined }, ...(lot ? { building: lot, buildingName: here.label, about: true } : {}) } : { search };
      const r = await localRoute(d.text, {
        ...onPage,
        boot: env.boot,
        routes: { "/compare": 1, "/b/$bbl": 1 } as never,
        onStep: () => {},
      } as never).catch((e) => {
        return { kind: "error" as const, e: String(e) };
      });
      if (!r) return { rule, kind: "model" };
      if (r.kind === "error") return { rule, kind: "model", local: r.e };
      if (r.kind === "href") return { rule, local: "href", ...ofHref(r.href) };
      const got = ofQuery(r.query);
      // The restaurant list reads a neighborhood or tract from the words itself when it is given the city.
      const m = r.query.measures[0];
      if (m && "dataset" in m && m.dataset === "restaurants" && got.place === "city:nyc") {
        const p = parseQuestion(d.text, env.places).place;
        if (p?.kind === "nta" || p?.kind === "tract") got.place = `${p.kind}:${p.id}`;
      }
      return { rule, local: r.query.op, ...got };
    }
  }
}

/** What a search leaves on screen, as the grammar says it: the context a follow-up is read against. */
export async function queryAfter(text: string, env: Env): Promise<Query | undefined> {
  const { queryOf } = await import("@bludhaven/schema");
  const search = freshSearch();
  const d: Decision = await routeSearch(text, { boot: env.boot, places: env.places, search, hits: [], active: 0, recipes: process.env.ASK_RECIPES === "on" });
  if (d.do === "ask") {
    const { localRoute } = await import("../../src/lib/askLocal");
    const r = await localRoute(d.text, { search, boot: env.boot, routes: { "/compare": 1 } as never, onStep: () => {} } as never).catch(() => undefined);
    return r && r.kind !== "href" && "query" in r ? r.query : undefined;
  }
  if (d.do === "place" || d.do === "nav") {
    const focus = d.do === "place" ? `${d.place.kind}:${d.place.id}` : undefined;
    return queryOf({ ...search, ...d.patch, ...(focus ? { focus } : {}) });
  }
  return undefined;
}
