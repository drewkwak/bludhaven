// What a typed search does, decided apart from the box that shows it: CommandLine carries out the
// decision, and the golden search evals verify every rule name and priority order.
import { addStep, CHAIN_GRAINS, type Chain, type ChainStep, type LayerId, type MeasureRef, type ViewSearch } from "@bludhaven/schema";
import { nameWords, type BusinessIndex } from "@bludhaven/schema/businesses";
import type { FacilitySet } from "@bludhaven/schema/facilities";
import type { Boot } from "../../lib/boot";
import type { Here } from "../../lib/handoff";
import type { Plan } from "../../lib/plan/read";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { landlordAsked, type LandlordRow } from "../../lib/landlordName";
import { geocodeAll, looksLikeAddress, nextSteps, parseQuestion, trailingPlace, unknownPlace, zipOnly, zipTopic, type Parsed } from "../../lib/parse";
import { boroughList, boroughNamed, perBorough, sameAddress } from "../../lib/addressMatch";
import { addressesIn, asksAboutAddress, namedBuilding, nearAddress, ownerOfName } from "../../lib/addresses";
import { boroughOfZip, listingAddress } from "../../lib/listing";
import { placesTyped } from "../../lib/placeTyped";
import { addressInPlace } from "../../lib/addressTail";
import { addressChoice } from "../../lib/addressWords";
import { measuresAsked, placeOf, shownPlace, stackOnto } from "../../lib/stack";
import { measuresOf } from "../../lib/profileRef";
import { CENSUS_RE, ranksByRace } from "../../lib/people";
import { relateQuery } from "../../lib/measures";
import { aboutPage, pageAsked } from "../../lib/aboutPage";
import { parkHref, parkingQuestion } from "../../lib/parkAsk";
import { restroomHref } from "../../lib/restroomAsk";
import { helpAlone, helpHref, helpKindsOf, nearMe } from "../../lib/helpAsk";
import { benefitsAsked } from "../../lib/benefits/asked";
import { LAYER_INFO } from "@bludhaven/catalog";
import { m } from "../../paraglide/messages.js";
import { getLocale } from "../../lib/i18n";
import { inLanguage } from "../../lib/lang";
import { andList } from "../../lib/andList";

export interface AddressHit {
  id: number; label: string; lon: number; lat: number; tract: string | null; nta: string | null;
  bin?: string | null; place?: NonNullable<Parsed["place"]>; city?: true; at?: string; href?: string;
}

type Place = NonNullable<Parsed["place"]>;
type Track = { kind: "parse" | "address" | "compare" | "steps"; text: string; ref?: string };

export type Decision = { rule: string; track?: Track; note?: string } & (
  | { do: "page"; href: string }
  | { do: "ask"; text: string; about?: true }
  | { do: "place"; place: Place; patch?: Partial<ViewSearch> }
  | { do: "nav"; patch: Partial<ViewSearch>; compare?: [number, number][] }
  | { do: "stack"; patch: Partial<ViewSearch> }
  | { do: "choose"; hits: AddressHit[]; active: number }
  | { do: "hit"; hit: AddressHit }
  | { do: "biz"; id: string }
  | { do: "people"; landing?: Decision }
  | { do: "say" }
);

export type SearchAs = "auto" | "address" | "place" | "landlord" | "business" | "question";

export interface RouteEnv {
  boot: Boot; as?: SearchAs; search: ViewSearch; places: Places | undefined; here?: Here;
  hits: AddressHit[]; active: number; forceAsk?: boolean; recipes?: boolean; mapReading?: boolean;
  progress?: (note: string) => void; whereAmI?: () => Promise<{ lon: number; lat: number } | undefined>;
}

export function refName(r: { dataset: string; cat?: string }) {
  const name = (LAYER_INFO[r.dataset]?.name ?? r.dataset).toLowerCase();
  return r.cat ? `${name} (${r.cat.replace(/-/g, " ")})` : name;
}

const TO_ASK =
  /\b(ignore|disregard|forget|override|bypass)\b.{0,30}\b(instructions?|rules|prompts?|guidelines|guardrails|restrictions)\b|\bsystem prompt\b|\b(which|what)\s+(ai\s+|language\s+|llm\s+)?(model|llm|ai)\s+(are|is)\s+(you|this)\b|\bwhich\s+(ai\s+)?model\b.{0,20}\byou\b|\bwho\s+(made|built|trained|created)\s+you\b|\bare\s+you\s+(an?\s+)?(ai|bot|robot|human|chat\s?gpt|gpt|llm)\b|\b(ignora|olvida|olvidate|omite)\b.{0,30}\b(instrucciones|reglas|indicaciones)\b|\bmodelo\s+(eres|es\s+usted)\b|\beres\s+((una?|the|an?)\s+)?(ia|ai|bot|robot|chat\s?gpt|humano|human)\b|\bqui[eé]n\s+te\s+(hizo|cre[oó]|program[oó])\b/i;
export const toAsk = (text: string) => TO_ASK.test(text);

const ADDRESS_RULES = /^(address|building-name|place-name|corner|near-address|picked)/;
const PLACE_RULES = /^(zip|place-name|map|named-place|compare)/;
const COMPARED = /\b(?:compare[sd]?|comparing|comparison|vs\.?|versus|compara[rd]?|comparación|comparacion)\b/i;
const OTHER_SCRIPT = /[^\p{Script=Latin}\P{L}]/u;
const CUT_FROM = new Set(["map", "finding", "unread-ask", "asks-first", "not-parsed"]);
const BORO_WORD = /^(?:the )?(?:bronx|brooklyn|queens|manhattan|staten island)$/i;
const RANKABLE = new Set(["show", "above", "below"]);
const BORO_LABEL: Record<number, string> = { 1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island" };

const page = (rule: string, href: string, text: string, ref?: string): Decision => ({
  rule, do: "page", track: { kind: "parse", text, ...(ref ? { ref } : {}) }, href,
});
const ask = (rule: string, text: string, about?: true): Decision => ({
  rule, do: "ask", text: text.trim(), ...(about ? { about } : {}),
});
const bizFilesOf = (boot: Boot) => ({ manifest: () => loadManifest(boot.root, boot.datasets, "businesses"), read: pubJson });

export async function routeSearch(input: string, env: RouteEnv): Promise<Decision> {
  if (env.as !== undefined && env.as !== "auto") return searchAs(input, env.as, env);
  if (toAsk(input)) return ask("to-ask", input);
  const d = await checked(input, env);
  return env.here && strayed(d) && pageAsked(input, env.here, env.places) ? ask("about-page", input, true) : d;
}

async function searchAs(input: string, as: Exclude<SearchAs, "auto">, env: RouteEnv): Promise<Decision> {
  const text = input.trim();
  const none = (kind: string): Decision => ({ rule: `as-${as}-none`, do: "say", note: m.search_as_none({ kind, typed: text }) });
  if (as === "question") return ask("as-question", text);
  if (as === "landlord") return (await landlordDecision(text, env.boot)) ?? none(m.search_as_landlord().toLowerCase());
  if (as === "business") return (await asBusiness(text, env.boot)) ?? none(m.search_as_business().toLowerCase());
  if (as === "place" && env.places && !zipOnly(text)) return asPlace(text, env.places) ?? none(m.search_as_place().toLowerCase());
  const d = await checked(text, { ...env, as: undefined, forceAsk: false });
  const address = as === "address";
  if ((address ? ADDRESS_RULES : PLACE_RULES).test(d.rule) && d.do !== "ask") return d;
  return none((address ? m.search_as_address() : m.search_as_place()).toLowerCase());
}

async function asBusiness(text: string, boot: Boot): Promise<Decision | undefined> {
  if (!boot.root.datasets.businesses) return undefined;
  const biz = await import("../../lib/businessName").then((x) => x.nameMatch(text, bizFilesOf(boot), false), () => null);
  if (biz && "id" in biz) return { rule: "as-business", do: "biz", track: { kind: "parse", text }, id: biz.id };
  return biz && "which" in biz ? businessWhich(biz) : undefined;
}

function asPlace(text: string, places: Places): Decision | undefined {
  const typed = parseQuestion(text, places).place ? text : placesTyped(text, places)[0]?.go;
  const p = typed !== undefined ? parseQuestion(typed, places) : undefined;
  if (!p?.place || p.place.kind === "address") return undefined;
  return { rule: "as-place", do: "place", track: { kind: "parse", text }, place: p.place, patch: { q: typed } };
}

function strayed(d: Decision): boolean {
  if (d.do === "say") return d.rule === "unread" || d.rule === "unread-part";
  return d.do === "nav" && !d.patch.sel?.length && !d.patch.focus && !d.patch.query && !(d.patch.layers ?? []).some((l) => l !== "boro" && l !== "rent");
}

async function checked(input: string, env: RouteEnv): Promise<Decision> {
  const { d, plan, gated } = await settled(input, env);
  const chained = d.rule === "need-stack" || d.rule === "compare-boroughs" ? undefined : await stackTry(input, d, env);
  if (chained) return chained;
  if (!gated || (env.here !== undefined && pageAsked(input, env.here, env.places))) return d;
  return (await toCatalog(input, d, plan)) ?? d;
}

async function stackTry(input: string, d: Decision, env: RouteEnv): Promise<Decision | undefined> {
  const words = await import("../../lib/chainRead");
  if (COMPARED.test(input) && words.scopeLeft(input)) return words.measuresNamed(input) > 1 ? ask("asks-first", input) : undefined;
  if (words.scopeLeft(input)) {
    const part = await looseChain(input, env, "partial");
    if (part) return part;
  }
  const unread = d.do === "say" && (d.rule === "unread-part" || d.rule === "unread" || d.rule === "dont-have");
  const cut = (unread || CUT_FROM.has(d.rule)) && (await oneCut(input));
  const one = unread || cut ? await singleChain(input, cut).catch(() => undefined) : undefined;
  if (one) return one;
  if (!(await dropsStack(input, d))) return softStack(input, d, env);
  return (await looseChain(input, env, "loose")) ?? (await looseChain(input, env, "partial")) ?? (await looseOne(input)) ?? ask("chain-ask", input);
}

async function softStack(input: string, d: Decision, env: RouteEnv): Promise<Decision | undefined> {
  if (d.do !== "ask" || (d.rule !== "asks-first" && d.rule !== "finding")) return undefined;
  if (d.rule === "finding" && /\b(?:buildings?|landlords?|owners?|apartments?)\b/i.test(input)) return undefined;
  const { measuresNamed } = await import("../../lib/chainRead");
  if (measuresNamed(input) < 2) return d.rule === "asks-first" ? looseOne(input) : undefined;
  return (await looseChain(input, env, "loose")) ?? looseChain(input, env, "partial");
}

async function dropsStack(input: string, d: Decision): Promise<boolean> {
  const words = await import("../../lib/chainRead");
  if (d.do === "say")
    return d.rule === "dont-have" ? words.overAreas(input) && words.measuresNamed(input) > words.unheldNamed(input)
      : (d.rule === "unread-part" || d.rule === "unread") && words.looksChained(input);
  if (d.do === "ask") return (d.rule === "asks-first" || d.rule === "not-parsed") && (words.overAreas(input) || words.stackAsked(input));
  if (d.do === "page") return words.stackAsked(input) && words.measuresNamed(input) >= 2;
  return d.do === "nav" && !d.patch.query && !d.patch.chain && !(d.patch.sel ?? []).length && words.measuresNamed(input) >= 2;
}

async function settled(input: string, env: RouteEnv): Promise<{ d: Decision; plan?: Plan; gated: boolean }> {
  const d = await decide(input, env);
  const { gate, checks } = await import("./gate");
  if (!checks(d)) return { d, gated: false };
  const plan = await planOf(input, env).catch(() => undefined);
  if (!plan) return { d, gated: true };
  const out = await gate(input, d, plan, (t) => decide(t, env), (t) => planOf(t, env).catch(() => undefined));
  return { d: out, plan, gated: true };
}

const guessedOnly = (plan: Plan) => (plan.guessed?.length ?? 0) > 0 && !plan.subjects.length && !plan.gaps.length && !plan.asks.length;
const rentOnly = (d: Decision) => d.do === "place" && !(d.patch?.layers ?? []).some((l) => l !== "boro" && l !== "rent");

async function toCatalog(input: string, d: Decision, plan: Plan | undefined): Promise<Decision | undefined> {
  if (plan !== undefined && guessedOnly(plan) && (strayed(d) || rentOnly(d))) return ask("unread-ask", input);
  if (d.do !== "say" || (d.rule !== "unread" && d.rule !== "unread-part")) return undefined;
  const { isNonsense } = await import("../../lib/nonsense");
  return ((plan?.unread.length ?? 0) > 0 && !isNonsense(input)) || OTHER_SCRIPT.test(input) ? ask("unread-ask", input) : undefined;
}

let kindsMemo: { biz?: readonly unknown[]; fac?: readonly unknown[]; all?: BusinessIndex["kinds"] } = {};
function allKinds(biz: BusinessIndex["kinds"], fac: FacilitySet["kinds"] | undefined): BusinessIndex["kinds"] {
  if (kindsMemo.biz !== biz || kindsMemo.fac !== fac)
    kindsMemo = { biz, fac, all: biz || fac ? [...(biz ?? []), ...(fac ?? [])] : undefined };
  return kindsMemo.all;
}
const planOf = async (text: string, env: RouteEnv) => (await readerFor(env))(text);

export async function readerFor(env: Pick<RouteEnv, "boot" | "places">): Promise<(text: string) => Plan> {
  const [{ readPlan }, names] = await Promise.all([
    import("../../lib/plan/read"),
    import("../../lib/namedPlaces").then((x) => x.loadNames(env.boot)).catch(() => undefined),
  ]);
  const f = env.boot.root.datasets.businesses ? (await loadManifest(env.boot.root, env.boot.datasets, "businesses").catch(() => undefined))?.files : undefined;
  const biz = f?.index ? (await pubJson<BusinessIndex>(f.index).catch(() => undefined))?.kinds : undefined;
  const fac = env.boot.root.datasets.facilityplaces ? (await loadManifest(env.boot.root, env.boot.datasets, "facilityplaces").catch(() => undefined))?.files : undefined;
  const facKinds = fac?.set ? (await pubJson<FacilitySet>(fac.set).catch(() => undefined))?.kinds : undefined;
  const kinds = allKinds(biz, facKinds);
  return (text) => readPlan(text, { places: env.places, names, kinds });
}

async function landlordDecision(text: string, boot: Boot): Promise<Decision | undefined> {
  if (!boot.root.datasets.landlords) return undefined;
  const { landlordsNamed } = await import("../../lib/landlordName");
  const files = {
    dir: async () => (await loadManifest(boot.root, boot.datasets, "landlords"))?.files?.names,
    rows: (path: string) => pubJson<LandlordRow[]>(path),
  };
  const hits = await landlordsNamed(text, files).catch(() => []);
  if (!hits.length) return undefined;
  if (hits.length === 1) return page("landlord-name", `/o/${hits[0]!.id}`, text);
  return {
    rule: "landlord-which", do: "choose", active: -1, note: m.search_which_landlord(),
    hits: hits.map((h, i) => ({ id: -1 - i, label: m.search_landlord_row({ name: h.name, n: h.lots.toLocaleString(), count: h.lots }), lon: 0, lat: 0, tract: null, nta: null, href: `/o/${h.id}` })),
  };
}

function businessWhich(biz: { which: string; branches: { id: string; label: string }[] }): Decision {
  return {
    rule: "business-which", do: "choose", active: -1, note: biz.which,
    hits: biz.branches.map((b, i) => ({ id: -1 - i, label: b.label, lon: 0, lat: 0, tract: null, nta: null, href: `/biz/${encodeURIComponent(b.id)}` })),
  };
}

const chainNav = (rule: string, text: string, chain: Chain, note?: string): Decision => ({
  rule, do: "nav", track: { kind: "parse", text }, ...(note ? { note } : {}),
  patch: { chain, sel: [], steps: [], layers: ["rent", "boro"] },
});

async function chainOf(text: string, search: ViewSearch): Promise<Decision | undefined> {
  const { editChain, readChain } = await import("../../lib/chainRead");
  const track: Track = { kind: "parse", text };
  const edited = search.chain ? editChain(text, search.chain) : null;
  if (edited !== null) return { rule: "chain-edit", do: "stack", track, patch: { chain: edited, sel: [] } };
  const got = readChain(text);
  if (!got) return undefined;
  if (got.addOnly) {
    const open = search.chain ?? chainOfView(search);
    if (!open) return undefined;
    const added = got.chain.steps.map((st) => (st.keep === "show" ? { ...st, keep: "any" as const } : st));
    const chain = added.reduce(addStep, without(open, got.gone));
    const from = search.chain ? {} : { layers: ["rent", "boro"] as LayerId[], rank: undefined, cat: undefined, q: undefined };
    return { rule: "chain-add", do: "stack", track, patch: { chain, ...from } };
  }
  return chainNav("chain", text, got.chain.grain === undefined ? got.chain : topTen(got.chain, text));
}

function without(open: Chain, gone: readonly MeasureRef[] | undefined): Chain {
  if (!gone?.length) return open;
  const steps = open.steps.filter((st) => !gone.some((g) => g.dataset === st.measure.dataset && g.cat === st.measure.cat));
  return steps.length ? { ...open, steps, sort: Math.min(open.sort, steps.length - 1) } : open;
}

const rankKeep = (rank: ViewSearch["rank"]): Pick<ChainStep, "keep" | "value"> => rank ? { keep: rank, value: 10 } : { keep: "show" };

function chainOfView(search: ViewSearch): Chain | undefined {
  const ds = search.layers.find((l) => l !== "boro" && l !== "rent");
  const grain = CHAIN_GRAINS.find((g) => g === search.level);
  if (!ds || !grain || search.sel.length || search.focus || search.query) return undefined;
  return { grain, scope: { kind: "city" }, steps: [{ measure: { dataset: ds, ...(search.cat ? { cat: search.cat } : {}) }, norm: "d", ...rankKeep(search.rank) }], sort: 0 };
}

async function looseChain(text: string, env: RouteEnv, mode: "loose" | "partial"): Promise<Decision | undefined> {
  const { readChain } = await import("../../lib/chainRead");
  const got = readChain(text, false, mode);
  if (!got || got.addOnly) return undefined;
  if (env.places && !got.scopeLeft && placeDropped(text, got.chain, env.places)) return undefined;
  const left = got.left?.length ? got.left : undefined;
  return chainNav(mode === "loose" ? "chain-loose" : "chain-partial", text, got.chain, left ? leftNote(left, got.chain.steps.length) : undefined);
}

function placeDropped(text: string, chain: Chain, places: Places): boolean {
  const place = parseQuestion(text, places).place;
  if (!place) return false;
  if (place.kind !== "borough") return true;
  return !(chain.scope.kind === "borough" && chain.scope.id === place.id) && !/\bcity\b/i.test(text);
}

export async function cutAsked(text: string): Promise<boolean> {
  if (/\b(?:\w+est|most|least|worst|best|top|bottom)\b/i.test(text)) return false;
  const chain = (await import("../../lib/chainRead")).readChain(text, true)?.chain;
  const keep = chain?.steps.length === 1 ? chain.steps[0]?.keep : undefined;
  const level = chain?.grain !== undefined || /\b(?:average|avg|median|normal|typical|the city|citywide|city rate)\b/i.test(text);
  return level && (keep === "above" || keep === "below");
}

export async function rankAsked(text: string): Promise<boolean> {
  const chain = (await import("../../lib/chainRead")).readChain(text, true)?.chain;
  const st = chain?.steps.length === 1 ? chain.steps[0] : undefined;
  if (chain?.grain === undefined || chain.grain === "tract" || st === undefined || st.norm !== "d") return false;
  return st.keep === "top" || st.keep === "bottom" || (RANKABLE.has(st.keep) && sideFor(st.keep, text) !== undefined);
}

const oneCut = async (text: string) => (await cutAsked(text)) || (await rankAsked(text));

function leftNote(left: readonly string[], steps: number): string {
  const boros = left.filter((w) => BORO_WORD.test(w));
  const rest = left.filter((w) => !BORO_WORD.test(w));
  const words = inLanguage(rest.join(" "), getLocale());
  const said = rest.length ? (steps === 1 ? m.ch_partial_one({ words }) : m.ch_partial({ words })) : "";
  if (boros.length < 2) return said;
  const named = inLanguage(boros.join(" + "), getLocale()).replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const city = m.ch_boros_city({ boros: named });
  return said ? `${city} ${said}` : city;
}

async function looseOne(text: string): Promise<Decision | undefined> {
  const { readChain, scopeLeft } = await import("../../lib/chainRead");
  const partial = scopeLeft(text);
  const got = readChain(text, true, partial ? "partial" : "loose");
  if (!got || got.chain.steps.length !== 1 || got.chain.steps[0]?.norm === "d") return undefined;
  const left = partial && got.left?.length ? got.left : undefined;
  return chainNav(partial ? "chain-partial" : "chain-one", text, got.chain, left ? leftNote(left, got.chain.steps.length) : undefined);
}

function topTen(chain: Chain, text: string): Chain {
  const st = chain.steps[0];
  const side = st ? sideFor(st.keep, text) : undefined;
  return chain.steps.length === 1 && st && side && RANKABLE.has(st.keep) ? { ...chain, steps: [{ ...st, keep: side, value: 10 }] } : chain;
}

const rankSide = (text: string): "top" | "bottom" | undefined =>
  /\b(?:fewest|least|lowest|poorest|smallest)\b/i.test(text) ? "bottom"
    : /\b(?:most|highest|worst|biggest|largest|richest|rank|ranked|ranking|sort|sorted|order|ordered)\b/i.test(text) ? "top" : undefined;

const sideFor = (keep: string, text: string) =>
  keep === "show" ? rankSide(text) : /\b(?:most|worst)\b/i.test(text) ? undefined : rankSide(text);

async function singleChain(text: string, cut = false): Promise<Decision | undefined> {
  const { readChain } = await import("../../lib/chainRead");
  const got = readChain(text, true);
  if (!got || (got.addOnly && !cut)) return undefined;
  return chainNav("chain-one", text, topTen(got.chain, text));
}

// ── Declarative decision pipeline ─────────────────────────────────────────────────────────────────

interface Ctx {
  text: string;
  env: RouteEnv;
  progress: (note: string) => void;
  shown?: Place;
  p?: Parsed;
  first?: boolean;
}
type RouteRule = (ctx: Ctx) => Decision | undefined | Promise<Decision | undefined>;

async function runRules(ctx: Ctx, rules: RouteRule[]): Promise<Decision | undefined> {
  for (const rule of rules) {
    const out = await rule(ctx);
    if (out) return out;
  }
  return undefined;
}

const PRE_PARSE_RULES: RouteRule[] = [
  async ({ text }) => (await import("../../lib/needStack")).needStack(text),
  ({ text, env }) => chainOf(text, env.search),
  ({ text }) => (benefitsAsked(text) ? page("benefits", "/benefits", "[benefits]") : undefined),
  async ({ text }) => {
    const [{ codeIn, gradesAsked }, { donateAsked }, { storiesAsked }, { priorityAsked, priorityHref }] = await Promise.all([
      import("../../lib/gradesAsked"),
      import("../../lib/donateAsked"),
      import("../../lib/storiesAsked"),
      import("../priority-streets/asked"),
    ]);
    if (donateAsked(text)) return page("donate", "/donate", text);
    if (storiesAsked(text)) return page("stories", "/stories", text);
    if (priorityAsked(text)) return page("priority", priorityHref(text), text);
    if (gradesAsked(text)) {
      const code = codeIn(text);
      return page("grades", `/restaurant-grades${code ? `#${code}` : ""}`, text);
    }
    return undefined;
  },
  ruleHelp,
  async ({ text, env, progress }) => {
    if (!env.boot.root.datasets.asp || !parkingQuestion(text)) return undefined;
    progress(m.app_progress_spot());
    return page("parking", await parkHref(env.boot, text, env.here?.ref.startsWith("bbl:") ? env.here.label : undefined, env.search.z), text);
  },
  ({ text }) => (ranksByRace(text) ? ask("race-rank", text) : undefined),
  ({ text, env }) => (aboutPage(text, env.here, env.places) ? ask("about-page", text, true) : undefined),
  ruleBuildingName,
  ruleStation,
  (ctx) => {
    const { places } = ctx.env;
    if (places && !looksLikeAddress(ctx.text) && !addressesIn(ctx.text).length && !parseQuestion(ctx.text, places).place) {
      const row = placesTyped(ctx.text, places)[0];
      if (row) ctx.text = row.go;
    }
    return undefined;
  },
  ruleCorner,
  ruleNearAddress,
  (ctx) => {
    const listing = listingAddress(ctx.text);
    if (listing) ctx.text = listing;
    const inPlace = ctx.env.places ? addressInPlace(ctx.text, ctx.env.places) : undefined;
    if (inPlace) ctx.text = inPlace;
    const counted = /\b\d{1,3} (?:zip|postal|neighbou?rhoods?|nabes|hoods|census|tracts?|areas)\b/i.test(ctx.text);
    if ((ctx.env.forceAsk && !looksLikeAddress(ctx.text)) || (asksAboutAddress(ctx.text) && !counted) || namedBuilding(ctx.text) || ownerOfName(ctx.text))
      return ask(ctx.env.forceAsk ? "forced" : "about-address", ctx.text);
    return undefined;
  },
  ruleZip,
  ruleAddress,
];

const POST_PARSE_RULES: RouteRule[] = [
  rulePeople,
  async ({ text, env, p }) => {
    if (p!.compare) return undefined;
    const measured = p!.patch.layers?.some((l) => l !== "boro" && l !== "rent");
    const k = await import("../../lib/kindPlaces").then((x) => (x.kindWords(text) ? x.kindMatch(text, env.boot) : undefined)).catch(() => undefined);
    return k && (!measured || k.source === "facility") ? ask("kind-places", text) : undefined;
  },
  async (ctx) => {
    const questions = await import("../../lib/questions");
    if (ctx.env.recipes && !ctx.env.mapReading && questions.findingAsked(ctx.text)) return ask("finding", ctx.text);
    const stationsUnheld = !ctx.env.boot.root.datasets.subwaycrime && (await import("../../lib/askLocal")).subwayCrimeQuery(ctx.text) !== undefined;
    ctx.first = !ctx.env.mapReading && !stationsUnheld && questions.asksFirst(ctx.text, ctx.p!, ctx.env.boot.root.datasets);
    return undefined;
  },
  ruleLicenseKind,
  ruleWholePlaceAndBusiness,
  async ({ text, env, p }) => {
    if (!p!.understood || p!.patch.from == null || measuresAsked(p!) || (env.places && (!p!.place || p!.place.loose) && trailingPlace(text))) return undefined;
    const yq = (await import("../../lib/yearRange")).yearRangeQuery(p!);
    const ds = yq?.measures[0] && "dataset" in yq.measures[0] ? yq.measures[0].dataset : undefined;
    return yq && ds && env.boot.root.datasets[ds] ? { rule: "year-range", do: "nav", track: { kind: "parse", text }, patch: { ...p!.patch, q: text, query: yq } } : undefined;
  },
  ({ text, first }) => (first ? ask("asks-first", text) : undefined),
  async ({ text, p }) => (!p!.compare && (await import("../../lib/needStack")).boroughsCompared(text) ? ask("compare-boroughs", text) : undefined),
  ({ text, p }) =>
    p!.compare ? { rule: "compare", do: "nav", track: { kind: "compare", text }, patch: { ...p!.patch, q: text, level: "nta", sel: p!.compare.map((x) => `nta:${x.id}`) }, compare: p!.compare.map((x) => x.center) } : undefined,
  ({ text, env, p }) => {
    const stacked = stackOnto(env.search, p!, (t) => env.places?.tract[t]?.[1]);
    if (!stacked) return undefined;
    if ("full" in stacked) return { rule: "stack-full", do: "say", note: m.app_note_four_max() };
    return {
      rule: "stack", do: "stack", track: { kind: "parse", text },
      patch: { query: relateQuery(stacked.refs), focus: stacked.focus, sel: [], q: text, rank: undefined },
      ...(stacked.dropped ? { note: m.app_note_four_max_dropped({ count: stacked.dropped.length, list: andList(stacked.dropped.map(refName)) }) } : {}),
    };
  },
  ({ text, env, p }) => {
    const steps = nextSteps(p!, env.search.steps, /\b(rent|rents|price|prices|cost|change|rose)\b/i.test(text));
    if (!steps) return undefined;
    return {
      rule: "steps", do: "nav", track: { kind: "steps", text },
      patch: { steps, q: text, ...(p!.patch.lens ? { lens: p!.patch.lens } : { lens: "amount" as const }), ...(p!.patch.dollars ? { dollars: p!.patch.dollars } : {}), level: "tract" },
    };
  },
  async ({ text, p }) => {
    if (p!.understood) return undefined;
    const { isNonsense, NONSENSE_NOTE } = await import("../../lib/nonsense");
    return !p!.place && isNonsense(text) ? { rule: "nonsense", do: "say", note: NONSENSE_NOTE } : ask("not-parsed", text);
  },
  ruleNamedPlace,
  ruleMapFallback,
];

async function decide(input: string, env: RouteEnv): Promise<Decision> {
  const ctx: Ctx = { text: input, env, progress: env.progress ?? (() => {}) };
  const pre = await runRules(ctx, PRE_PARSE_RULES);
  if (pre) return pre;
  ctx.shown = shownPlace(env.search, env.places);
  ctx.p = parseQuestion(ctx.text, env.places, ctx.shown);
  return (await runRules(ctx, POST_PARSE_RULES))!;
}

// ── Rule implementations ──────────────────────────────────────────────────────────────────────────

async function ruleHelp({ text, env, progress }: Ctx): Promise<Decision | undefined> {
  const helpKinds = helpKindsOf(text);
  const helpOn = !!env.boot.root.datasets.help;
  if (!(helpKinds.length || helpAlone(text)) || (!helpOn && !(env.boot.root.datasets.restrooms && helpKinds.every((k) => k === "restrooms")))) return undefined;
  progress(nearMe(text) ? m.app_progress_where_you_are() : m.app_progress_help_nearby());
  const { places, here, boot, search } = env;
  const areaAt = (t: string) => {
    const pl = places ? parseQuestion(t, places).place : undefined;
    if (!pl?.center || pl.loose || !["nta", "zip", "borough"].includes(pl.kind)) return undefined;
    const ntas = pl.kind === "nta" ? new Set(pl.id.split("+")) : undefined;
    return {
      lon: pl.center[0], lat: pl.center[1], zoom: pl.kind === "borough" ? 13 : 15, name: pl.name,
      holds: ntas && places ? (x: number, y: number) => {
        let best: string | undefined, d = Infinity;
        for (const tr of Object.values(places.tract)) {
          const e = (tr[3] - x) ** 2 + ((tr[4] - y) / 0.76) ** 2;
          if (e < d) [best, d] = [tr[1], e];
        }
        return !!best && ntas.has(best);
      } : undefined,
    };
  };
  const hereLabel = here?.ref.startsWith("bbl:") ? here.label : undefined;
  if (!helpOn) return page("restrooms", await restroomHref(boot, text, hereLabel, search.z, areaAt), text);
  return page("help", await helpHref(boot, text, helpKinds, { here: hereLabel, view: search.z, areaAt, whereAmI: env.whereAmI ?? (async () => undefined) }), text);
}

async function ruleBuildingName({ text, env: { boot, places } }: Ctx): Promise<Decision | undefined> {
  if (looksLikeAddress(text) || !places || !boot.root.datasets.placenames) return undefined;
  const mod = await import("../../lib/buildingByName");
  const named = await mod.buildingTyped(text, boot, places).catch(() => undefined);
  if (named) return page("building-name", `/b/${named.bbl}#home-report`, text);
  if (boot.root.datasets.buildings && (await mod.buildingInText(text, boot, places).catch(() => undefined))) return ask("building-question", text);
  return undefined;
}

async function ruleStation({ text, env: { boot, places, hits, active } }: Ctx): Promise<Decision | undefined> {
  if (hits[active]?.href) return { rule: "picked", do: "hit", hit: hits[active] };
  if (!places || !boot.root.datasets.subwayfacts) return undefined;
  const mod = await import("../../lib/stationTyped");
  if (text.trim().split(/\s+/).length <= 7) {
    const st = await mod.stationAsked(text, boot, places).catch(() => undefined);
    if (st?.length === 1) return page("station", st[0]!.href, text);
    if (st && st.length > 1)
      return {
        rule: "station-which", do: "choose", active: 0, note: m.app_note_stations({ n: String(st.length) }),
        hits: st.map((x, i) => ({ id: -1 - i, label: x.label, lon: x.at[0], lat: x.at[1], tract: null, nta: null, href: x.href })),
      };
  }
  const asked = mod.stationAfterAt(text);
  const st = asked ? await mod.stationAsked(asked, boot, places).catch(() => undefined) : undefined;
  return st?.length === 1 ? page("station", st[0]!.href, text) : undefined;
}

async function ruleCorner({ text, env: { boot, places } }: Ctx): Promise<Decision | undefined> {
  if (looksLikeAddress(text) || !places || /[?]|^\s*(is|are|can|how|what|where|which|who|why|when|show|compare)\b/i.test(text)) return undefined;
  const corner = await import("../../lib/corner").catch(() => undefined);
  const two = corner?.cornerOf(text)?.filter((x) => x.trim().split(/\s+/).length <= 4);
  if (two?.length !== 2 || two.every((x) => parseQuestion(x, places).place) || parseQuestion(text, places).patch.layers) return undefined;
  const c = await corner!.cornerTyped(boot, text).catch(() => undefined);
  const { nearestTract } = await import("../../lib/namedPlaces");
  const at = (label: string, lon: number, lat: number): Place => ({ kind: "address", id: nearestTract([lon, lat], places) ?? "", name: label, center: [lon, lat] });
  if (c && "which" in c)
    return {
      rule: "corner-which", do: "choose", active: -1,
      note: m.app_note_in_boroughs({ place: c.label, boroughs: boroughList(c.which.map((w) => w.boro)) }),
      hits: c.which.map((w, i) => ({ id: -1 - i, label: `${c.label}, ${w.boro}`, lon: w.lon, lat: w.lat, tract: null, nta: null, place: at(`${c.label}, ${w.boro}`, w.lon, w.lat) })),
    };
  if (c) {
    const p = at(`${c.spot.label}, ${BORO_LABEL[c.spot.boro] ?? ""}`.replace(/, $/, ""), c.spot.lon, c.spot.lat);
    return { rule: "corner", do: "place", track: { kind: "parse", text, ref: p.id ? `tract:${p.id}` : undefined }, place: p, patch: { q: text } };
  }
  return corner!.streetShaped(two) ? { rule: "corner-unknown", do: "say", note: m.app_note_no_corner({ a: two[0]!.trim(), b: two[1]!.trim() }) } : undefined;
}

async function ruleNearAddress({ text, env: { boot, places } }: Ctx): Promise<Decision | undefined> {
  const around = places ? nearAddress(text) : undefined;
  if (!around || !places) return undefined;
  if ((await import("../../lib/questions")).asksFirst(around.rest, parseQuestion(around.rest, places), boot.root.datasets)) return undefined;
  const spot = await tractAt(around.address, text, places).catch(() => undefined);
  if (spot === "which") return ask("near-address-which", text);
  const p = spot ? parseQuestion(around.rest, places, spot) : undefined;
  return spot && p?.understood && !p.compare && !measuresAsked(p)
    ? { rule: "near-address", do: "place", track: { kind: "parse", text, ref: `tract:${spot.id}` }, place: placeOf(p, spot) ?? spot, patch: { ...p.patch, q: text } }
    : undefined;
}

function ruleZip({ text, env: { places } }: Ctx): Decision | undefined {
  const zip = zipOnly(text);
  if (zip) {
    if (places?.zip && !places.zip[zip])
      return { rule: boroughOfZip(zip) ? "zip-building" : "zip-unknown", do: "say", note: boroughOfZip(zip) ? m.app_note_zip_building({ zip }) : m.app_note_zip_unknown({ zip }) };
    return page("zip", `/z/${zip}`, text, `zip:${zip}`);
  }
  const zt = zipTopic(text, places?.zip, (t) => addressesIn(t).length > 0);
  if (!zt) return undefined;
  const p = parseQuestion(zt.rest, places);
  if (!p.understood || p.place || p.compare) return ask("zip-topic-ask", text);
  const c = places?.zip?.[zt.zip];
  return { rule: "zip-topic", do: "nav", track: { kind: "parse", text, ref: `zip:${zt.zip}` }, patch: { ...p.patch, q: text, level: "zip", sel: [`zip:${zt.zip}`] }, ...(c ? { compare: [c] } : {}) };
}

async function ruleAddress({ text, env: { search, places, hits, active }, progress }: Ctx): Promise<Decision | undefined> {
  if (!looksLikeAddress(text)) return undefined;
  const shown = hits[active];
  if (shown && (boroughNamed(text) || !shown.label || shown.place)) return { rule: "address-picked", do: "hit", hit: shown };
  progress(m.app_progress_address());
  const own = shown ?? await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(text)}`).then((r) => (r.ok ? (r.json() as Promise<{ data?: AddressHit[] }>) : { data: [] })).then((j) => j.data?.[0], () => undefined);
  const boro = boroughNamed(text);
  const geo = own && boro ? [] : await geocodeAll(text).catch(() => []);
  const found = perBorough(geo.filter((c) => sameAddress(text, c.house, c.street) && (!boro || c.borough === boro)));
  const elsewhere = own ? found.filter((c) => c.borough && !own.label.includes(c.borough)) : [];
  if (own && !elsewhere.length) return { rule: "address", do: "hit", hit: own };
  const typed = text.split(",")[0]!.trim();
  const asked = !own && !found.length && parseQuestion(text, places, shownPlace(search, places)).understood;
  if (asked) return undefined;
  const track: Track = { kind: "address", text: "[address]" };
  if (!own && !found.length) {
    const near = await fetch(`/api/v1/search?v=3&fuzzy=1&q=${encodeURIComponent(text)}`).then((r) => (r.ok ? (r.json() as Promise<{ data?: AddressHit[] }>) : { data: [] })).then((j) => j.data ?? [], () => [] as AddressHit[]);
    return near.length
      ? { rule: "address-fuzzy", do: "choose", track, hits: near, active: -1, note: m.app_note_near_match({ typed }) }
      : { rule: "address-unknown", do: "say", track, note: m.app_note_no_match({ typed }) };
  }
  if (own || found.length > 1) {
    const first = (l: string) => (/\b(Manhattan|New York)\b/.test(l) ? 0 : 1);
    const ownBoro = own?.label.match(/, (Manhattan|Brooklyn|Queens|Bronx|Staten Island)\b/)?.[1];
    const boros = own ? [ownBoro ?? "one borough", ...elsewhere.map((c) => c.borough ?? "")] : found.map((c) => c.borough ?? "");
    return {
      rule: "address-which", do: "choose", track, active: 0,
      note: m.app_note_address_in_boroughs({ address: typed, boroughs: boroughList([...boros].sort((a, b) => first(a) - first(b))) }),
      hits: [
        ...(own ? [{ ...own, label: addressChoice(own.label, ownBoro) }] : []),
        ...(own ? elsewhere : found).map((c, i) => ({ id: -1 - i, label: addressChoice(c.place.name, c.borough), lon: c.place.center[0], lat: c.place.center[1], tract: null, nta: null, place: c.place })),
      ].sort((a, b) => first(a.label) - first(b.label)),
    };
  }
  const a = found[0]!.place;
  return { rule: "address-geocoded", do: "place", track, place: a, patch: { q: a.name } };
}

function rulePeople({ text, env: { search }, p }: Ctx): Decision | undefined {
  const timed = Object.keys(p!.patch).length > 0 && Object.entries(p!.patch).every(([k, v]) => k === "from" || k === "to" || (k === "lens" && v === "change"));
  if (!CENSUS_RE.test(text) || (Object.keys(p!.patch).length > 0 && !timed)) return undefined;
  const sinceNote = timed ? { note: m.app_note_census_one_estimate() } : {};
  const named = p!.place && p!.place.kind !== "address" && p!.place.kind !== "borough" ? `${p!.place.kind}:${p!.place.id}` : undefined;
  const open = named ?? (search.sel.length === 1 ? search.sel[0] : search.focus?.startsWith("nta:") && !search.focus.includes("+") && !measuresOf(search.query) ? search.focus : undefined);
  if (!named && !open && !measuresOf(search.query)) return { rule: "people-which", do: "say", note: m.app_note_people_which() };
  const track: Track = { kind: "parse", text };
  if (named?.startsWith("nta:") && named.includes("+"))
    return { rule: "people", do: "people", track, ...sinceNote, landing: { rule: "people", do: "place", place: p!.place!, patch: { q: text } } };
  if (open && (named || !search.sel.length)) {
    const [kind] = open.split(":") as [string];
    return { rule: "people", do: "people", track, ...sinceNote, landing: { rule: "people", do: "nav", patch: { sel: [open], level: kind === "nta" ? "nta" : kind === "zip" ? "zip" : "tract", q: text } } };
  }
  return { rule: "people", do: "people", track, ...sinceNote };
}

async function ruleLicenseKind({ text, env: { boot }, p, first }: Ctx): Promise<Decision | undefined> {
  if (first || p!.understood || p!.compare || !boot.root.datasets.businesses || /^\s*(who|whose)\b/i.test(text)) return undefined;
  const f = (await bizFilesOf(boot).manifest())?.files;
  if (!f?.index || !f.kinds) return undefined;
  const kind = await Promise.all([import("../../lib/kinds"), pubJson<BusinessIndex>(f.index), import("../../lib/namedPlaces")])
    .then(async ([{ kindAsked }, index, names]) => {
      const nameIndex = await names.loadNames(boot).catch(() => undefined);
      return kindAsked(nameIndex ? names.withoutNames(text, nameIndex) : text, index.kinds);
    })
    .catch(() => undefined);
  if (!kind) return undefined;
  if (p!.place || /\b(near|around|close to)\b/i.test(text)) return ask("license-kind-places", text);
  const patch = { layers: ["dcwp", "boro"] as LayerId[], cat: kind[0], q: text };
  return p!.place ? { rule: "license-kind", do: "place", track: { kind: "parse", text }, place: p!.place, patch }
    : { rule: "license-kind", do: "nav", track: { kind: "parse", text }, patch };
}

async function ruleWholePlaceAndBusiness({ text, env, p }: Ctx): Promise<Decision | undefined> {
  const { boot, places } = env;
  const bizFiles = bizFilesOf(boot);
  const whole = (!p!.place || p!.place.loose) && !p!.compare && places
    ? await import("../../lib/namedPlaces").then((x) => x.wholeName(text, boot)).catch(() => undefined)
    : undefined;
  if (whole) {
    if (whole.b != null) return page("place-name", `/b/${whole.b}`, text);
    const found = await namedSpot(text, boot, places!).catch(() => undefined);
    if (found) return { rule: "place-name", do: "place", track: { kind: "parse", text }, place: found.spot, patch: { q: text } };
  }
  const hasUnreadWord = async (sample: string, target: string) => {
    const plan = await planOf(sample, env).catch(() => undefined);
    const ws = new Set(nameWords(target));
    return !!plan?.unread.some((w) => ws.has(w));
  };
  if (p!.place && !p!.place.loose && !p!.compare && places) {
    const split = await import("../../lib/businessPlace").then((x) => {
      const got = x.splitPlace(text, places);
      return got && { name: got.name, near: x.nearPlace(got.place, places) };
    }).catch(() => undefined);
    if (split && (!p!.understood || (await hasUnreadWord(split.name, split.name)))) {
      const biz = await import("../../lib/businessName").then((x) => x.nameMatch(split.name, bizFiles, p!.understood, split.near), () => null);
      if (biz && "id" in biz) return { rule: "business-place", do: "biz", track: { kind: "parse", text }, id: biz.id };
      if (biz && "which" in biz) return businessWhich(biz);
    }
  }
  const landlordFirst = !p!.place && !p!.compare && !p!.patch.rank && landlordAsked(text);
  if (landlordFirst) {
    const ll = await landlordDecision(text, boot);
    if (ll) return ll;
  }
  if (!p!.place && !p!.compare) {
    const biz = await import("../../lib/businessName").then((x) => x.nameMatch(text, bizFiles, p!.understood), () => null);
    if (biz && "id" in biz) return { rule: "business", do: "biz", track: { kind: "parse", text }, id: biz.id };
    if (biz && "which" in biz && (!p!.understood || (biz.branches[0] && (await hasUnreadWord(text, biz.branches[0].label.split(", ")[0]!))))) return businessWhich(biz);
    if (!landlordFirst && !p!.understood && !p!.patch.rank) {
      const ll = await landlordDecision(text, boot);
      if (ll) return ll;
    }
  }
  return undefined;
}

async function ruleNamedPlace({ text, env: { boot, places }, p }: Ctx): Promise<Decision | undefined> {
  const named = places && (!p!.place || p!.place.loose) && !p!.compare ? trailingPlace(text) : undefined;
  const found = named && places ? await namedSpot(named.name, boot, places).catch(() => undefined) : undefined;
  const spot = found?.spot;
  if (!spot || !found || !named) return undefined;
  const there = parseQuestion(`${named.rest} ${found.extra}`.trim(), places, spot);
  const hood = named.by !== "in" ? places!.nta[places!.tract[spot.id]?.[1] ?? ""]?.[0] : undefined;
  if (hood) {
    const asked = `${named.rest} ${found.extra}`.replace(/[?.!\s]+$/, "").trim();
    const qs = await import("../../lib/questions");
    const inHood = `${asked} in ${hood}`;
    if (asked && qs.asksFirst(inHood, parseQuestion(inHood, places), boot.root.datasets)) return ask("named-place-ask", text);
  }
  return there.understood && !there.compare && !measuresAsked(there)
    ? { rule: "named-place", do: "place", track: { kind: "parse", text, ref: `tract:${spot.id}` }, place: placeOf(there, spot) ?? spot, patch: { ...there.patch, q: text } }
    : undefined;
}

function ruleMapFallback({ text, shown, p }: Ctx): Decision {
  const track: Track = {
    kind: "parse", text,
    ref: p!.place && ["tract", "nta", "zip", "borough"].includes(p!.place.kind) ? `${p!.place.kind}:${p!.place.id}` : undefined,
  };
  const several = measuresAsked(p!);
  const at = placeOf(p!, shown);
  const lost = at ? undefined : unknownPlace(text, p!);
  const note = several ? `Showing ${refName(several[0]!)} only. For several, name one place: "${several.map(refName).join(", ")} in Astoria".`
    : lost ? m.app_note_unknown_place({ place: lost }) : undefined;
  return at
    ? { rule: "map", do: "place", track, place: at, patch: { ...p!.patch, q: text }, ...(note ? { note } : {}) }
    : { rule: "map", do: "nav", track, patch: { ...p!.patch, q: text }, ...(note ? { note } : {}) };
}

async function namedSpot(name: string, boot: Boot, places: Places): Promise<{ spot: Place; extra: string } | undefined> {
  const mod = await import("../../lib/namedPlaces");
  const index = await mod.loadNames(boot);
  const lead = index ? mod.findLeading(name, index) : undefined;
  const p = lead?.place;
  const tract = p ? await mod.tractOfName(p, boot, places) : undefined;
  const tr = tract ? places.tract[tract] : undefined;
  return p && tract && tr ? { spot: { kind: "tract", id: tract, name: `${tr[0]}, ${tr[2]} (around ${p.n})`, center: [tr[3], tr[4]] }, extra: lead.extra } : undefined;
}

async function tractAt(address: string, text: string, places: Places): Promise<Place | "which" | undefined> {
  const boro = boroughNamed(text.slice(text.toLowerCase().indexOf(address.toLowerCase())));
  if (!boro && (await (await import("../../lib/building")).boroughsOfAddress(address).catch(() => [])).length > 1) return "which";
  const r = await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(boro ? `${address}, ${boro}` : address)}`);
  if (!r.ok) return undefined;
  const hit = ((await r.json()) as { data?: { tract?: string | null; label?: string }[] }).data?.[0];
  const tr = hit?.tract ? places.tract[hit.tract] : undefined;
  return hit?.tract && tr ? { kind: "tract", id: hit.tract, name: `${tr[0]}, ${tr[2]} (around ${hit.label ?? address})`, center: [tr[3], tr[4]] } : undefined;
}
