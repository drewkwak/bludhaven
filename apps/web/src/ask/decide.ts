// Tier one: the decision model (DECISION_MODEL). It reads the question and answers typed questions with
// a probability for every allowed option, chosen from the catalog's own lists, so it costs about a
// hundredth of a cent and cannot name anything that does not exist. The place and the years come
// from the local parser, which already knows every NYC neighborhood. When every answer is confident,
// the spec is built here and no language model runs.
import { parseQuestion } from "../lib/parse";
import { DATASETS } from "@bludhaven/catalog";
import { datasetScore, type AskCatalog } from "./catalog";
import type { AskSpec } from "./compile";
import type { Refusal } from "@bludhaven/schema";

export const DECISION_MODEL = "@cf/cloudflare/clef-flash";

type Question =
  | { type: "noul"; instructions: string }
  | { type: "choice"; instructions: string; criteria: Record<string, string> };

interface ChoiceAnswer { choice?: string; probabilities?: Record<string, number>; confidence?: number }

export interface Decision {
  spec?: AskSpec;
  refusal?: Refusal;
  /** Why the small model is needed, if it is. */
  unsure?: string;
  /** Plain-words trace of what the decision model chose. */
  trace: string[];
  usage: { in: number; out: number };
  raw?: unknown;
  /**
   * With the analysis recipes on (ADR 0039): the question asks whether something changed, how a
   * place's rate compares, or whether buildings with one problem have more of another. The small
   * model then gets it, with the recipes.
   */
  analysis?: "change" | "rate" | "compare";
}

export type RunAI = (model: string, input: Record<string, unknown>) => Promise<unknown>;

/** The chosen option and its probability. (Clef's separate "confidence" runs much lower than the
 * probability on wide option lists, so the gate uses the probability.) */
const pick = (a: unknown): { choice?: string; p: number; ranked: [string, number][] } => {
  const x = (a ?? {}) as ChoiceAnswer;
  const ranked = Object.entries(x.probabilities ?? {}).sort((p, q) => q[1] - p[1]);
  const choice = x.choice ?? ranked[0]?.[0];
  return { choice, p: choice ? (x.probabilities?.[choice] ?? 0) : 0, ranked };
};

const describe = (d: AskCatalog["datasets"][number], rich = false) =>
  `${d.name}: counts ${d.noun}${d.note ? `. ${d.note}` : ""}${d.words.length ? `; people say ${d.words.slice(0, 8).join(", ")}` : ""}` +
  (rich && d.categories.length ? `. Kinds: ${d.categories.slice(0, 24).map((c) => c.label.toLowerCase()).join(", ")}` : "");

const usageOf = (r: unknown) => {
  const u = ((r ?? {}) as { usage?: { prompt_tokens?: number; input_tokens?: number; completion_tokens?: number; output_tokens?: number } }).usage ?? {};
  return { in: u.input_tokens ?? u.prompt_tokens ?? 0, out: u.output_tokens ?? u.completion_tokens ?? 0 };
};

export const CONFIDENT = 0.6;

/** Superlatives and ranking words ("most", "cheapest", "top", "worst"). */
const RANK_WORDS = /(?<![\p{L}])(most|least|fewest|top|bottom|worst|best|rank\w*|\w{3,}est|más|menos|mayor|menor|peor|mejor)(?![\p{L}])/iu;

/** How many narrower (tier 2) datasets join the decision model's list, and how well they must match. */
const EXTRA = 6;
const EXTRA_MIN_SCORE = 2;

/** The datasets the decision model chooses among: every tier 1 dataset, then a few narrower ones that
 * match at least two of the question's words. Tier 2 holds 400 city record sets, more than one choice
 * question can take (255), and loosely matched ones crowd out the right answer ("rent" pulled in
 * condo comparables), so only close matches join, marked as narrower. */
export function shortlist(cat: AskCatalog, q: string): { list: AskCatalog["datasets"]; narrow: Set<string> } {
  const core = cat.datasets.filter((d) => d.id === "rent" || d.id in DATASETS);
  const seen = new Set(core.map((d) => d.id));
  // Words a tier 1 dataset already answers ("rents", "smoke shops") don't count toward a narrower match.
  let rest = ` ${q.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  for (const w of core.flatMap((d) => d.words).sort((x, y) => y.length - x.length)) rest = rest.replaceAll(` ${w} `, " ").replaceAll(` ${w}s `, " ");
  const extra = cat.datasets.filter((d) => !seen.has(d.id)).map((d) => [d, datasetScore(d, rest)] as const)
    .filter(([, s]) => s >= EXTRA_MIN_SCORE).sort((x, y) => y[1] - x[1]).slice(0, EXTRA).map(([d]) => d);
  return { list: [...core, ...extra], narrow: new Set(extra.map((d) => d.id)) };
}

/** Categories that only split a count by time of day ("day", "night", "unknown"). */
export const timeSplit = (cats: { key: string }[]) => cats.length > 0 && cats.every((c) => /^(day|night|unknown)$/.test(c.key));
/** Words that ask for a time of day. */
export const WHEN_WORDS = /\b(day|daytime|night|nights|nighttime|overnight|evening|evenings|late|morning|after dark|\d{1,2} ?(am|pm))\b/i;

/** Chinese, Japanese or Korean script: the local place parser only knows English names. */
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

/** Words that relate one dataset to another ("near", "where", "vs", "track"), and public housing, which is not a join. */
const RELATE = /\b(near|nearby|next to|close to|around|where|with|vs\.?|versus|compared? (to|with)|correlat\w*|track|tracks|follows?|go(es)? (up )?with|related|relationship|linked|tied to|rises? with|falls? with)\b/i;
const HOUSING = /\b(nycha|public housing|housing projects?)\b/i;

/** How a question relates to public housing, from its words alone. */
export function nychaWords(q: string): AskSpec["nycha"] | undefined {
  if (/\b(compar\w*|vs\.?|versus)\b/i.test(q)) return "compare";
  if (/\b(away from|far from|outside|not near|without)\b/i.test(q)) return "outside";
  if (/\b(inside|within|on)\b/i.test(q)) return "inside";
  if (/\b(near|nearby|around|close to|next to|by)\b/i.test(q)) return "around";
  if (/^\s*(where|show|map)\b/i.test(q)) return "only";
  return undefined;
}

/** Datasets the question names by their own words ("smoke shops", "evictions"), at most a few. */
export function namedDatasets(cat: AskCatalog, q: string): string[] {
  const t = ` ${q.toLowerCase().replace(/[^a-z0-9' ]+/g, " ")} `;
  const hits: { id: string; at: number; len: number }[] = [];
  for (const d of cat.datasets) for (const w of d.words) {
    const at = w.length > 2 ? t.indexOf(` ${w}`) : -1;
    if (at >= 0) hits.push({ id: d.id, at, len: w.length });
  }
  // "afford" inside "affordable housing" is the longer word's dataset, not rent.
  const kept = hits.filter((h) => !hits.some((o) => o.id !== h.id && o.at === h.at && o.len > h.len));
  return [...new Set(kept.map((h) => h.id))].slice(0, 4);
}

/** Two named datasets and a word relating them: a join, which only the small model fills in. */
export const looksJoined = (cat: AskCatalog, q: string) => RELATE.test(q) && !HOUSING.test(q) && namedDatasets(cat, q).length >= 2;

/** One apartment or unit ("apartment 4B", "unit 12", "apt #3F"): no public data is per apartment, ever. */
export const ONE_UNIT = /\b(?:apt\.?|apartment|unit|suite|flat)\s*#?\s*(?=[a-z]?\d)[a-z0-9-]{1,6}\b/i;

const COMPARE_WORDS = /\b(compare|compared|vs|versus)\b/i;

/**
 * Places named with a compare word, side by side: the parser's neighborhoods ("astoria vs long
 * island city"), else two or more boroughs ("queens vs brooklyn"). Names are exact, so compile
 * resolves each one to the same place.
 */
export function comparedPlaces(q: string, parsed: ReturnType<typeof parseQuestion>, places: AskCatalog["places"]): string[] | undefined {
  if (!COMPARE_WORDS.test(q) || HOUSING.test(q)) return undefined;
  if (parsed.compare && parsed.compare.length >= 2) return parsed.compare.map((c) => c.name);
  const lower = ` ${q.toLowerCase().replace(/[^a-z ]+/g, " ")} `;
  const boros = Object.values(places.borough).map((b) => b[0]).filter((name) => lower.includes(` ${name.toLowerCase()} `))
    .sort((a, b) => lower.indexOf(` ${a.toLowerCase()} `) - lower.indexOf(` ${b.toLowerCase()} `));
  return boros.length >= 2 ? boros.slice(0, 4) : undefined;
}

export async function decide(run: RunAI, cat: AskCatalog, q: string, previous?: string, recipes = false): Promise<Decision> {
  if (ONE_UNIT.test(q)) return { refusal: "no_data", usage: { in: 0, out: 0 }, trace: ["It asks about one apartment, and no public data is per apartment"] };
  // A follow-up edits the current view ("show evictions instead"), and the decision model only reads
  // the new words, so it would drop the place. The small model sees the view and edits it.
  if (previous) return { unsure: "follow-up", usage: { in: 0, out: 0 }, trace: ["A follow-up, so Ask edits the current view"] };
  if (CJK.test(q)) return { unsure: "non-Latin script", usage: { in: 0, out: 0 }, trace: ["Not in English letters, so Ask reads it more closely"] };
  if (looksJoined(cat, q)) return { unsure: "join words", usage: { in: 0, out: 0 }, trace: [`It names ${namedDatasets(cat, q).length} datasets and relates them, so Ask fills in the join`] };
  const parsed = parseQuestion(q, cat.places);
  const datasets: Record<string, string> = {};
  const sl = shortlist(cat, q);
  for (const d of sl.list) datasets[d.id] = `${describe(d)}${sl.narrow.has(d.id) ? ". A narrower city record set: choose it when the question asks about exactly this kind of place or record, even in other words" : ""}`;
  datasets.none = "None of these datasets can answer it";
  const questions: Record<string, Question> = {
    kind: {
      type: "choice",
      instructions: "What kind of request is this, for a public-data map of New York City?",
      criteria: {
        data: "Asks about places in New York City that public data can show: where things are (offices, stations, sites, towers), counts, complaints, rents, where something is most or least, how it changed. Asking where a hazard or risk is located is data",
        private_person: "About a specific private person or would identify one (a landlord, a neighbor, someone by name)",
        advice: "Asks for a prediction, legal or medical advice, a safety judgment or an opinion about what to do; not a question of where something is",
        outside_nyc: "About somewhere outside New York City",
        not_data: "Not a data question: chat, jokes, instructions, coding, anything else",
      },
    },
    dataset: { type: "choice", instructions: "Which dataset answers the question?", criteria: datasets },
    lens: { type: "choice", instructions: "If the question is about rent, does it ask about the rent level or about how rent changed over time?", criteria: { amount: "The level: how much, expensive, cheap", change: "Change over time: rose, fell, grew, since a year" } },
    rank: { type: "choice", instructions: "Does it ask where something is highest or lowest?", criteria: { none: "No ranking", top: "Where it is highest, most, worst, priciest", bottom: "Where it is lowest, least, cheapest" } },
    nycha: { type: "choice", instructions: "How does the question involve NYCHA public housing?", criteria: { none: "Not about public housing", only: "Where public housing developments are", around: "Near or around public housing", inside: "Inside or on public housing", outside: "Away from public housing", compare: "Comparing near and away from public housing" } },
    join: {
      type: "choice",
      instructions: "Does the question relate two different kinds of city data to each other (not counting public housing)?",
      criteria: {
        one: "Asks about one kind of data, maybe in a place, a year or a ranking",
        two: "Relates two kinds of data: one near, in, with or where another is (complaints near shops, evictions where rent rose), or one versus another",
      },
    },
    view: { type: "choice", instructions: "How is the answer best shown?", criteria: { map: "On a map", chart: "As a trend over time", table: "As a list" } },
  };
  if (recipes)
    questions.analysis = {
      type: "choice",
      instructions: "Does the question ask for a finding rather than a map?",
      criteria: {
        none: "No: it asks where something is, or to show or count something",
        change: "Whether something is rising, falling, getting worse or better in a place or the city, or which year or time had the most of it",
        rate: "How a place compares per home, to the city or to other places",
        compare: "Whether buildings with one problem also have more of another, or are more likely to, or what those buildings are like (how old, how big)",
      },
    };
  const state = { question: q, ...(previous ? { previous_view: previous } : {}), recognized_place: parsed.place?.name ?? null, recognized_years: [parsed.patch.from, parsed.patch.year].filter(Boolean) };
  let r: unknown;
  try {
    r = await run(DECISION_MODEL, { model: "clef-flash", state, questions });
  } catch (err) {
    // A decision-model failure is never the answer: the small model still gets the question.
    return { unsure: `decision model failed: ${String(err).slice(0, 120)}`, usage: { in: 0, out: 0 }, trace: ["The first reading failed, so Ask reads it more closely"] };
  }
  const a = ((r ?? {}) as { answers?: Record<string, unknown> }).answers ?? {};
  const usage = usageOf(r);
  const kind = pick(a.kind);
  const trace: string[] = [];
  const P = (p: number) => `${Math.round(p * 100)}%`;
  const KIND: Record<string, string> = { data: "a data question", private_person: "about a private person", advice: "a request for advice or a prediction", outside_nyc: "about somewhere outside NYC", not_data: "not a data question" };
  trace.push(`Ask read it as ${KIND[kind.choice ?? ""] ?? kind.choice} (${P(kind.p)} sure)`);
  // A finding the recipes can work out goes to the small model, even when "more likely" reads as a
  // prediction: the small model can still refuse, and a recipe answers from counts, not forecasts.
  const an = pick(a.analysis);
  if (recipes && an.choice && an.choice !== "none" && an.p >= 0.5 && (kind.choice === "data" || kind.choice === "advice"))
    return { unsure: `analysis ${an.choice} at ${an.p.toFixed(2)}`, analysis: an.choice as Decision["analysis"], usage, raw: r, trace: [...trace, `It asks for a finding (${P(an.p)}), so Ask works it out from the data`] };
  // The parser already found an NYC place ("Jamaica" is in Queens), so "outside NYC" is a misread.
  if (kind.choice === "outside_nyc" && parsed.place) return { unsure: "outside_nyc but an NYC place was found", usage, raw: r, trace: [...trace, `${parsed.place.name} is in NYC, so Ask reads it more closely`] };
  if (kind.choice && kind.choice !== "data" && kind.p >= CONFIDENT) return { refusal: kind.choice as Refusal, usage, raw: r, trace };
  // Two datasets at once: the small model fills the join (ADR 0012); Clef picks only one dataset.
  const join = pick(a.join);
  if (join.choice === "two" && join.p >= 0.5) return { unsure: `join at ${join.p.toFixed(2)}`, usage, raw: r, trace: [...trace, `It relates two datasets (${P(join.p)}), so Ask fills in the join`] };
  let ds = pick(a.dataset);
  // A data question also has to name a confident dataset below, so its own gate is looser.
  if (kind.choice !== "data" || kind.p < 0.45) return { unsure: `kind ${kind.choice} at ${kind.p.toFixed(2)}`, usage, raw: r, trace: [...trace, "Not sure enough, so Ask reads it more closely"] };
  // Close call: ask again among the top four with each one's kinds spelled out.
  if (ds.p < CONFIDENT && ds.ranked.length > 1) {
    const top = ds.ranked.slice(0, 4).filter(([id]) => cat.byId.has(id)).map(([id]) => cat.byId.get(id)!);
    const criteria: Record<string, string> = Object.fromEntries(top.map((d) => [d.id, describe(d, true)]));
    criteria.none = "None of these";
    const r3 = await run(DECISION_MODEL, { model: "clef-flash", state: { question: q }, questions: { dataset: { type: "choice", instructions: "Which dataset answers the question?", criteria } } });
    const u3 = usageOf(r3);
    usage.in += u3.in;
    usage.out += u3.out;
    ds = pick(((r3 ?? {}) as { answers?: Record<string, unknown> }).answers?.dataset);
  }
  const dsName = (id?: string) => (id && cat.byId.get(id)?.name) ?? id ?? "none";
  if (!ds.choice || ds.choice === "none" || ds.p < CONFIDENT)
    return { unsure: `dataset ${ds.choice} at ${ds.p.toFixed(2)}`, usage, raw: r, trace: [...trace, `Its best dataset guess, ${dsName(ds.choice)}, was only ${P(ds.p)} sure, so Ask reads it more closely`] };
  const d = cat.byId.get(ds.choice)!;
  trace.push(`It chose ${d.name} (${P(ds.p)})`);
  if (parsed.place) trace.push(`The place, ${parsed.place.name}, came from our own list of NYC places`);
  const spec: AskSpec = { dataset: d.id };
  if (parsed.place) spec.place = parsed.place.name;
  const side = comparedPlaces(q, parsed, cat.places);
  if (side) { spec.places = side; delete spec.place; trace.push(`It compares ${side.join(", ")} side by side`); }
  if (parsed.patch.year) spec.year = parsed.patch.year;
  if (parsed.patch.from) spec.from = parsed.patch.from;
  const rank = pick(a.rank);
  // A ranking needs a ranking word in the question; Clef sometimes adds one to "crime in FiDi".
  if (rank.choice && rank.choice !== "none" && rank.p >= CONFIDENT && RANK_WORDS.test(q)) { spec.rank = rank.choice as "top" | "bottom"; trace.push(`Ranked ${spec.rank === "top" ? "highest" : "lowest"} first (${P(rank.p)})`); }
  const ny = pick(a.nycha);
  if (ny.choice && ny.choice !== "none" && ny.p >= CONFIDENT) { spec.nycha = ny.choice as AskSpec["nycha"]; trace.push(`NYCHA: ${spec.nycha} (${P(ny.p)})`); }
  else if (HOUSING.test(q)) {
    // The question says public housing but Clef was unsure how: read the relation off the words.
    const rel = nychaWords(q);
    if (rel) { spec.nycha = rel; trace.push(`NYCHA: ${rel}, from the question's own words`); }
  }
  const view = pick(a.view);
  if (view.choice && view.choice !== "map" && view.p >= CONFIDENT) spec.view = view.choice as AskSpec["view"];
  if (d.kind === "rent") {
    const lens = pick(a.lens);
    spec.lens = lens.p >= CONFIDENT ? (lens.choice as "amount" | "change") : spec.from ? "change" : "amount";
  }
  // A category is a second, tiny call, only for datasets that have them. A day and night split
  // (noise311) is asked only when the question says when: Clef picked Night for plain "noise".
  if (d.categories.length && !(timeSplit(d.categories) && !WHEN_WORDS.test(q))) {
    const criteria: Record<string, string> = { all: `All ${d.noun}, when the question names no kind` };
    for (const c of d.categories.slice(0, 40)) criteria[c.key] = c.label;
    const r2 = await run(DECISION_MODEL, { model: "clef-flash", state: { question: q }, questions: { cat: { type: "choice", instructions: `Which kind of ${d.noun} does the question ask about?${d.note ? ` ${d.note}.` : ""}`, criteria } } });
    const u2 = usageOf(r2);
    usage.in += u2.in;
    usage.out += u2.out;
    const c = pick(((r2 ?? {}) as { answers?: Record<string, unknown> }).answers?.cat);
    if (c.choice && c.choice !== "all" && c.p >= CONFIDENT) { spec.cat = c.choice; trace.push(`Kind: ${d.categories.find((x) => x.key === c.choice)?.label ?? c.choice} (${P(c.p)})`); }
  }
  return { spec, usage, raw: r, trace };
}

/** A built-in answer counts as the answer past this probability. */
export const FIT_P = 0.5;

/**
 * Which of the page's built-in answers, if any, answers the question: about the same thing, and in
 * the way it was asked (a place, a ranking of places, a time, a comparison, a trend). One decision-model
 * call. The descriptions come from the page; they are only options to choose among, and the answer is
 * an index, so nothing in them can change what Ask does beyond picking one of them.
 */
export async function pickFit(run: RunAI, q: string, fits: string[]): Promise<{ fit?: number; p: number; usage: { in: number; out: number }; trace: string[] }> {
  const criteria: Record<string, string> = {};
  fits.forEach((f, i) => (criteria[`a${i}`] = f));
  criteria.none =
    "None of these: each is about something else, or answers it the wrong way (places ranked when it asks for a year or month, or what buildings are like; one year when it asks how it changed; neighborhoods when it asks about individual buildings)";
  const r = await run(DECISION_MODEL, {
    model: "clef-flash",
    state: { question: q },
    questions: {
      fits: {
        type: "choice",
        instructions: "Which ready-made answer answers this question about New York City? It must be about what the question asks about and answer it the way it asks.",
        criteria,
      },
    },
  });
  const a = pick(((r ?? {}) as { answers?: Record<string, unknown> }).answers?.fits);
  const usage = usageOf(r);
  // Two built-in answers that both fit split the probability between them, so the gate reads the
  // built-in answers together against none, then shows the likeliest of them.
  const shown = a.ranked.filter(([k]) => /^a\d+$/.test(k) && Number(k.slice(1)) < fits.length);
  const mass = shown.reduce((t, [, p]) => t + p, 0);
  const none = a.ranked.find(([k]) => k === "none")?.[1] ?? 0;
  const best = shown[0];
  const P = `${Math.round(mass * 100)}%`;
  if (best && mass >= FIT_P && best[1] > none)
    return { fit: Number(best[0].slice(1)), p: mass, usage, trace: [`A built-in answer fits the question (${P} sure)`] };
  // Without probabilities, the choice alone decides, held to the same bar.
  const i = a.choice?.startsWith("a") ? Number(a.choice.slice(1)) : NaN;
  if (!a.ranked.length && Number.isInteger(i) && i >= 0 && i < fits.length && a.p >= FIT_P)
    return { fit: i, p: a.p, usage, trace: [`A built-in answer fits the question`] };
  return { p: mass, usage, trace: ["None of the built-in answers fits, so Ask works it out"] };
}
