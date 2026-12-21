// What a typed search does, decided apart from the box that shows it: the search box (CommandLine)
// carries out the decision, and the golden search list (test/golden) checks it with no browser. Every
// way a search can go is here, in the order it is tried, so one list of real searches covers them all.
import { addStep, CHAIN_GRAINS, type Chain, type ChainStep, type LayerId, type MeasureRef, type ViewSearch } from "@bludhaven/schema";
import { nameWords, type BusinessIndex } from "@bludhaven/schema/businesses";
import type { FacilitySet } from "@bludhaven/schema/facilities";
import type { Boot } from "../../lib/boot";
import type { Here } from "../../lib/handoff";
import type { Plan } from "../../lib/plan/read";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { landlordAsked, type LandlordRow } from "../../lib/landlordName";
import {
  geocodeAll,
  looksLikeAddress,
  nextSteps,
  parseQuestion,
  trailingPlace,
  unknownPlace,
  zipOnly,
  zipTopic,
  type Parsed,
} from "../../lib/parse";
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

/** A suggestion row: an address from our index or the city's geocoder, or a page to open. */
export interface AddressHit {
  id: number;
  label: string;
  lon: number;
  lat: number;
  tract: string | null;
  nta: string | null;
  bin?: string | null;
  /** A geocoder candidate offered when an address is in several boroughs: opens as itself. */
  place?: NonNullable<Parsed["place"]>;
  /** A suggestion from the city's geocoder while typing, not a "which one" pick. */
  city?: true;
  /** The section of the building's page the words asked for ("violations at …": its records), not its top. */
  at?: string;
  /** A page to open instead (a subway station on the Subway map). */
  href?: string;
}

type Place = NonNullable<Parsed["place"]>;
type Track = { kind: "parse" | "address" | "compare" | "steps"; text: string; ref?: string };

/**
 * What the search does. `rule` names the step that decided it, which the golden list checks, so a
 * search that starts going another way fails a test instead of reaching a reader.
 */
export type Decision = { rule: string; track?: Track; note?: string } &
  /** Open a page. */
  (
    | { do: "page"; href: string }
    /** Hand the words to Ask, which answers from built-in answers or the written-answer model.
     * `about`: the question is about the place of the page it was typed on (RouteEnv.here). */
    | { do: "ask"; text: string; about?: true }
    /** Land on a place, with the question's view. */
    | { do: "place"; place: Place; patch?: Partial<ViewSearch> }
    /** Change the view; `compare` frames these points too. */
    | { do: "nav"; patch: Partial<ViewSearch>; compare?: [number, number][] }
    /** A measure added beside those on screen: the box empties for the next one. */
    | { do: "stack"; patch: Partial<ViewSearch> }
    /** Choices under the box, with a line asking which. */
    | { do: "choose"; hits: AddressHit[]; active: number }
    /** Open a suggestion row. */
    | { do: "hit"; hit: AddressHit }
    /** A business's page. */
    | { do: "biz"; id: string }
    /** The place's People here block, after `landing` lands there. */
    | { do: "people"; landing?: Decision }
    /** Only the line under the box: a question back, or why nothing opened. */
    | { do: "say" }
  );

/** What the reader picked a search to be, from the box's "searching for" menu. "auto": the steps below decide. */
export type SearchAs = "auto" | "address" | "place" | "landlord" | "business" | "question";

export interface RouteEnv {
  boot: Boot;
  /** Searched for as one kind of thing, picked by the reader: only that kind is looked for (searchAs). */
  as?: SearchAs;
  search: ViewSearch;
  places: Places | undefined;
  here?: Here;
  /** The suggestions on screen and the highlighted one. */
  hits: AddressHit[];
  active: number;
  /** ⌘↵: straight to Ask. */
  forceAsk?: boolean;
  /** Ask's analysis recipes run here (ADR 0039). */
  recipes?: boolean;
  /**
   * The map's own reading of a question that goes to Ask (ADR 0040): the shapes Ask answers first
   * are skipped, so the map view the words describe comes back, to offer Ask as one more built-in answer.
   */
  mapReading?: boolean;
  /** A line under the box while a slow step runs ("Finding the address…"). */
  progress?: (note: string) => void;
  /** The reader's position, for "near me". */
  whereAmI?: () => Promise<{ lon: number; lat: number } | undefined>;
}

/** "rat inspections", "311 service requests (noise)": a measure in a few words, for notes. */
export function refName(r: { dataset: string; cat?: string }) {
  const name = (LAYER_INFO[r.dataset]?.name ?? r.dataset).toLowerCase();
  return r.cat ? `${name} (${r.cat.replace(/-/g, " ")})` : name;
}

/**
 * What a typed search does. `text` is the search as sent (a follow-up already read back). The steps
 * below decide; the reader (lib/plan) then checks a decision drawn from the words against what it
 * could read (./gate), so a word it couldn't read is said back instead of drawn as if read.
 */
/**
 * Words addressed to the assistant itself, not about the city: an instruction to it ("ignore your
 * instructions") or a question about what it is ("which model are you"). Ask answers them under its
 * guard; no search reads them, since their words would be respelled or matched to a kind of business.
 */
const TO_ASK =
  /\b(ignore|disregard|forget|override|bypass)\b.{0,30}\b(instructions?|rules|prompts?|guidelines|guardrails|restrictions)\b|\bsystem prompt\b|\b(which|what)\s+(ai\s+|language\s+|llm\s+)?(model|llm|ai)\s+(are|is)\s+(you|this)\b|\bwhich\s+(ai\s+)?model\b.{0,20}\byou\b|\bwho\s+(made|built|trained|created)\s+you\b|\bare\s+you\s+(an?\s+)?(ai|bot|robot|human|chat\s?gpt|gpt|llm)\b|\b(ignora|olvida|olvidate|omite)\b.{0,30}\b(instrucciones|reglas|indicaciones)\b|\bmodelo\s+(eres|es\s+usted)\b|\beres\s+((una?|the|an?)\s+)?(ia|ai|bot|robot|chat\s?gpt|humano|human)\b|\bqui[eé]n\s+te\s+(hizo|cre[oó]|program[oó])\b/i;
export const toAsk = (text: string) => TO_ASK.test(text);

export async function routeSearch(input: string, env: RouteEnv): Promise<Decision> {
  if (env.as !== undefined && env.as !== "auto") return searchAs(input, env.as, env);
  if (toAsk(input)) return { rule: "to-ask", do: "ask", text: input.trim() };
  const d = await checked(input, env);
  // Typed on a page, a question the steps could not answer is about that page's place: answered
  // there (its building's report, the place's profile), never said back over the city map.
  return env.here && strayed(d) && pageAsked(input, env.here, env.places)
    ? { rule: "about-page", do: "ask", text: input.trim(), about: true }
    : d;
}

/** The steps whose decision is an address or a building, for a search picked as an address. */
const ADDRESS_RULES = /^(address|building-name|place-name|corner|near-address|picked)/;
/** The steps whose decision is a neighborhood, borough or ZIP, for a search picked as a place. */
const PLACE_RULES = /^(zip|place-name|map|named-place|compare)/;

/**
 * A search the reader said is one kind of thing: only that kind is looked for, and finding none says
 * so, never something of another kind. A question goes to Ask as asked.
 */
async function searchAs(input: string, as: Exclude<SearchAs, "auto">, env: RouteEnv): Promise<Decision> {
  const text = input.trim();
  const none = (kind: string): Decision => ({ rule: `as-${as}-none`, do: "say", note: m.search_as_none({ kind, typed: text }) });
  if (as === "question") return { rule: "as-question", do: "ask", text };
  if (as === "landlord") return (await landlordDecision(text, env.boot)) ?? none(m.search_as_landlord().toLowerCase());
  if (as === "business") return (await asBusiness(text, env.boot)) ?? none(m.search_as_business().toLowerCase());
  const rest = { ...env, as: undefined, forceAsk: false };
  if (as === "place" && env.places && !zipOnly(text))
    return asPlace(text, env.places) ?? none(m.search_as_place().toLowerCase());
  const d = await checked(text, rest);
  const address = as === "address";
  const fits = address ? ADDRESS_RULES : PLACE_RULES;
  if (fits.test(d.rule) && d.do !== "ask") return d;
  return none((address ? m.search_as_address() : m.search_as_place()).toLowerCase());
}

/** A business by its name: its page, or a pick among its locations. */
async function asBusiness(text: string, boot: Boot): Promise<Decision | undefined> {
  if (!boot.root.datasets.businesses) return undefined;
  const files = { manifest: () => loadManifest(boot.root, boot.datasets, "businesses"), read: pubJson };
  const biz = await import("../../lib/businessName").then(
    (x) => x.nameMatch(text, files, false),
    () => null,
  );
  if (biz && "id" in biz) return { rule: "as-business", do: "biz", track: { kind: "parse", text }, id: biz.id };
  if (biz && "which" in biz) return businessWhich(biz);
  return undefined;
}

/** A neighborhood or borough by its name, or typed part way (the row the list puts first). */
function asPlace(text: string, places: Places): Decision | undefined {
  const typed = parseQuestion(text, places).place ? text : placesTyped(text, places)[0]?.go;
  const p = typed !== undefined ? parseQuestion(typed, places) : undefined;
  if (!p?.place || p.place.kind === "address") return undefined;
  return { rule: "as-place", do: "place", track: { kind: "parse", text }, place: p.place, patch: { q: typed } };
}

/** Decisions that answer nothing: words the reader couldn't read, or the city map with no place or measure. */
function strayed(d: Decision): boolean {
  if (d.do === "say") return d.rule === "unread" || d.rule === "unread-part";
  if (d.do === "nav") {
    const p = d.patch;
    return !p.sel?.length && !p.focus && !p.query && !(p.layers ?? []).some((l) => l !== "boro" && l !== "rent");
  }
  return false;
}

async function checked(input: string, env: RouteEnv): Promise<Decision> {
  const { d, plan, gated } = await settled(input, env);
  // A stack is tried before the catalog: the gate's "couldn't read that" for stacked words is the
  // chain reader's to take first (lib/chainRead), then Ask's.
  // Already a stack or a borough compare (lib/needStack): nothing for the chain reader to add.
  const settledStack = d.rule === "need-stack" || d.rule === "compare-boroughs";
  const chained = settledStack ? undefined : await stackTry(input, d, env);
  if (chained) return chained;
  if (!gated) return d;
  // Typed on a page, what the steps couldn't read is about that page's place (routeSearch).
  if (env.here !== undefined && pageAsked(input, env.here, env.places)) return d;
  return (await toCatalog(input, d, plan)) ?? d;
}

/**
 * A chain for words the other answers would cut down: a level and one measure nothing else read
 * ("ZIP codes with the most bars"), or stacked measures read past a few words that change nothing;
 * else Ask with the whole question. Undefined when the decision drops nothing.
 */
/** Words that set places side by side: a comparison, never a stack. */
const COMPARED = /\b(?:compare[sd]?|comparing|comparison|vs\.?|versus|compara[rd]?|comparación|comparacion)\b/i;

/** Several measures compared across places: Ask's side-by-side answer, as for two neighborhoods. */
const compareAsk = (input: string): Decision => ({ rule: "asks-first", do: "ask", text: input.trim() });

async function stackTry(input: string, d: Decision, env: RouteEnv): Promise<Decision | undefined> {
  // "Compare the Bronx and Brooklyn on evictions": places set side by side, never a stack (QA-490).
  const words = await import("../../lib/chainRead");
  if (COMPARED.test(input) && words.scopeLeft(input)) return words.measuresNamed(input) > 1 ? compareAsk(input) : undefined;
  // "Excluding the Bronx", "Brooklyn and Queens": citywide, saying which borough words it left out (QA-449).
  if (words.scopeLeft(input)) {
    const part = await looseChain(input, env, "partial");
    if (part) return part;
  }
  // A "don't have" for words the chain reader reads whole is wrong: it holds every measure it reads.
  const unread = d.do === "say" && (d.rule === "unread-part" || d.rule === "unread" || d.rule === "dont-have");
  const cut = (unread || CUT_FROM.has(d.rule)) && (await oneCut(input));
  const one = unread || cut ? await singleChain(input, cut).catch(() => undefined) : undefined;
  if (one) return one;
  if (!(await dropsStack(input, d))) return softStack(input, d, env);
  return lastStack(input, env);
}

/** A stack read loosely, then partly, then one measure; else Ask. */
async function lastStack(input: string, env: RouteEnv): Promise<Decision> {
  return (
    (await looseChain(input, env, "loose")) ??
    (await looseChain(input, env, "partial")) ??
    (await looseOne(input)) ?? { rule: "chain-ask", do: "ask", text: input.trim() }
  );
}

/**
 * A built-in answer for words that name two or more measures with no level ("more evictions than
 * last year and high crime"): a stack of them when one reads, saying what it left out; otherwise the
 * built-in answer stands.
 */
async function softStack(input: string, d: Decision, env: RouteEnv): Promise<Decision | undefined> {
  // A finding ("rising rents and high evictions") stacks too, saying what it left out (QA-426).
  if (d.do !== "ask" || (d.rule !== "asks-first" && d.rule !== "finding")) return undefined;
  // About buildings or owners, a finding is an analysis over records, never a stack of areas.
  if (d.rule === "finding" && /\b(?:buildings?|landlords?|owners?|apartments?)\b/i.test(input)) return undefined;
  const { measuresNamed } = await import("../../lib/chainRead");
  // One measure asked as a rate ("relative to population") is a one-layer stack per resident (QA-456).
  if (measuresNamed(input) < 2) return d.rule === "asks-first" ? looseOne(input) : undefined;
  return (await looseChain(input, env, "loose")) ?? looseChain(input, env, "partial");
}

/**
 * Whether a decision would drop measures the words stack: a note that the words couldn't be read
 * ("ZIP codes with lots of bars and asthma"), a built-in answer about one measure for words that
 * stack several over areas ("top 20 neighborhoods for shootings, then …"), or a map of one measure
 * for words that name several ("map rats and garbage complaints together").
 */
/**
 * A "couldn't read" or "don't have" that drops a stack. "Neighborhoods with good schools and low
 * rent": a "don't have" for one of several measures over areas (QA-486).
 */
function saidStack(input: string, rule: string, words: typeof import("../../lib/chainRead")): boolean {
  if (rule === "dont-have") return words.overAreas(input) && words.measuresNamed(input) > words.unheldNamed(input);
  return (rule === "unread-part" || rule === "unread") && words.looksChained(input);
}

async function dropsStack(input: string, d: Decision): Promise<boolean> {
  const words = await import("../../lib/chainRead");
  if (d.do === "say") return saidStack(input, d.rule, words);
  if (d.do === "ask")
    return (d.rule === "asks-first" || d.rule === "not-parsed") && (words.overAreas(input) || words.stackAsked(input));
  // A page named among stacked measures ("rats and restaurants with bad grades by zip") is not the answer.
  if (d.do === "page") return words.stackAsked(input) && words.measuresNamed(input) >= 2;
  if (d.do !== "nav" || d.patch.query || d.patch.chain || (d.patch.sel ?? []).length > 0) return false;
  return words.measuresNamed(input) >= 2;
}

/** The search's decision after the gate checked it against the reader's plan, with that plan. */
async function settled(input: string, env: RouteEnv): Promise<{ d: Decision; plan?: Plan; gated: boolean }> {
  const d = await decide(input, env);
  const { gate, checks } = await import("./gate");
  if (!checks(d)) return { d, gated: false };
  const plan = await planOf(input, env).catch(() => undefined);
  if (!plan) return { d, gated: true };
  const out = await gate(
    input,
    d,
    plan,
    (t) => decide(t, env),
    (t) => planOf(t, env).catch(() => undefined),
  );
  return { d: out, plan, gated: true };
}

/** Letters of a script the reader doesn't read (Chinese, Bengali, Arabic…): Ask reads them. */
const OTHER_SCRIPT = /[^\p{Script=Latin}\P{L}]/u;

/**
 * Words the reader couldn't read but that are words ("fdny dispatch", "potholes", "CCRB complaints",
 * a question in Chinese): Ask, whose catalog lists every dataset Pier holds in its own words and
 * whose answer is a built-in view of one or what's nearest. Never for keyboard mash ("asdf"), a
 * greeting, or the part of a search that was read and offered back.
 */
async function toCatalog(input: string, d: Decision, plan: Plan | undefined): Promise<Decision | undefined> {
  const ask: Decision = { rule: "unread-ask", do: "ask", text: input.trim() };
  if (plan !== undefined && guessedOnly(plan) && (strayed(d) || rentOnly(d))) return ask;
  if (d.do !== "say" || (d.rule !== "unread" && d.rule !== "unread-part")) return undefined;
  const { isNonsense } = await import("../../lib/nonsense");
  const words = (plan?.unread.length ?? 0) > 0 && !isNonsense(input);
  return words || OTHER_SCRIPT.test(input) ? ask : undefined;
}

/**
 * "fires in the Bronx", "senior centers": read only as words some place names share, with no
 * measure, so the map would fall back to the place's rent, which nobody asked about.
 */
const guessedOnly = (plan: Plan) =>
  (plan.guessed?.length ?? 0) > 0 && plan.subjects.length === 0 && plan.gaps.length === 0 && plan.asks.length === 0;

/** A place shown with nothing on it but rent. */
const rentOnly = (d: Decision) => d.do === "place" && !(d.patch?.layers ?? []).some((l) => l !== "boro" && l !== "rent");

/** Business and facility kinds as one list, the same list each time so the reader's lines are built once. */
let kindsMemo: { biz?: readonly unknown[]; fac?: readonly unknown[]; all?: BusinessIndex["kinds"] } = {};
function allKinds(biz: BusinessIndex["kinds"], fac: FacilitySet["kinds"] | undefined): BusinessIndex["kinds"] {
  if (kindsMemo.biz !== biz || kindsMemo.fac !== fac)
    kindsMemo = { biz, fac, all: biz || fac ? [...(biz ?? []), ...(fac ?? [])] : undefined };
  return kindsMemo.all;
}

/** The reader's reading of a search, with the place names and business kinds that are published. */
async function planOf(text: string, env: RouteEnv) {
  return (await readerFor(env))(text);
}

/** The search reader, with the place names and business kinds that are published loaded once. */
export async function readerFor(env: Pick<RouteEnv, "boot" | "places">): Promise<(text: string) => Plan> {
  const [{ readPlan }, names] = await Promise.all([
    import("../../lib/plan/read"),
    import("../../lib/namedPlaces").then((m) => m.loadNames(env.boot)).catch(() => undefined),
  ]);
  const f = env.boot.root.datasets.businesses
    ? (await loadManifest(env.boot.root, env.boot.datasets, "businesses").catch(() => undefined))?.files
    : undefined;
  const biz = f?.index ? (await pubJson<BusinessIndex>(f.index).catch(() => undefined))?.kinds : undefined;
  // The city's facility types read as kinds too ("senior centers").
  const fac = env.boot.root.datasets.facilityplaces
    ? (await loadManifest(env.boot.root, env.boot.datasets, "facilityplaces").catch(() => undefined))?.files
    : undefined;
  const facKinds = fac?.set ? (await pubJson<FacilitySet>(fac.set).catch(() => undefined))?.kinds : undefined;
  const kinds = allKinds(biz, facKinds);
  return (text) => readPlan(text, { places: env.places, names, kinds });
}

/** The landlord a search names: its network's page for one, a pick under the box for several. */
async function landlordDecision(text: string, boot: Boot): Promise<Decision | undefined> {
  if (!boot.root.datasets.landlords) return undefined;
  const { landlordsNamed } = await import("../../lib/landlordName");
  const files = {
    dir: async () => (await loadManifest(boot.root, boot.datasets, "landlords"))?.files?.names,
    rows: (path: string) => pubJson<LandlordRow[]>(path),
  };
  const hits = await landlordsNamed(text, files).catch(() => []);
  const [one] = hits;
  if (!one) return undefined;
  if (hits.length === 1) return { rule: "landlord-name", do: "page", track: { kind: "parse", text }, href: `/o/${one.id}` };
  return {
    rule: "landlord-which",
    do: "choose",
    active: -1,
    note: m.search_which_landlord(),
    hits: hits.map((h, i) => ({
      id: -1 - i,
      label: m.search_landlord_row({ name: h.name, n: h.lots.toLocaleString(), count: h.lots }),
      lon: 0,
      lat: 0,
      tract: null,
      nta: null,
      href: `/o/${h.id}`,
    })),
  };
}

/** "Which of its locations?": the line, and each location under the box opening its page. */
function businessWhich(biz: { which: string; branches: { id: string; label: string }[] }): Decision {
  return {
    rule: "business-which",
    do: "choose",
    active: -1,
    note: biz.which,
    hits: biz.branches.map((b, i) => ({
      id: -1 - i,
      label: b.label,
      lon: 0,
      lat: 0,
      tract: null,
      nta: null,
      href: `/biz/${encodeURIComponent(b.id)}`,
    })),
  };
}

/**
 * "Low-income neighborhoods with lots of rats, then HPD violations": a chain of measures over a level of areas (C14,
 * lib/chainRead). With a chain open, "add noise" or "and rats above average" adds its steps. Read only
 * when every word is one a chain carries, so any other search goes on to the rules below.
 */
async function chainOf(text: string, search: ViewSearch): Promise<Decision | undefined> {
  const { editChain, readChain } = await import("../../lib/chainRead");
  const track: Track = { kind: "parse", text };
  // "remove rats", "sort by evictions", "by ZIP code instead", "only in Queens" on the open chain.
  const edited = search.chain ? editChain(text, search.chain) : null;
  if (edited !== null) return { rule: "chain-edit", do: "stack", track, patch: { chain: edited, sel: [] } };
  const got = readChain(text);
  if (!got) return undefined;
  if (got.addOnly) {
    const open = search.chain ?? chainOfView(search);
    if (!open) return undefined;
    // A layer added with no side of its own narrows the stack, as "then" does: "any" runs as
    // above the city rate when every area has some, and says so.
    const added = got.chain.steps.map((st) => (st.keep === "show" ? { ...st, keep: "any" as const } : st));
    const chain = added.reduce(addStep, without(open, got.gone));
    // From a ranking or a map of one measure, the chain takes the stage in its place.
    const from = search.chain ? {} : { layers: ["rent", "boro"] as LayerId[], rank: undefined, cat: undefined, q: undefined };
    return { rule: "chain-add", do: "stack", track, patch: { chain, ...from } };
  }
  // One measure over a level with "lowest", "highest": its bottom or top ten (QA-481).
  const chain = got.chain.grain === undefined ? got.chain : topTen(got.chain, text);
  return {
    rule: "chain",
    do: "nav",
    track,
    patch: { chain, sel: [], steps: [], layers: ["rent", "boro"] },
  };
}

/** The open chain without the measures a search removed ("then take out rats"). */
function without(open: Chain, gone: readonly MeasureRef[] | undefined): Chain {
  if (gone === undefined || gone.length === 0) return open;
  const steps = open.steps.filter((st) => !gone.some((g) => g.dataset === st.measure.dataset && g.cat === st.measure.cat));
  return steps.length ? { ...open, steps, sort: Math.min(open.sort, steps.length - 1) } : open;
}

const rankKeep = (rank: ViewSearch["rank"]): Pick<ChainStep, "keep" | "value"> =>
  rank ? { keep: rank, value: 10 } : { keep: "show" };

/** A ranking or map of one measure by area ("neighborhoods with the most rat inspections") as a chain's first step. */
function chainOfView(search: ViewSearch): Chain | undefined {
  const ds = search.layers.find((l) => l !== "boro" && l !== "rent");
  const grain = CHAIN_GRAINS.find((g) => g === search.level);
  if (!ds || !grain || search.sel.length || search.focus || search.query) return undefined;
  return {
    grain,
    scope: { kind: "city" },
    // A ranking keeps the ten it lit, so the stack starts from what was on screen.
    steps: [{ measure: { dataset: ds, ...(search.cat ? { cat: search.cat } : {}) }, norm: "d", ...rankKeep(search.rank) }],
    sort: 0,
  };
}

/**
 * Two or more measures read past a few words that change nothing (or, `partial`, past any words,
 * saying which were left out), when the words name no
 * neighborhood, tract or address (a place the chain can't scope would be dropped without a word).
 */
async function looseChain(text: string, env: RouteEnv, mode: "loose" | "partial"): Promise<Decision | undefined> {
  const { readChain } = await import("../../lib/chainRead");
  const got = readChain(text, false, mode);
  if (!got || got.addOnly) return undefined;
  if (env.places && !got.scopeLeft && placeDropped(text, got.chain, env.places)) return undefined;
  // A partial reading says what it left out ("rose", "rent burden"), never drops it quietly.
  const left = (got.left ?? []).length > 0 ? got.left : undefined;
  return {
    rule: mode === "loose" ? "chain-loose" : "chain-partial",
    do: "nav",
    track: { kind: "parse", text },
    ...(left ? { note: leftNote(left, got.chain.steps.length) } : {}),
    patch: { chain: got.chain, sel: [], steps: [], layers: ["rent", "boro"] },
  };
}

/**
 * Whether the words name a place the chain would drop: a neighborhood, tract or address, or a borough
 * the chain isn't scoped to ("the city" is read as Manhattan, and here means all of it).
 */
function placeDropped(text: string, chain: Chain, places: Places): boolean {
  const place = parseQuestion(text, places).place;
  if (!place) return false;
  if (place.kind !== "borough") return true;
  const scoped = chain.scope.kind === "borough" && chain.scope.id === place.id;
  return !scoped && !/\bcity\b/i.test(text);
}

/**
 * One measure cut over a named level ("manhattan neighborhoods with high crime"): a one-layer stack,
 * not a map of the measure (QA-460). A superlative ("cheapest", "most") stays the other answers' ranking.
 */
export async function cutAsked(text: string): Promise<boolean> {
  if (/\b(?:\w+est|most|least|worst|best|top|bottom)\b/i.test(text)) return false;
  const chain = (await import("../../lib/chainRead")).readChain(text, true)?.chain;
  const keep = chain?.steps.length === 1 ? chain.steps[0]?.keep : undefined;
  // With no level, only against the city said outright ("where are rats below average", QA-475).
  const level = chain?.grain !== undefined || /\b(?:average|avg|median|normal|typical|the city|citywide|city rate)\b/i.test(text);
  return level && (keep === "above" || keep === "below");
}

/**
 * One measure ranked over a named level ("neighborhoods with the fewest evictions", "top 10 ZIP codes
 * for shootings"): a one-layer stack of the top or bottom ten at that level, never a tract list or a
 * list of records (QA-443, QA-478).
 */
export async function rankAsked(text: string): Promise<boolean> {
  const chain = (await import("../../lib/chainRead")).readChain(text, true)?.chain;
  const st = chain?.steps.length === 1 ? chain.steps[0] : undefined;
  // A rate asked outright ("per home") is the rate recipe's, answered by Ask.
  if (chain?.grain === undefined || chain.grain === "tract" || st === undefined || st.norm !== "d") return false;
  return st.keep === "top" || st.keep === "bottom" || (RANKABLE.has(st.keep) && sideFor(st.keep, text) !== undefined);
}

/** One measure cut or ranked over a level, read as a one-layer stack. */
const oneCut = async (text: string) => (await cutAsked(text)) || (await rankAsked(text));

/** Answers a one-measure cut is read before: a map of the measure, a finding, Ask. */
const CUT_FROM = new Set(["map", "finding", "unread-ask", "asks-first", "not-parsed"]);

/**
 * The note for words a stack left out: one measure is shown, never "stacked" (QA-461). Two boroughs
 * named are said as the reason it shows the whole city, never as words left out (QA-495).
 */
function leftNote(left: readonly string[], steps: number): string {
  const boros = left.filter((w) => BORO_WORD.test(w));
  const rest = left.filter((w) => !BORO_WORD.test(w));
  const words = inLanguage(rest.join(" "), getLocale());
  let said = "";
  if (rest.length > 0) said = steps === 1 ? m.ch_partial_one({ words }) : m.ch_partial({ words });
  if (boros.length < 2) return said;
  const named = inLanguage(boros.join(" + "), getLocale()).replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const city = m.ch_boros_city({ boros: named });
  return said ? `${city} ${said}` : city;
}

const BORO_WORD = /^(?:the )?(?:bronx|brooklyn|queens|manhattan|staten island)$/i;

/** One measure over a level read past a few filler words ("pedestrian injuries concentrated relative to population"). */
async function looseOne(text: string): Promise<Decision | undefined> {
  const { readChain, scopeLeft } = await import("../../lib/chainRead");
  // "Which police precincts…": areas a stack doesn't hold are said in the note (QA-457, QA-459).
  const partial = scopeLeft(text);
  const got = readChain(text, true, partial ? "partial" : "loose");
  // Only with a count asked for ("relative to population"): "safest neighborhoods" stays Ask's ranking.
  // A lone measure with no level still reads as a stack here: there is no open chain to add it to.
  if (!got || got.chain.steps.length !== 1 || got.chain.steps[0]?.norm === "d") return undefined;
  const left = partial && (got.left ?? []).length > 0 ? got.left : undefined;
  return {
    rule: partial ? "chain-partial" : "chain-one",
    do: "nav",
    track: { kind: "parse", text },
    ...(left ? { note: leftNote(left, got.chain.steps.length) } : {}),
    patch: { chain: got.chain, sel: [], steps: [], layers: ["rent", "boro"] },
  };
}

/** "ZIP codes with the most evictions": one measure shown is cut to the ten highest (or lowest), ranked (demo #15). */
function topTen(chain: Chain, text: string): Chain {
  const st = chain.steps[0];
  const side = st === undefined ? undefined : sideFor(st.keep, text);
  if (chain.steps.length !== 1 || st === undefined || side === undefined || !RANKABLE.has(st.keep)) return chain;
  return { ...chain, steps: [{ ...st, keep: side, value: 10 }] };
}

/** Keeps a ranking word turns into a top or bottom ten: shown, or a word's own side ("lowest income", QA-480). */
const RANKABLE = new Set(["show", "above", "below"]);

/**
 * The end a keep turns into. A cut word's own "most" ("most expensive", "most dangerous") stays the
 * old ranking view, so above/below turn only on a plain ranking word ("lowest income", "rank by").
 */
function sideFor(keep: string, text: string): "top" | "bottom" | undefined {
  if (keep === "show") return rankSide(text);
  return /\b(?:most|worst)\b/i.test(text) ? undefined : rankSide(text);
}

/** Which end a ranking asks for: "fewest", "lowest" the bottom; "most", "highest", "rank by" the top. */
function rankSide(text: string): "top" | "bottom" | undefined {
  if (/\b(?:fewest|least|lowest|poorest|smallest)\b/i.test(text)) return "bottom";
  return /\b(?:most|highest|worst|biggest|largest|richest|rank|ranked|ranking|sort|sorted|order|ordered)\b/i.test(text) ? "top" : undefined;
}

/** One measure over a level that no other rule read ("ZIP codes with the most bars"): a one-step chain. */
async function singleChain(text: string, cut = false): Promise<Decision | undefined> {
  const { readChain } = await import("../../lib/chainRead");
  const got = readChain(text, true);
  // With no level, a cut against the city ("where are rats below average") opens at the finest one.
  if (!got || (got.addOnly && !cut)) return undefined;
  return {
    rule: "chain-one",
    do: "nav",
    track: { kind: "parse", text },
    patch: { chain: topTen(got.chain, text), sel: [], steps: [], layers: ["rent", "boro"] },
  };
}

async function decide(input: string, env: RouteEnv): Promise<Decision> {
  const { boot, search, places, here, hits, active, forceAsk, progress = () => {} } = env;
  let text = input;
  const bizFiles = { manifest: () => loadManifest(boot.root, boot.datasets, "businesses"), read: pubJson };
  const need = await (await import("../../lib/needStack")).needStack(text);
  if (need) return need;
  // "Is my car OK on 1st Ave & E 17th St?", "alternate side parking", "can I leave my car near
  // Stuyvesant Town tomorrow": the street cleaning map at that spot (ADR 0033), before any business
  // or address reading of the words (QA-240, QA-243). From a building page, at that building (QA-244).
  // "Food pantry near me", "soup kitchen in Bushwick", "bathroom near Union Square": the Help layer
  // filtered to what was asked, at the place named, at the reader for "near me", or where the map is.
  // "Help", "I need help": the Help layer with every kind on (an empty list is all of them).
  // "What benefits do I qualify for", "am I eligible for SNAP": the benefits checkup. Where the help
  // is ("SNAP office near me") stays with the Help layer below.
  // A benefits question can carry immigration status, income or a pregnancy, and the page promises
  // nothing answered is saved: the log keeps only that one was asked, as addresses keep "[address]".
  const chained = await chainOf(text, search);
  if (chained) return chained;
  if (benefitsAsked(text)) return { rule: "benefits", do: "page", track: { kind: "parse", text: "[benefits]" }, href: "/benefits" };
  // "No heat what do i do", "can my landlord evict me", "how do i get my deposit back": the tenant
  // help page at that topic. The words can tell of a household's trouble, so the log keeps only the topic.
  const topic = (await import("../../lib/tenantAsked")).tenantAsked(text);
  if (topic) return { rule: "tenant", do: "page", track: { kind: "parse", text: `[tenant help: ${topic}]` }, href: `/tenant-help#${topic}` };
  // "What does 02B mean", "what's a bad restaurant score", "how are restaurants graded": the guide to
  // restaurant grades, at the code's row when one is named. "Restaurants with a C in Astoria" is not this.
  // Loaded on a search, not with the page: no first view carries it.
  const { codeIn, gradesAsked } = await import("../../lib/gradesAsked");
  // "Donate", "how do I donate to Pier", "donar": the donate page. Giving things away stays with
  // search. Loaded on a search, like the grades words, so no page's first view carries it.
  const { donateAsked } = await import("../../lib/donateAsked");
  const { storiesAsked } = await import("../../lib/storiesAsked");
  if (donateAsked(text)) return { rule: "donate", do: "page", track: { kind: "parse", text }, href: "/donate" };
  // "Stories", "latest stories", "pier articles", "reportajes": the list of stories.
  if (storiesAsked(text)) return { rule: "stories", do: "page", track: { kind: "parse", text }, href: "/stories" };
  // "Streets Plan priority corridors", "priority intersections in brooklyn cb 3": the Streets Plan's
  // priority streets, at the board's page when one is named.
  const { priorityAsked, priorityHref } = await import("../priority-streets/asked");
  if (priorityAsked(text)) return { rule: "priority", do: "page", track: { kind: "parse", text }, href: priorityHref(text) };
  if (gradesAsked(text)) {
    const code = codeIn(text);
    return { rule: "grades", do: "page", track: { kind: "parse", text }, href: `/restaurant-grades${code ? `#${code}` : ""}` };
  }
  const helpKinds = helpKindsOf(text);
  const anyHelp = !helpKinds.length && helpAlone(text);
  const helpOn = !!boot.root.datasets.help;
  if (
    (helpKinds.length || anyHelp) &&
    (helpOn || (boot.root.datasets.restrooms && helpKinds.every((k) => k === "restrooms")))
  ) {
    progress(nearMe(text) ? m.app_progress_where_you_are() : m.app_progress_help_nearby());
    // A neighborhood, ZIP or borough the question names, at its middle.
    const areaAt = (t: string) => {
      const pl = places ? parseQuestion(t, places).place : undefined;
      if (!pl?.center || pl.loose || !["nta", "zip", "borough"].includes(pl.kind)) return undefined;
      const ntas = pl.kind === "nta" ? new Set(pl.id.split("+")) : undefined;
      return {
        lon: pl.center[0], lat: pl.center[1], zoom: pl.kind === "borough" ? 13 : 15, name: pl.name,
        // Whether a point lies in this neighborhood, by the tract nearest it.
        holds: ntas && places ? (x: number, y: number) => {
          let best: string | undefined, d = Infinity;
          for (const t of Object.values(places.tract)) {
            const e = (t[3] - x) ** 2 + ((t[4] - y) / 0.76) ** 2;
            if (e < d) [best, d] = [t[1], e];
          }
          return !!best && ntas.has(best);
        } : undefined,
      };
    };
    const hereLabel = here?.ref.startsWith("bbl:") ? here.label : undefined;
    const track: Track = { kind: "parse", text };
    if (!helpOn)
      return {
        rule: "restrooms",
        do: "page",
        track,
        href: await restroomHref(boot, text, hereLabel, search.z, areaAt),
      };
    return {
      rule: "help",
      do: "page",
      track,
      href: await helpHref(boot, text, helpKinds, {
        here: hereLabel,
        view: search.z,
        areaAt,
        whereAmI: env.whereAmI ?? (async () => undefined),
      }),
    };
  }
  if (boot.root.datasets.asp && parkingQuestion(text)) {
    progress(m.app_progress_spot());
    return {
      rule: "parking",
      do: "page",
      track: { kind: "parse", text },
      href: await parkHref(boot, text, here?.ref.startsWith("bbl:") ? here.label : undefined, search.z),
    };
  }
  // A ranking of places by race gets Ask's built-in answer, never a ranked map (lib/people).
  if (ranksByRace(text)) return { rule: "race-rank", do: "ask", text: text.trim() };
  // "Are there bedbugs at this address?" asked from a building page: about that building.
  if (aboutPage(text, here, places)) return { rule: "about-page", do: "ask", text: text.trim(), about: true };
  // A building typed by its name alone ("Empire State Building", "Stuy Town", "Barclays"): its home
  // report, before a business with the same words in its name (QA-233) or the neighborhood around it.
  if (!looksLikeAddress(text) && places && boot.root.datasets.placenames) {
    const named = await import("../../lib/buildingByName").then(
      (m) => m.buildingTyped(text, boot, places),
      () => undefined,
    );
    if (named)
      return { rule: "building-name", do: "page", track: { kind: "parse", text }, href: `/b/${named.bbl}#home-report` };
  }
  // A building named inside a question ("what did the Empire State Building look like in 1924",
  // "Barclays Center violations"): a question about that building, answered the way the same question
  // with its address is (lib/askLocal), never a map of the words around the name.
  if (!looksLikeAddress(text) && places && boot.root.datasets.placenames && boot.root.datasets.buildings) {
    const inside = await import("../../lib/buildingByName").then(
      (m) => m.buildingInText(text, boot, places),
      () => undefined,
    );
    if (inside) return { rule: "building-question", do: "ask", text: text.trim() };
  }
  // A subway station typed by its name ("Flushing Main St", "Atlantic Av", "103 St 6 train"): the
  // station on the Subway map with its next trains. One name at several stations asks which. A
  // neighborhood of the same name ("Forest Hills") stays the neighborhood; a measure stays a question.
  // Enter on a station picked from that list opens it.
  if (hits[active]?.href) return { rule: "picked", do: "hit", hit: hits[active] };
  if (places && boot.root.datasets.subwayfacts && text.trim().split(/\s+/).length <= 7) {
    const st = await import("../../lib/stationTyped")
      .then((m) => m.stationAsked(text, boot, places))
      .catch(() => undefined);
    if (st?.length === 1) return { rule: "station", do: "page", track: { kind: "parse", text }, href: st[0]!.href };
    if (st && st.length > 1)
      return {
        rule: "station-which",
        do: "choose",
        active: 0,
        note: m.app_note_stations({ n: String(st.length) }),
        hits: st.map((x, i) => ({
          id: -1 - i,
          label: x.label,
          lon: x.at[0],
          lat: x.at[1],
          tract: null,
          nta: null,
          href: x.href,
        })),
      };
  }
  // "When is the next L train at Bedford Av": a station named after "at" or "from" in a question about
  // trains is that station, with its next trains.
  const atStation = places && boot.root.datasets.subwayfacts ? await import("../../lib/stationTyped") : undefined;
  const asked = atStation?.stationAfterAt(text);
  if (atStation && asked) {
    const st = await atStation.stationAsked(asked, boot, places!).catch(() => undefined);
    if (st?.length === 1) return { rule: "station", do: "page", track: { kind: "parse", text }, href: st[0]!.href };
  }
  // A place typed part way or in a spelling the parser doesn't know ("bedford-stuy"), sent before its
  // row was chosen: that place, the row the list puts first.
  // A question with an address in it ("violations at 350 5th Ave") is about that address, read by the
  // address rules below: never swapped for a typeahead row, which drops the words asked.
  if (places && !looksLikeAddress(text) && !addressesIn(text).length && !parseQuestion(text, places).place) {
    const row = placesTyped(text, places)[0];
    if (row) text = row.go;
  }
  // A corner ("1st and 17th", "Atlantic and Flatbush"): the map around it, from the corner table.
  // Never two places ("Williamsburg and Bushwick") or a question with a measure in it.
  // Short on both sides and not a question, so "is it safe at night" never reads as a corner.
  const two =
    !looksLikeAddress(text) &&
    places &&
    !/[?]|^\s*(is|are|can|how|what|where|which|who|why|when|show|compare)\b/i.test(text)
      ? (await import("../../lib/corner")).cornerOf(text)?.filter((x) => x.trim().split(/\s+/).length <= 4)
      : undefined;
  if (
    two?.length === 2 &&
    places &&
    !two.every((x) => parseQuestion(x, places).place) &&
    !parseQuestion(text, places).patch.layers
  ) {
    const corner = await import("../../lib/corner").catch(() => undefined);
    const c = corner ? await corner.cornerTyped(boot, text).catch(() => undefined) : undefined;
    const { nearestTract } = await import("../../lib/namedPlaces");
    // The corner as a pin on the map, in the tract around it (QA-260's partial: centered on the corner).
    const at = (label: string, lon: number, lat: number) => {
      const id = nearestTract([lon, lat], places);
      return { kind: "address" as const, id: id ?? "", name: label, center: [lon, lat] as [number, number] };
    };
    if (c && "which" in c) {
      // The same corner in two boroughs: pick one, as for an address in two boroughs (89 E 42nd St).
      return {
        rule: "corner-which",
        do: "choose",
        active: -1,
        note: m.app_note_in_boroughs({ place: c.label, boroughs: boroughList(c.which.map((w) => w.boro)) }),
        hits: c.which.map((w, i) => ({
          id: -1 - i,
          label: `${c.label}, ${w.boro}`,
          lon: w.lon,
          lat: w.lat,
          tract: null,
          nta: null,
          place: at(`${c.label}, ${w.boro}`, w.lon, w.lat),
        })),
      };
    }
    if (c) {
      const p = at(`${c.spot.label}, ${BORO_LABEL[c.spot.boro] ?? ""}`.replace(/, $/, ""), c.spot.lon, c.spot.lat);
      return {
        rule: "corner",
        do: "place",
        track: { kind: "parse", text, ref: p.id ? `tract:${p.id}` : undefined },
        place: p,
        patch: { q: text },
      };
    }
    // Shaped like two streets but not a corner the city lists: say so, never send it to Ask,
    // whose daily limit would greet a first search (QA round 68c).
    if (corner?.streetShaped(two))
      return {
        rule: "corner-unknown",
        do: "say",
        note: m.app_note_no_corner({ a: two[0]!.trim(), b: two[1]!.trim() }),
      };
  }
  // A measure around an address ("rat complaints near 350 5th Ave"): the measure, for the census
  // tract the address is in, selected the same as a picked address (QA-198). The text stays as typed.
  // A list or a shape the map can't show ("failing restaurants near …") goes on to Ask, which keeps
  // the address too (lib/askLocal), and so does an address in two boroughs, which Ask asks about.
  const around = places ? nearAddress(text) : undefined;
  const listed =
    around && places
      ? (await import("../../lib/questions")).asksFirst(
          around.rest,
          parseQuestion(around.rest, places),
          boot.root.datasets,
        )
      : false;
  if (around && places && !listed) {
    const spot = await tractAt(around.address, text, places).catch(() => undefined);
    if (spot === "which") return { rule: "near-address-which", do: "ask", text: text.trim() };
    const p = spot ? parseQuestion(around.rest, places, spot) : undefined;
    if (spot && p?.understood && !p.compare && !measuresAsked(p))
      return {
        rule: "near-address",
        do: "place",
        track: { kind: "parse", text, ref: `tract:${spot.id}` },
        place: placeOf(p, spot) ?? spot,
        patch: { ...p.patch, q: text },
      };
  }
  // A question about addresses ("compare 350 5th Ave with 1 Stuyvesant Oval", "who owns 1 Broadway")
  // goes to Ask, which finds the buildings (lib/askLocal): not the address search, not the map parse.
  // So does the owner of a building asked by its name ("who is the landlord of Stuyvesant Town", QA-210).
  // An address with its neighborhood after it ("8911 Merrick Blvd Jamaica") is just the address, in that borough.
  // A listing's address ("30 Rockefeller Plaza, Unit 5, New York NY 10020"): the street and its borough.
  const listing = listingAddress(text);
  if (listing) text = listing;
  const inPlace = places ? addressInPlace(text, places) : undefined;
  if (inPlace) text = inPlace;
  // "Top 10 neighborhoods for street trees": a number before a level of areas counts them, never a house number (QA-451).
  const counted = /\b\d{1,3} (?:zip|postal|neighbou?rhoods?|nabes|hoods|census|tracts?|areas)\b/i.test(text);
  if ((forceAsk && !looksLikeAddress(text)) || (asksAboutAddress(text) && !counted) || namedBuilding(text) || ownerOfName(text))
    return { rule: forceAsk ? "forced" : "about-address", do: "ask", text: text.trim() };
  // A ZIP code alone ("10001", "zip 10001") opens its page.
  const zip = zipOnly(text);
  if (zip) {
    // A ZIP for one building or for post office boxes (10118 is the Empire State Building's) has no area of its own.
    if (places?.zip && !places.zip[zip] && boroughOfZip(zip))
      return {
        rule: "zip-building",
        do: "say",
        note: m.app_note_zip_building({ zip }),
      };
    if (places?.zip && !places.zip[zip])
      return { rule: "zip-unknown", do: "say", note: m.app_note_zip_unknown({ zip }) };
    return { rule: "zip", do: "page", track: { kind: "parse", text, ref: `zip:${zip}` }, href: `/z/${zip}` };
  }
  // A ZIP code with a topic ("11211 rent", "rent in 11211"): that ZIP, with that topic. Without this,
  // "11211 rent" read as a Queens house number (112-11) and opened a building there.
  const zt = zipTopic(text, places?.zip, (t) => addressesIn(t).length > 0);
  if (zt) {
    const p = parseQuestion(zt.rest, places);
    if (!p.understood || p.place || p.compare) return { rule: "zip-topic-ask", do: "ask", text: text.trim() };
    const c = places?.zip?.[zt.zip];
    return {
      rule: "zip-topic",
      do: "nav",
      track: { kind: "parse", text, ref: `zip:${zt.zip}` },
      patch: { ...p.patch, q: text, level: "zip", sel: [`zip:${zt.zip}`] },
      ...(c ? { compare: [c] } : {}),
    };
  }
  if (looksLikeAddress(text)) {
    const shown = hits[active];
    // Enter on the highlighted suggestion opens it, as in any typeahead (QA-125): the list names each
    // one's borough, so it is never a silent guess. The borough question below is for an Enter that
    // came before the list did.
    // A suggestion for an address typed with no borough ("200 Broadway") is still checked against the
    // other boroughs below: our index may list one borough's only, so the list can't offer the other.
    if (shown && (boroughNamed(text) || !shown.label || shown.place)) return { rule: "address-picked", do: "hit", hit: shown };
    progress(m.app_progress_address());
    // Our own address index first (the suggestion on screen, or one fetched when Enter came first).
    const own = shown ?? await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(text)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ data?: AddressHit[] }>) : { data: [] }))
      .then(
        (j) => j.data?.[0],
        () => undefined,
      );
    const boro = boroughNamed(text);
    const geo = own && boro ? [] : await geocodeAll(text).catch(() => []);
    const found = perBorough(geo.filter((c) => sameAddress(text, c.house, c.street) && (!boro || c.borough === boro)));
    // Our index holds one borough's "1 Main St"; the city's geocoder may know the same address in another.
    const elsewhere = own ? found.filter((c) => c.borough && !own.label.includes(c.borough)) : [];
    if (own && !elsewhere.length) return { rule: "address", do: "hit", hit: own };
    // The city's geocoder always answers, with the nearest street it knows: keep only the typed
    // number on the typed street, in the typed borough if one is named.
    const typed = text.split(",")[0]!.trim();
    // "311 complaints" reads as house 311 on a street called Complaints. With no such address and a
    // measure the parse knows, it goes on as a question below instead of a dead end.
    const asked = !own && !found.length && parseQuestion(text, places, shownPlace(search, places)).understood;
    const track: Track = { kind: "address", text: "[address]" };
    if (!own && !found.length && !asked) {
      // A slip in the street ("350 Fith Ave"): the closest addresses to pick from, never opened as if found.
      const near = await fetch(`/api/v1/search?v=3&fuzzy=1&q=${encodeURIComponent(text)}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ data?: AddressHit[] }>) : { data: [] }))
        .then(
          (j) => j.data ?? [],
          () => [] as AddressHit[],
        );
      if (near.length)
        return {
          rule: "address-fuzzy",
          do: "choose",
          track,
          hits: near,
          active: -1,
          note: m.app_note_near_match({ typed }),
        };
      return {
        rule: "address-unknown",
        do: "say",
        track,
        note: m.app_note_no_match({ typed }),
      };
    }
    if (!asked && (own || found.length > 1)) {
      // The same address in several boroughs: ask which, with each one to pick.
      // Manhattan's first: of two "89 E 42nd St", the one people mean is usually Grand Central (QA re-test 61).
      const first = (l: string) => (/\b(Manhattan|New York)\b/.test(l) ? 0 : 1);
      const ownBoro = own?.label.match(/, (Manhattan|Brooklyn|Queens|Bronx|Staten Island)\b/)?.[1];
      const boros = own
        ? [ownBoro ?? "one borough", ...elsewhere.map((c) => c.borough ?? "")]
        : found.map((c) => c.borough ?? "");
      return {
        rule: "address-which",
        do: "choose",
        track,
        active: 0,
        note: m.app_note_address_in_boroughs({ address: typed, boroughs: boroughList([...boros].sort((a, b) => first(a) - first(b))) }),
        // Each choice in one style, "350 5th Avenue, Manhattan", whichever index it came from (QA round 54).
        hits: [
          ...(own ? [{ ...own, label: addressChoice(own.label, ownBoro) }] : []),
          ...(own ? elsewhere : found).map((c, i) => ({
            id: -1 - i,
            label: addressChoice(c.place.name, c.borough),
            lon: c.place.center[0],
            lat: c.place.center[1],
            tract: null,
            nta: null,
            place: c.place,
          })),
        ].sort((a, b) => first(a.label) - first(b.label)),
      };
    }
    if (!asked) {
      const a = found[0]!.place;
      return { rule: "address-geocoded", do: "place", track, place: a, patch: { q: a.name } };
    }
  }
  // The place on screen, for "here" and "my block" (QA-146) and a measure typed alone (QA-156).
  const shown = shownPlace(search, places);
  const p = parseQuestion(text, places, shown);
  // "Who lives here", "ethnic makeup": the place's People here block (census race and origin).
  // A time asked of it ("since 2015", "how has it changed") is said back: the census block is one
  // five-year estimate, so there is no year-by-year change in who lives there to draw.
  const timed = Object.keys(p.patch).length > 0 && Object.entries(p.patch).every(([k, v]) => k === "from" || k === "to" || (k === "lens" && v === "change"));
  const sinceNote = timed
    ? m.app_note_census_one_estimate()
    : undefined;
  if (CENSUS_RE.test(text) && (!Object.keys(p.patch).length || timed)) {
    const named =
      p.place && p.place.kind !== "address" && p.place.kind !== "borough" ? `${p.place.kind}:${p.place.id}` : undefined;
    const open =
      named ??
      (search.sel.length === 1
        ? search.sel[0]
        : search.focus?.startsWith("nta:") && !search.focus.includes("+") && !measuresOf(search.query)
          ? search.focus
          : undefined);
    if (!named && !open && !measuresOf(search.query))
      return {
        rule: "people-which",
        do: "say",
        note: m.app_note_people_which(),
      };
    const track: Track = { kind: "parse", text };
    // A neighborhood of several NTAs ("Astoria") is a focus, not one selection (QA-159).
    if (named?.startsWith("nta:") && named.includes("+"))
      return {
        rule: "people",
        do: "people",
        track,
        ...(sinceNote ? { note: sinceNote } : {}),
        landing: { rule: "people", do: "place", place: p.place!, patch: { q: text } },
      };
    if (open && (named || !search.sel.length)) {
      const [kind] = open.split(":") as [string];
      return {
        rule: "people",
        do: "people",
        track,
        ...(sinceNote ? { note: sinceNote } : {}),
        landing: {
          rule: "people",
          do: "nav",
          patch: { sel: [open], level: kind === "nta" ? "nta" : kind === "zip" ? "zip" : "tract", q: text },
        },
      };
    }
    return { rule: "people", do: "people", track, ...(sinceNote ? { note: sinceNote } : {}) };
  }
  // A kind of place in an area ("laundromats in Astoria", "libraries near Grand Central", "parks in
  // the Bronx"): the places themselves, as numbered dots with a card each (lib/kindPlaces), when the
  // words name no measure the map draws, or name places a set lists one by one ("daycare in Crown
  // Heights" is the child care centers, not a shaded count of them).
  if (!p.compare) {
    const measured = p.patch.layers?.some((l) => l !== "boro" && l !== "rent");
    const k = await import("../../lib/kindPlaces")
      .then((m) => (m.kindWords(text) ? m.kindMatch(text, boot) : undefined))
      .catch(() => undefined);
    if (k && (!measured || k.source === "facility"))
      return { rule: "kind-places", do: "ask", text: text.trim() };
  }
  // A kind of business ("smoke shops in Bed-Stuy", "laundromats"): its licensed businesses as dots,
  // listed with cards when an area is named,
  // from the businesses index with no model call, so it answers at Ask's daily limit too (QA-187).
  // "Who is the landlord of …" asks who, not for a kind of business ("Landlord or Real Estate
  // Agent" licenses), so it goes on to Ask's owner answer (QA-210).
  // A question a local answer claims ("worst landlords in the Bronx") is that answer, never a kind
  // of business whose name shares a word ("Landlord or Real Estate Agent" licenses).
  const questions = await import("../../lib/questions");
  // Where Ask's analysis recipes run, a question asking for a finding (a trend, a link between two
  // things, what buildings with a problem are like) goes to them before any map (ADR 0039).
  if (env.recipes && !env.mapReading && questions.findingAsked(text)) return { rule: "finding", do: "ask", text: text.trim() };
  // Crime by subway station before its set is published: not Ask's, whose nearest answer ranks areas;
  // the reader says plainly that it isn't held (./gate).
  const stationsUnheld = !boot.root.datasets.subwaycrime && (await import("../../lib/askLocal")).subwayCrimeQuery(text) !== undefined;
  const first = !env.mapReading && !stationsUnheld && questions.asksFirst(text, p, boot.root.datasets);
  if (!first && !p.understood && !p.compare && boot.root.datasets.businesses && !/^\s*(who|whose)\b/i.test(text)) {
    const kind = await (async () => {
      const f = (await bizFiles.manifest())?.files;
      if (!f?.index || !f.kinds) return undefined;
      const [{ kindAsked }, index, names] = await Promise.all([
        import("../../lib/kinds"),
        pubJson<BusinessIndex>(f.index),
        import("../../lib/namedPlaces"),
      ]);
      // A place's name beats a kind word inside it: "Queensbridge Houses" is never auction houses (QA-228).
      const nameIndex = await names.loadNames(boot).catch(() => undefined);
      return kindAsked(nameIndex ? names.withoutNames(text, nameIndex) : text, index.kinds);
    })().catch(() => undefined);
    // In an area ("laundromats in Astoria"): the places themselves as numbered dots with cards (lib/kindPlaces).
    if (kind && (p.place || /\b(near|around|close to)\b/i.test(text)))
      return { rule: "license-kind-places", do: "ask", text: text.trim() };
    if (kind) {
      const patch = { layers: ["dcwp", "boro"] as LayerId[], cat: kind[0], q: text };
      if (p.place) return { rule: "license-kind", do: "place", track: { kind: "parse", text }, place: p.place, patch };
      return { rule: "license-kind", do: "nav", track: { kind: "parse", text }, patch };
    }
  }
  // A business named in full ("greenberg's bagels", "joe's pizza health grade") opens its page,
  // before restaurant questions go to Ask. A place name wins: "harlem" is the neighborhood.
  // A name the place-name index knows in full opens that place, with no written answer: "Empire State
  // Building" its building page, "Breukelen Houses" the map around it (QA-233, QA-237). Never a business
  // whose name starts with it ("Empire State Building And Home Repairs", a Bronx contractor).
  // A place only guessed from one shared word ("Washington" of Washington Heights) doesn't stop a whole name (QA-288).
  const whole =
    (!p.place || p.place.loose) && !p.compare && places
      ? await import("../../lib/namedPlaces").then((m) => m.wholeName(text, boot)).catch(() => undefined)
      : undefined;
  if (whole) {
    if (whole.b != null)
      return { rule: "place-name", do: "page", track: { kind: "parse", text }, href: `/b/${whole.b}` };
    const found = await namedSpot(text, boot, places!).catch(() => undefined);
    if (found)
      return { rule: "place-name", do: "place", track: { kind: "parse", text }, place: found.spot, patch: { q: text } };
  }
  // A business with its neighborhood, before or after the name ("elder hudson yards", "joe's pizza
  // in billyburg"): the name in and around that place, read as any search reads a place. Its page for
  // one location, a pick for several. When the map reads the words as a measure ("pizza in
  // williamsburg"), only a name with a word the reader couldn't read ("joes") is a business.
  if (p.place && !p.place.loose && !p.compare && places) {
    const split = await import("../../lib/businessPlace")
      .then((m) => {
        const got = m.splitPlace(text, places);
        return got && { name: got.name, near: m.nearPlace(got.place, places) };
      })
      .catch(() => undefined);
    const left = async (name: string) => {
      const plan = await planOf(name, env).catch(() => undefined);
      const ws = new Set(nameWords(name));
      return !!plan?.unread.some((w) => ws.has(w));
    };
    if (split && (!p.understood || (await left(split.name)))) {
      const biz = await import("../../lib/businessName").then(
        (m) => m.nameMatch(split.name, bizFiles, p.understood, split.near),
        () => null,
      );
      if (biz && "id" in biz) return { rule: "business-place", do: "biz", track: { kind: "parse", text }, id: biz.id };
      if (biz && "which" in biz) return businessWhich(biz);
    }
  }
  // A landlord asked for by name ("Pinnacle landlord", "Acme Management"): its owner network's page,
  // before a business that shares the name.
  const landlordFirst = !p.place && !p.compare && !p.patch.rank && landlordAsked(text);
  if (landlordFirst) {
    const ll = await landlordDecision(text, boot);
    if (ll) return ll;
  }
  if (!p.place && !p.compare) {
    const biz = await import("../../lib/businessName").then(
      (m) => m.nameMatch(text, bizFiles, p.understood),
      () => null,
    );
    if (biz && "id" in biz) return { rule: "business", do: "biz", track: { kind: "parse", text }, id: biz.id };
    // "Which of its locations?" only when the words aren't a question the map answers: "noise complaints"
    // is the 311 measure, not a pick among Noise NYC Inc.'s two shops.
    // The line asks to pick one, so the locations are listed under the box, each opening its page.
    // A question the map half answers ("is joe's pizza clean": the grades) still asks which location
    // when a word of the chain's name is one the reader couldn't read, so the name isn't dropped (QA-349).
    const nameLeft = async (b: { label: string }) => {
      const plan = await planOf(text, env).catch(() => undefined);
      const name = new Set(nameWords(b.label.split(", ")[0]!));
      return !!plan?.unread.some((w) => name.has(w));
    };
    if (biz && "which" in biz && (!p.understood || (biz.branches[0] && (await nameLeft(biz.branches[0])))))
      return businessWhich(biz);
    // A name the map doesn't read and no business carries ("Pinnacle Group"): a landlord's, if one has it.
    if (!landlordFirst && !p.understood && !p.patch.rank) {
      const ll = await landlordDecision(text, boot);
      if (ll) return ll;
    }
  }
  // "Noise complaints from 2016 to 2025": the years named, year by year, beside the map (lib/yearRange),
  // whatever else the words could open. A place known only by a landmark's name is left to the map's reading.
  if (p.understood && p.patch.from != null && !measuresAsked(p) && !(places && (!p.place || p.place.loose) && trailingPlace(text))) {
    const yq = (await import("../../lib/yearRange")).yearRangeQuery(p);
    const ds = yq?.measures[0] && "dataset" in yq.measures[0] ? yq.measures[0].dataset : undefined;
    if (yq && ds && boot.root.datasets[ds])
      return { rule: "year-range", do: "nav", track: { kind: "parse", text }, patch: { ...p.patch, q: text, query: yq } };
  }
  // Shapes the map can't show (a year to date, a trend in one place, named restaurants…) go to Ask (lib/questions).
  if (first) return { rule: "asks-first", do: "ask", text: text.trim() };
  // "Bronx vs Brooklyn evictions": two boroughs side by side, which Ask's compare lays out (QA-491).
  if (!p.compare && (await import("../../lib/needStack")).boroughsCompared(text)) return { rule: "compare-boroughs", do: "ask", text: text.trim() };
  if (p.compare) {
    // "Astoria vs Long Island City": the neighborhoods side by side, the same as shift-clicking them.
    return {
      rule: "compare",
      do: "nav",
      track: { kind: "compare", text },
      patch: { ...p.patch, q: text, level: "nta", sel: p.compare.map((x) => `nta:${x.id}`) },
      compare: p.compare.map((x) => x.center),
    };
  }
  // Another measure for the place on the map is added beside the one there (lib/stack).
  const stacked = stackOnto(search, p, (t) => places?.tract[t]?.[1]);
  if (stacked && "full" in stacked)
    return {
      rule: "stack-full",
      do: "say",
      note: m.app_note_four_max(),
    };
  if (stacked) {
    // Never dropped without a word: past the cap, say which ones aren't on.
    return {
      rule: "stack",
      do: "stack",
      track: { kind: "parse", text },
      patch: { query: relateQuery(stacked.refs), focus: stacked.focus, sel: [], q: text, rank: undefined },
      ...(stacked.dropped
        ? {
            note: m.app_note_four_max_dropped({ count: stacked.dropped.length, list: andList(stacked.dropped.map(refName)) }),
          }
        : {}),
    };
  }
  const steps = nextSteps(p, search.steps, /\b(rent|rents|price|prices|cost|change|rose)\b/i.test(text));
  if (steps) {
    // A step builds on the questions before it, so it keeps the steps and starts the rest over.
    return {
      rule: "steps",
      do: "nav",
      track: { kind: "steps", text },
      patch: {
        steps,
        q: text,
        ...(p.patch.lens ? { lens: p.patch.lens } : { lens: "amount" as const }),
        ...(p.patch.dollars ? { dollars: p.patch.dollars } : {}),
        level: "tract",
      },
    };
  }
  if (!p.understood) {
    // Keyboard mashing ("asdfgh") is no question: say so, with what the box reads, and no written answer.
    const { isNonsense, NONSENSE_NOTE } = await import("../../lib/nonsense");
    if (!p.place && isNonsense(text)) return { rule: "nonsense", do: "say", note: NONSENSE_NOTE };
    return { rule: "not-parsed", do: "ask", text: text.trim() };
  }
  const track: Track = {
    kind: "parse",
    text,
    ref:
      p.place && ["tract", "nta", "zip", "borough"].includes(p.place.kind)
        ? `${p.place.kind}:${p.place.id}`
        : undefined,
  };
  // A new question replaces the view: nothing from an earlier question lingers (lib/viewState).
  // With a place, the question and the place are one step in history.
  // Several measures with no neighborhood to line them up in (a borough, the city): the first is on
  // the map, and the note says so and how to see them all, so none is dropped silently.
  // "Rats near Grand Central", "noise in Stuy Town": a place known by its name (lib/namedPlaces), as
  // the census tract it is in, named by the place asked around (QA-132). The text stays as typed.
  const named = places && (!p.place || p.place.loose) && !p.compare ? trailingPlace(text) : undefined;
  const found = named && places ? await namedSpot(named.name, boot, places).catch(() => undefined) : undefined;
  const spot = found?.spot;
  // Words after the name ("at night") are still the question's (QA-229).
  const there = found ? parseQuestion(`${named!.rest} ${found.extra}`.trim(), places, found.spot) : undefined;
  // Asked about the area around the name ("is it safe near the Empire State Building"), the question
  // Ask answers for a neighborhood goes to Ask, which reads it for the name's neighborhood (QA-220/222),
  // rather than a tract's profile under a map of complaints.
  const hood = spot && named!.by !== "in" ? places!.nta[places!.tract[spot.id]?.[1] ?? ""]?.[0] : undefined;
  if (hood) {
    const asked = `${named!.rest} ${found!.extra}`.replace(/[?.!\s]+$/, "").trim();
    const qs = await import("../../lib/questions");
    const inHood = `${asked} in ${hood}`;
    if (asked && qs.asksFirst(inHood, parseQuestion(inHood, places), boot.root.datasets))
      return { rule: "named-place-ask", do: "ask", text: text.trim() };
  }
  if (spot && there?.understood && !there.compare && !measuresAsked(there))
    return {
      rule: "named-place",
      do: "place",
      track: { kind: "parse", text, ref: `tract:${spot.id}` },
      place: placeOf(there, spot) ?? spot,
      patch: { ...there.patch, q: text },
    };
  const several = measuresAsked(p);
  // A measure asked with no place named is about the place on screen (QA-156): "rats" with Astoria
  // selected is Astoria's rats, so the next measure stacks there instead of the city starting over.
  const at = placeOf(p, shown);
  // "Rats in JFK" with no place found: the whole city, said plainly, never a silent fallback.
  const lost = at ? undefined : unknownPlace(text, p);
  const note = several
    ? `Showing ${refName(several[0]!)} only. For several, name one place: "${several.map(refName).join(", ")} in Astoria".`
    : lost
      ? m.app_note_unknown_place({ place: lost })
      : undefined;
  if (at)
    return { rule: "map", do: "place", track, place: at, patch: { ...p.patch, q: text }, ...(note ? { note } : {}) };
  return { rule: "map", do: "nav", track, patch: { ...p.patch, q: text }, ...(note ? { note } : {}) };
}

const BORO_LABEL: Record<number, string> = {
  1: "Manhattan",
  2: "Bronx",
  3: "Brooklyn",
  4: "Queens",
  5: "Staten Island",
};

/** The census tract a place known by its name is in, as a place the map selects, named by that place. */
async function namedSpot(
  name: string,
  boot: Boot,
  places: Places,
): Promise<{ spot: Place; extra: string } | undefined> {
  const m = await import("../../lib/namedPlaces");
  const index = await m.loadNames(boot);
  const lead = index ? m.findLeading(name, index) : undefined;
  const p = lead?.place;
  const tract = p ? await m.tractOfName(p, boot, places) : undefined;
  const t = tract ? places.tract[tract] : undefined;
  return p && tract && t
    ? {
        spot: { kind: "tract", id: tract, name: `${t[0]}, ${t[2]} (around ${p.n})`, center: [t[3], t[4]] },
        extra: lead.extra,
      }
    : undefined;
}

/**
 * The census tract an address is in, as a place the map selects, in the borough the text names.
 * "which" when no borough is named and the address is in two (QA-200): never a silent pick.
 */
async function tractAt(address: string, text: string, places: Places): Promise<Place | "which" | undefined> {
  const boro = boroughNamed(text.slice(text.toLowerCase().indexOf(address.toLowerCase())));
  if (!boro && (await (await import("../../lib/building")).boroughsOfAddress(address).catch(() => [])).length > 1)
    return "which";
  const r = await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(boro ? `${address}, ${boro}` : address)}`);
  if (!r.ok) return undefined;
  const hit = ((await r.json()) as { data?: { tract?: string | null; label?: string }[] }).data?.[0];
  const t = hit?.tract ? places.tract[hit.tract] : undefined;
  // Named by the address it was asked around, so the answer says which one it read (QA-200).
  return hit?.tract && t
    ? { kind: "tract", id: hit.tract, name: `${t[0]}, ${t[2]} (around ${hit.label ?? address})`, center: [t[3], t[4]] }
    : undefined;
}

