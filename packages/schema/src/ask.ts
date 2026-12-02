// C5 + C7: the Ask contract. A question goes to /api/v1/ask; the answer is a typed view (the same
// URL state a typed question produces) plus a headline *template*. Numbers never come from a model:
// the browser fills each {slot} from the data it draws, and a template holding any other number is
// rejected (Ask plan, "Guardrails and accuracy").

import type { Analysis } from "./askfacts";

export const ASK_MAX_CHARS = 300;

export interface AskRequest {
  q: string;
  /** Deep analysis: plan several views and return them as a report (slower, a few cents at most). */
  deep?: boolean;
  /** The view the question builds on (serialized C7 search), for follow-ups like "now in Queens". */
  context?: Record<string, string | number>;
  /** How the question was started, for the question log (C12): typed, a follow-up chip, a starter, a retry. */
  via?: AskVia;
  /**
   * Built-in answers the page already has for the question, each described in a few plain words
   * ("Neighborhoods ranked by the Heat Vulnerability Index"). Ask first checks whether one of them
   * answers what was asked (`AskAnswer.fit`), and only if none does, answers it itself.
   */
  fits?: string[];
}

/** At most this many built-in answers are offered to Ask, each at most ASK_FIT_CHARS long. */
export const ASK_MAX_FITS = 4;
export const ASK_FIT_CHARS = 200;

export const ASK_VIAS = ["typed", "followup", "starter", "retry"] as const;
export type AskVia = (typeof ASK_VIAS)[number];

/** Slots a headline may use; the browser fills them from the view it draws. */
export const SLOTS = [
  "value", "measure", "place", "period", "top", "topValue", "bottom", "bottomValue", "count",
  // A joined question (a where step): the primary measure in the lit areas and elsewhere, their
  // ratio ("2.1×"), and the two measures' rank correlation in words and number ("moderate, 0.42").
  "inValue", "outValue", "ratio", "corr",
] as const;
export type Slot = (typeof SLOTS)[number];

export const REFUSALS = ["no_data", "private_person", "advice", "outside_nyc", "not_data"] as const;
export type Refusal = (typeof REFUSALS)[number];

export interface AskAnswer {
  /** Serialized C7 search for the answer's view; the client navigates to it. */
  search: Record<string, string | number>;
  /** "{value} median rent in {place}, {period}." */
  headline: string;
  /** Plain words for what was assumed ("Count per tract", "2020 neighborhoods"). */
  assumptions: string[];
  /** At most three follow-up questions. */
  followups: string[];
  refusal?: Refusal;
  /** Deep analysis: a titled report of several views, each with its own headline template. */
  report?: { title: string; sections: { title: string; search: Record<string, string | number>; headline: string }[] };
  /** One sentence for a refusal, naming the nearest data we do have. */
  message?: string;
  /**
   * An analysis recipe's result (ADR 0039): numbers our code computed, worded by the page from its
   * own templates, and the names of the places it names, by id.
   */
  analysis?: { result: Analysis; names: Record<string, string> };
  /** The index in `AskRequest.fits` of the built-in answer that answers the question; the page shows it. */
  fit?: number;
  how: {
    /** local: a follow-up view the browser opened from an earlier answer, with no model. */
    route: "decision" | "model" | "cache" | "fallback" | "local";
    /** Model ids that ran, in order. */
    models: string[];
    /** What this question cost, in US dollars. */
    cost: number;
    ms: number;
    /** What each model did, in plain words, in order ("Show your work"). */
    steps?: string[];
    /**
     * The question's row in the question log (C12): a random id, not tied to the visitor, that the
     * browser sends back with follow-up and drill-down clicks on this answer. Absent when nothing logs.
     */
    qid?: string;
  };
}

/** Ask streams when the request accepts this type: one AskEvent per line, steps first, the answer last. */
export const ASK_STREAM = "application/x-ndjson";

/**
 * One line of a streamed answer. Steps are plain words about what is running ("Clef-flash is
 * reading the question"), never numbers from the data; the answer is the same AskAnswer the JSON
 * route returns, and an error ends the stream the way a problem+json would.
 */
export type AskEvent =
  | { type: "step"; text: string }
  | { type: "answer"; answer: AskAnswer }
  | { type: "error"; title: string };

const NUMBER_WORDS =
  /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|billion|dozen|half|quarter|double[ds]?|tripled?|percent|majority|most of|least of)\b/i;

/**
 * A headline is valid when every {slot} is known and no number appears outside a slot, except the
 * years the view itself names. Returns the reason it is not, or undefined.
 */
export function checkHeadline(t: string, allowedYears: number[] = []): string | undefined {
  if (t.length > 220) return "too long";
  for (const m of t.matchAll(/\{([a-zA-Z]+)\}/g)) if (!(SLOTS as readonly string[]).includes(m[1]!)) return `unknown slot {${m[1]}}`;
  if (/[{}]/.test(t.replace(/\{[a-zA-Z]+\}/g, ""))) return "stray brace";
  const bare = t.replace(/\{[a-zA-Z]+\}/g, " ");
  for (const m of bare.matchAll(/\d[\d,.]*/g)) if (!allowedYears.includes(Number(m[0]))) return `number outside a slot: ${m[0]}`;
  if (NUMBER_WORDS.test(bare)) return "number word outside a slot";
  return undefined;
}

export function fillHeadline(t: string, values: Partial<Record<Slot, string>>): string {
  return t.replace(/\{([a-zA-Z]+)\}/g, (_, k: string) => values[k as Slot] ?? "—");
}
