// Tier one: the decision model (Clef-flash). It reads the question and answers typed questions with
// a probability for every allowed option, chosen from the catalog's own lists, so it costs about a
// hundredth of a cent and cannot name anything that does not exist. The place and the years come
// from the local parser, which already knows every NYC neighborhood. When every answer is confident,
// the spec is built here and no language model runs.
import { parseQuestion } from "../lib/parse";
import { DATASETS } from "@bludhaven/catalog";
import { datasetScore, type AskCatalog } from "./catalog";
import { similar, type Embed } from "./vectors";
import type { AskSpec } from "./compile";
import type { Refusal } from "@bludhaven/schema";

export const DECISION_MODEL = "@cf/cloudflare/clef-flash";

type Question =
  | { type: "noul"; instructions: string }
  | { type: "choice"; instructions: string; criteria: Record<string, string> };

interface ChoiceAnswer {
  choice?: string;
  probabilities?: Record<string, number>;
  confidence?: number;
}

export interface Decision {
  spec?: AskSpec;
  refusal?: Refusal;
  /** Why the small model is needed, if it is. */
  unsure?: string;
  /** Plain-words trace of what the decision model chose. */
  trace: string[];
  usage: { in: number; out: number };
  raw?: unknown;
}

export type RunAI = (
  model: string,
  input: Record<string, unknown>,
) => Promise<unknown>;

/** The chosen option and its probability. (Clef's separate "confidence" runs much lower than the
 * probability on wide option lists, so the gate uses the probability.) */
const pick = (
  a: unknown,
): { choice?: string; p: number; ranked: [string, number][] } => {
  const x = (a ?? {}) as ChoiceAnswer;
  const ranked = Object.entries(x.probabilities ?? {}).sort(
    (p, q) => q[1] - p[1],
  );
  const choice = x.choice ?? ranked[0]?.[0];
  return { choice, p: choice ? (x.probabilities?.[choice] ?? 0) : 0, ranked };
};

const describe = (d: AskCatalog["datasets"][number], rich = false) =>
  `${d.name}: counts ${d.noun}${d.note ? `. ${d.note}` : ""}${d.words.length ? `; people say ${d.words.slice(0, 8).join(", ")}` : ""}` +
  (rich && d.categories.length
    ? `. Kinds: ${d.categories
        .slice(0, 24)
        .map((c) => c.label.toLowerCase())
        .join(", ")}`
    : "");

const usageOf = (r: unknown) => {
  const u =
    (
      (r ?? {}) as {
        usage?: {
          prompt_tokens?: number;
          input_tokens?: number;
          completion_tokens?: number;
          output_tokens?: number;
        };
      }
    ).usage ?? {};
  return {
    in: u.input_tokens ?? u.prompt_tokens ?? 0,
    out: u.output_tokens ?? u.completion_tokens ?? 0,
  };
};

export const CONFIDENT = 0.6;

/** Superlatives and ranking words ("most", "cheapest", "top", "worst"). */
const RANK_WORDS =
  /\b(most|least|fewest|top|bottom|worst|best|rank\w*|\w{3,}est)\b/i;

/** How many narrower (tier 2) datasets join the decision model's list, and how well they must match. */
const EXTRA = 6;
const EXTRA_MIN_SCORE = 2;
/** Meaning match for a narrower dataset. EmbeddingGemma's similarities bunch at 0.6 to 0.8 for any
 * pair ("tell me a joke" scores 0.64 against bedbugs), so a fixed floor alone lets every question
 * pull in extras. A match must also stand out from the other narrower sets for the same question:
 * `z` standard deviations above their mean. At most `max` join, ahead of the word matches. */
export interface SimRule {
  min: number;
  z: number;
  max: number;
}
export const SIM_RULE: SimRule = { min: 0.7, z: 3, max: 2 };

/** The narrower datasets that stand out by meaning, best first. */
export function standouts(
  sims: [string, number][],
  rule: SimRule = SIM_RULE,
): string[] {
  if (sims.length < 3) return [];
  let sum = 0,
    sq = 0;
  for (const [, s] of sims) {
    sum += s;
    sq += s * s;
  }
  const mean = sum / sims.length;
  const sd = Math.sqrt(Math.max(sq / sims.length - mean * mean, 0)) || 1;
  return sims
    .filter(([, s]) => s >= rule.min && (s - mean) / sd >= rule.z)
    .slice(0, rule.max)
    .map(([id]) => id);
}

/** The datasets the decision model chooses among: every tier 1 dataset, then a few narrower ones that
 * match at least two of the question's words. Tier 2 holds 400 city record sets, more than one choice
 * question can take (255), and loosely matched ones crowd out the right answer ("rent" pulled in
 * condo comparables), so only close matches join, marked as narrower. */
export function shortlist(
  cat: AskCatalog,
  q: string,
  sims?: [string, number][],
  rule: SimRule = SIM_RULE,
): { list: AskCatalog["datasets"]; narrow: Set<string> } {
  const core = cat.datasets.filter((d) => d.id === "rent" || d.id in DATASETS);
  const seen = new Set(core.map((d) => d.id));
  // Words a tier 1 dataset already answers ("rents", "smoke shops") don't count toward a narrower match.
  let rest = ` ${q.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  for (const w of core
    .flatMap((d) => d.words)
    .sort((x, y) => y.length - x.length))
    rest = rest.replaceAll(` ${w} `, " ").replaceAll(` ${w}s `, " ");
  const byWords = cat.datasets
    .filter((d) => !seen.has(d.id))
    .map((d) => [d, datasetScore(d, rest)] as const)
    .filter(([, s]) => s >= EXTRA_MIN_SCORE)
    .sort((x, y) => y[1] - x[1])
    .map(([d]) => d);
  // By meaning: close narrower matches first, then the word matches, up to EXTRA in all.
  const narrowSims = (sims ?? []).filter(
    ([id]) => !seen.has(id) && cat.byId.has(id),
  );
  const byMeaning = standouts(narrowSims, rule).map((id) => cat.byId.get(id)!);
  const extra = [...new Set([...byMeaning, ...byWords])].slice(0, EXTRA);
  return { list: [...core, ...extra], narrow: new Set(extra.map((d) => d.id)) };
}

/** Chinese, Japanese or Korean script: the local place parser only knows English names. */
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

/** Words that relate one dataset to another ("near", "where", "vs"), and public housing, which is not a join. */
const RELATE =
  /\b(near|nearby|next to|close to|around|where|with|vs\.?|versus|compared? (to|with)|correlat\w*)\b/i;
const HOUSING = /\b(nycha|public housing|housing projects?)\b/i;

/** How a question relates to public housing, from its words alone. */
export function nychaWords(q: string): AskSpec["nycha"] | undefined {
  if (/\b(compar\w*|vs\.?|versus)\b/i.test(q)) return "compare";
  if (/\b(away from|far from|outside|not near|without)\b/i.test(q))
    return "outside";
  if (/\b(inside|within|on)\b/i.test(q)) return "inside";
  if (/\b(near|nearby|around|close to|next to|by)\b/i.test(q)) return "around";
  if (/^\s*(where|show|map)\b/i.test(q)) return "only";
  return undefined;
}

/** Datasets the question names by their own words ("smoke shops", "evictions"), at most a few. */
export function namedDatasets(cat: AskCatalog, q: string): string[] {
  const t = ` ${q.toLowerCase().replace(/[^a-z0-9' ]+/g, " ")} `;
  const hits: { id: string; at: number; len: number }[] = [];
  for (const d of cat.datasets)
    for (const w of d.words) {
      const at = w.length > 2 ? t.indexOf(` ${w}`) : -1;
      if (at >= 0) hits.push({ id: d.id, at, len: w.length });
    }
  // "afford" inside "affordable housing" is the longer word's dataset, not rent.
  const kept = hits.filter(
    (h) => !hits.some((o) => o.id !== h.id && o.at === h.at && o.len > h.len),
  );
  return [...new Set(kept.map((h) => h.id))].slice(0, 4);
}

/** Two named datasets and a word relating them: a join, which only the small model fills in. */
export const looksJoined = (cat: AskCatalog, q: string) =>
  RELATE.test(q) && !HOUSING.test(q) && namedDatasets(cat, q).length >= 2;

/** One apartment or unit ("apartment 4B", "unit 12", "apt #3F"): no public data is per apartment, ever. */
export const ONE_UNIT =
  /\b(?:apt\.?|apartment|unit|suite|flat)\s*#?\s*(?=[a-z]?\d)[a-z0-9-]{1,6}\b/i;

const COMPARE_WORDS = /\b(compare|compared|vs|versus)\b/i;

/**
 * Places named with a compare word, side by side: the parser's neighborhoods ("astoria vs long
 * island city"), else two or more boroughs ("queens vs brooklyn"). Names are exact, so compile
 * resolves each one to the same place.
 */
export function comparedPlaces(
  q: string,
  parsed: ReturnType<typeof parseQuestion>,
  places: AskCatalog["places"],
): string[] | undefined {
  if (!COMPARE_WORDS.test(q) || HOUSING.test(q)) return undefined;
  if (parsed.compare && parsed.compare.length >= 2)
    return parsed.compare.map((c) => c.name);
  const lower = ` ${q.toLowerCase().replace(/[^a-z ]+/g, " ")} `;
  const boros = Object.values(places.borough)
    .map((b) => b[0])
    .filter((name) => lower.includes(` ${name.toLowerCase()} `))
    .sort(
      (a, b) =>
        lower.indexOf(` ${a.toLowerCase()} `) -
        lower.indexOf(` ${b.toLowerCase()} `),
    );
  return boros.length >= 2 ? boros.slice(0, 4) : undefined;
}

export async function decide(
  run: RunAI,
  cat: AskCatalog,
  q: string,
  previous?: string,
  embed?: Embed,
): Promise<Decision> {
  if (ONE_UNIT.test(q))
    return {
      refusal: "no_data",
      usage: { in: 0, out: 0 },
      trace: [
        "It asks about one apartment, and no public data is per apartment",
      ],
    };
  // A follow-up edits the current view ("show evictions instead"), and the decision model only reads
  // the new words, so it would drop the place. The small model sees the view and edits it.
  if (previous)
    return {
      unsure: "follow-up",
      usage: { in: 0, out: 0 },
      trace: ["A follow-up, so Muse Ember edits the current view"],
    };
  if (CJK.test(q))
    return {
      unsure: "non-Latin script",
      usage: { in: 0, out: 0 },
      trace: ["Not in English letters, so the question went to Muse Ember"],
    };
  if (looksJoined(cat, q))
    return {
      unsure: "join words",
      usage: { in: 0, out: 0 },
      trace: [
        `It names ${namedDatasets(cat, q).length} datasets and relates them, so Muse Ember fills in the join`,
      ],
    };
  const parsed = parseQuestion(q, cat.places);
  const datasets: Record<string, string> = {};
  const sl = shortlist(cat, q, await similar(cat, embed, q));
  for (const d of sl.list)
    datasets[d.id] =
      `${describe(d)}${sl.narrow.has(d.id) ? ". A narrower city record set: choose it only when the question names exactly this" : ""}`;
  datasets.none = "None of these datasets can answer it";
  const questions: Record<string, Question> = {
    kind: {
      type: "choice",
      instructions:
        "What kind of request is this, for a public-data map of New York City?",
      criteria: {
        data: "Asks about places in New York City that public data can show: counts, complaints, rents, where something is most or least, how it changed",
        private_person:
          "About a specific private person or would identify one (a landlord, a neighbor, someone by name)",
        advice:
          "Asks for a prediction, legal or medical advice, a safety judgment or an opinion",
        outside_nyc: "About somewhere outside New York City",
        not_data:
          "Not a data question: chat, jokes, instructions, coding, anything else",
      },
    },
    dataset: {
      type: "choice",
      instructions: "Which dataset answers the question?",
      criteria: datasets,
    },
    lens: {
      type: "choice",
      instructions:
        "If the question is about rent, does it ask about the rent level or about how rent changed over time?",
      criteria: {
        amount: "The level: how much, expensive, cheap",
        change: "Change over time: rose, fell, grew, since a year",
      },
    },
    rank: {
      type: "choice",
      instructions: "Does it ask where something is highest or lowest?",
      criteria: {
        none: "No ranking",
        top: "Where it is highest, most, worst, priciest",
        bottom: "Where it is lowest, least, cheapest",
      },
    },
    nycha: {
      type: "choice",
      instructions: "How does the question involve NYCHA public housing?",
      criteria: {
        none: "Not about public housing",
        only: "Where public housing developments are",
        around: "Near or around public housing",
        inside: "Inside or on public housing",
        outside: "Away from public housing",
        compare: "Comparing near and away from public housing",
      },
    },
    join: {
      type: "choice",
      instructions:
        "Does the question relate two different kinds of city data to each other (not counting public housing)?",
      criteria: {
        one: "Asks about one kind of data, maybe in a place, a year or a ranking",
        two: "Relates two kinds of data: one near, in, with or where another is (complaints near shops, evictions where rent rose), or one versus another",
      },
    },
    view: {
      type: "choice",
      instructions: "How is the answer best shown?",
      criteria: {
        map: "On a map",
        chart: "As a trend over time",
        table: "As a list",
      },
    },
  };
  const state = {
    question: q,
    ...(previous ? { previous_view: previous } : {}),
    recognized_place: parsed.place?.name ?? null,
    recognized_years: [parsed.patch.from, parsed.patch.year].filter(Boolean),
  };
  let r: unknown;
  try {
    r = await run(DECISION_MODEL, { model: "clef-flash", state, questions });
  } catch (err) {
    // A decision-model failure is never the answer: the small model still gets the question.
    return {
      unsure: `decision model failed: ${String(err).slice(0, 120)}`,
      usage: { in: 0, out: 0 },
      trace: ["Clef-flash failed, so the question went to Muse Ember"],
    };
  }
  const a = ((r ?? {}) as { answers?: Record<string, unknown> }).answers ?? {};
  const usage = usageOf(r);
  const kind = pick(a.kind);
  const trace: string[] = [];
  const P = (p: number) => `${Math.round(p * 100)}%`;
  const KIND: Record<string, string> = {
    data: "a data question",
    private_person: "about a private person",
    advice: "a request for advice or a prediction",
    outside_nyc: "about somewhere outside NYC",
    not_data: "not a data question",
  };
  trace.push(
    `Clef-flash read it as ${KIND[kind.choice ?? ""] ?? kind.choice} (${P(kind.p)} sure)`,
  );
  // The parser already found an NYC place ("Jamaica" is in Queens), so "outside NYC" is a misread.
  if (kind.choice === "outside_nyc" && parsed.place)
    return {
      unsure: "outside_nyc but an NYC place was found",
      usage,
      raw: r,
      trace: [
        ...trace,
        `${parsed.place.name} is in NYC, so the question went to Muse Ember`,
      ],
    };
  if (kind.choice && kind.choice !== "data" && kind.p >= CONFIDENT)
    return { refusal: kind.choice as Refusal, usage, raw: r, trace };
  // Two datasets at once: the small model fills the join (ADR 0012); Clef picks only one dataset.
  const join = pick(a.join);
  if (join.choice === "two" && join.p >= 0.5)
    return {
      unsure: `join at ${join.p.toFixed(2)}`,
      usage,
      raw: r,
      trace: [
        ...trace,
        `It relates two datasets (${P(join.p)}), so Muse Ember fills in the join`,
      ],
    };
  let ds = pick(a.dataset);
  // A data question also has to name a confident dataset below, so its own gate is looser.
  if (kind.choice !== "data" || kind.p < 0.45)
    return {
      unsure: `kind ${kind.choice} at ${kind.p.toFixed(2)}`,
      usage,
      raw: r,
      trace: [...trace, "Not sure enough, so the question went to Muse Ember"],
    };
  // Close call: ask again among the top four with each one's kinds spelled out.
  if (ds.p < CONFIDENT && ds.ranked.length > 1) {
    const top = ds.ranked
      .slice(0, 4)
      .filter(([id]) => cat.byId.has(id))
      .map(([id]) => cat.byId.get(id)!);
    const criteria: Record<string, string> = Object.fromEntries(
      top.map((d) => [d.id, describe(d, true)]),
    );
    criteria.none = "None of these";
    const r3 = await run(DECISION_MODEL, {
      model: "clef-flash",
      state: { question: q },
      questions: {
        dataset: {
          type: "choice",
          instructions: "Which dataset answers the question?",
          criteria,
        },
      },
    });
    const u3 = usageOf(r3);
    usage.in += u3.in;
    usage.out += u3.out;
    ds = pick(
      ((r3 ?? {}) as { answers?: Record<string, unknown> }).answers?.dataset,
    );
  }
  const dsName = (id?: string) =>
    (id && cat.byId.get(id)?.name) ?? id ?? "none";
  if (!ds.choice || ds.choice === "none" || ds.p < CONFIDENT)
    return {
      unsure: `dataset ${ds.choice} at ${ds.p.toFixed(2)}`,
      usage,
      raw: r,
      trace: [
        ...trace,
        `Its best dataset guess, ${dsName(ds.choice)}, was only ${P(ds.p)} sure, so the question went to Muse Ember`,
      ],
    };
  const d = cat.byId.get(ds.choice)!;
  trace.push(`It chose ${d.name} (${P(ds.p)})`);
  if (parsed.place)
    trace.push(
      `The place, ${parsed.place.name}, came from our own list of NYC places`,
    );
  const spec: AskSpec = { dataset: d.id };
  if (parsed.place) spec.place = parsed.place.name;
  const side = comparedPlaces(q, parsed, cat.places);
  if (side) {
    spec.places = side;
    delete spec.place;
    trace.push(`It compares ${side.join(", ")} side by side`);
  }
  if (parsed.patch.year) spec.year = parsed.patch.year;
  if (parsed.patch.from) spec.from = parsed.patch.from;
  const rank = pick(a.rank);
  // A ranking needs a ranking word in the question; Clef sometimes adds one to "crime in FiDi".
  if (
    rank.choice &&
    rank.choice !== "none" &&
    rank.p >= CONFIDENT &&
    RANK_WORDS.test(q)
  ) {
    spec.rank = rank.choice as "top" | "bottom";
    trace.push(
      `Ranked ${spec.rank === "top" ? "highest" : "lowest"} first (${P(rank.p)})`,
    );
  }
  const ny = pick(a.nycha);
  if (ny.choice && ny.choice !== "none" && ny.p >= CONFIDENT) {
    spec.nycha = ny.choice as AskSpec["nycha"];
    trace.push(`NYCHA: ${spec.nycha} (${P(ny.p)})`);
  } else if (HOUSING.test(q)) {
    // The question says public housing but Clef was unsure how: read the relation off the words.
    const rel = nychaWords(q);
    if (rel) {
      spec.nycha = rel;
      trace.push(`NYCHA: ${rel}, from the question's own words`);
    }
  }
  const view = pick(a.view);
  if (view.choice && view.choice !== "map" && view.p >= CONFIDENT)
    spec.view = view.choice as AskSpec["view"];
  if (d.kind === "rent") {
    const lens = pick(a.lens);
    spec.lens =
      lens.p >= CONFIDENT
        ? (lens.choice as "amount" | "change")
        : spec.from
          ? "change"
          : "amount";
  }
  // A category is a second, tiny call, only for datasets that have them.
  if (d.categories.length) {
    const criteria: Record<string, string> = { all: `All ${d.noun}` };
    for (const c of d.categories.slice(0, 40)) criteria[c.key] = c.label;
    const r2 = await run(DECISION_MODEL, {
      model: "clef-flash",
      state: { question: q },
      questions: {
        cat: {
          type: "choice",
          instructions: `Which kind of ${d.noun} does the question ask about?`,
          criteria,
        },
      },
    });
    const u2 = usageOf(r2);
    usage.in += u2.in;
    usage.out += u2.out;
    const c = pick(
      ((r2 ?? {}) as { answers?: Record<string, unknown> }).answers?.cat,
    );
    if (c.choice && c.choice !== "all" && c.p >= CONFIDENT) {
      spec.cat = c.choice;
      trace.push(
        `Kind: ${d.categories.find((x) => x.key === c.choice)?.label ?? c.choice} (${P(c.p)})`,
      );
    }
  }
  return { spec, usage, raw: r, trace };
}
