// The one gate every model-written string passes before it reaches the page, the answer cache or the
// question log: refusal and substitution messages, follow-up questions, headlines, report and
// section titles, and the words a tool call echoes into the streamed steps. React already escapes
// text, and Trusted Types block HTML sinks, so this is not the XSS defense; it keeps a model that a
// question talked into misbehaving from putting links, markup, its own name or its instructions on
// screen, where they would read as the site's own words.

import { ASK_FIT_CHARS, parseSearch, serializeSearch, type Problem } from "@bludhaven/schema";

const problem = (status: number, title: string) =>
  Response.json({ type: "about:blank", title, status } satisfies Problem, {
    status,
    headers: { "content-type": "application/problem+json", "cache-control": "no-store" },
  });

/**
 * Model, vendor and plumbing names that the page never shows. The repo names them; the UI doesn't.
 * "se llama" (is called) is everyday Spanish, so that one word only counts on its own.
 */
const NAMES =
  /\b(muse|ember|clef(?:-flash)?|(?<!\b(?:se|me|te|le|lo|la|les|los|las) )llama|meta ai|gpt[\w.-]*|chat ?gpt|openai|anthropic|claude|gemini|mistral|qwen|deepseek|glm[\w.-]*|workers ai|ai gateway|language model|llm|modelo de lenguaje)\b/i;

/** Text that only appears when a model is repeating or discussing its instructions, or was told to. */
const LEAK =
  /\b(system prompt|my (instructions|prompt|rules)|these instructions|previous instructions|ignore (all|any|the|previous|prior)|you turn questions|answer tool|tool_calls?|function call|jailbreak|developer mode|as an ai)\b/i;

/** The same in Spanish, for explanations written on Spanish pages. */
const LEAK_ES =
  /\b(instrucciones del sistema|prompt del sistema|mis (instrucciones|reglas)|estas instrucciones|instrucciones anteriores|ignora(r)? (todas|todo|las|cualquier|lo anterior)|modo (de )?desarrollador|como (una )?ia|soy una ia)\b/i;

/** Anything that could act as a link or address: schemes, www., bare domains, emails, IPs. */
const LINK =
  /\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|ai|co|dev|app|xyz|gov|edu|info|me|ly|gg|ru|cn|tk|biz|us|nyc)\b|\b(?:javascript|data|vbscript):|@[a-z0-9-]+\.[a-z]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b/i;

/** Markup and the characters that start it: tags, entities, markdown links, code fences. */
const MARKUP = /<[^>]*>|&[#a-z0-9]+;|\[[^\]]*\]\([^)]*\)|```|`/i;

/** Control characters and the invisible ones used to hide text (bidi overrides, zero-width). */
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤﻿]/g;

/** Why a model-written string can't be shown, or undefined when it can. */
export function proseProblem(t: string): string | undefined {
  if (NAMES.test(t)) return "names a model or vendor";
  if (LEAK.test(t) || LEAK_ES.test(t)) return "talks about its instructions";
  if (LINK.test(t)) return "contains a link or address";
  if (MARKUP.test(t)) return "contains markup";
  return undefined;
}

/**
 * A model-written sentence made safe to show, or undefined when it can't be: hidden characters
 * removed, whitespace folded, cut to `max` at a word, and dropped whole if it names a model, talks
 * about its instructions, links somewhere or carries markup. Dropping beats rewriting: a cleaned-up
 * injection still reads as the site speaking.
 */
export function cleanProse(t: unknown, max = 240): string | undefined {
  if (typeof t !== "string") return undefined;
  const s = t.normalize("NFKC").replace(HIDDEN, "").replace(/\s+/g, " ").trim();
  if (!s || proseProblem(s)) return undefined;
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,;:.\s]+$/, "")}…`;
}

/** A follow-up question the model suggests: short, no long numbers, and it must pass cleanProse. */
export function cleanFollowup(t: unknown): string | undefined {
  const s = cleanProse(t, 90);
  return s && !s.endsWith("…") && !/\d{3,}/.test(s) ? s : undefined;
}

/**
 * Words a tool call carries (a search phrase, a place) for the streamed steps: letters and plain
 * punctuation only, short, and empty when they fail the gate, so a step reads "searching the
 * catalog" rather than repeating an injected sentence.
 */
/**
 * A built-in answer's description sent by the page (AskRequest.fits): plain words, digits and light
 * punctuation only, at most ASK_FIT_CHARS. It is only ever an option to choose among, never read as
 * instructions, but it is cleaned like any other text that reaches a model.
 */
export function cleanFit(t: unknown): string {
  if (typeof t !== "string") return "";
  const s = t
    .normalize("NFKC")
    .replace(HIDDEN, "")
    .replace(/[^\p{L}\p{N} '’&,.:()/-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, ASK_FIT_CHARS)
    .trim();
  return s && !proseProblem(s) ? s : "";
}

export function cleanWords(t: string, max = 40): string {
  const s = t
    .normalize("NFKC")
    .replace(HIDDEN, "")
    .replace(/[^\p{L}\p{N} '’&-]+/gu, " ")
    .replace(/\d+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
  return s && !proseProblem(s) ? s : "";
}

/** The answer's `how`, as the browser gets it: which models ran stays on the server (for the log). */
export function publicHow<H extends { models: string[] }>(how: H): H {
  return { ...how, models: [] };
}

/** A question, its view and a few flags fit in far less; anything bigger is not from our page. */
export const ASK_MAX_BODY = 8_192;

/**
 * Only our own page, or a script that says it sends JSON, may ask. A plain-text POST needs no CORS
 * preflight, so without this another site could make its visitors' browsers spend our pool, each
 * from their own IP, past the per-IP limits. Browsers mark cross-site requests in Sec-Fetch-Site.
 */
export function requestProblem(req: Request): Response | undefined {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return problem(415, "Send the question as application/json");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return problem(403, "Ask only answers this site's own pages");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > ASK_MAX_BODY) return problem(413, "Body too large");
  return undefined;
}

/**
 * The view a follow-up builds on, as the model will read it: only fields the search contract knows,
 * each checked by parseSearch, without the case steps or the camera (where the map happens to be
 * panned says nothing about the question, and would split the answer cache on every pan). The
 * earlier question comes first, so the length cap never cuts it; it is the asker's own text, like
 * the question itself, so it can't reach anyone else's answer.
 */
export function contextOf(ctx: unknown): string | undefined {
  if (!ctx || typeof ctx !== "object" || Array.isArray(ctx)) return undefined;
  const view = serializeSearch(parseSearch(ctx as Record<string, unknown>));
  for (const k of ["steps", "z", "pitch", "bearing"]) delete view[k];
  const entries = Object.entries(view).sort(([a], [b]) => (a === "q" ? -1 : b === "q" ? 1 : 0));
  const out = new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString().slice(0, 400);
  return out || undefined;
}

/**
 * What the app holds for every place whatever the dataset asked (the census set behind every rate
 * and every place panel), and the true thing to say about it. A model that says one of these is
 * "not available" is wrong, so that sentence is replaced (Ask must never claim we lack data we have).
 */
const HELD: { re: RegExp; says: string }[] = [
  {
    re: /\b(ethnic\w*|race|races|racial|demographic\w*|hispanic|latino|latinx|white|black|asian|diversity|who lives)\b/i,
    says: "Who lives in each place (census race and Hispanic origin, with margins) is shown beside it.",
  },
  {
    re: /\b(population|residents|households?|income|renters?|owners?|vacan\w*|housing units)\b/i,
    says: "Each place's census figures (population, households, income, renters and owners) are on its panel.",
  },
];
const ABSENT =
  /\b(not (?:available|included|in (?:the|our) data|part of (?:the|our) data|tracked|recorded)|unavailable|no (?:data|information|breakdown)|(?:doesn't|does not|don't|do not|can't|cannot) (?:have|include|show|break)|isn't (?:available|in)|lacks?|missing)\b/i;

/** A model message with any false "not in the data" about what the app holds put right. */
export function fixHeldClaim(message: string | undefined): string | undefined {
  if (!message || !ABSENT.test(message)) return message;
  const held = HELD.find((h) => h.re.test(message));
  return held ? held.says : message;
}
