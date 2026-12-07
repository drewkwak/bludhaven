// Questions through the box: a typed question goes to Ask, which picks among the built-in answers the
// search found by the question's words, runs an analysis recipe, or answers itself. This list checks
// what a question ends up showing, the way the box sends it: the built-in answers are found offline,
// against the search fixture (PUB_DIR), and the pick runs on a deployment.
//
//   PUB_DIR=apps/web/evals/search/pub bun apps/web/evals/ask/fits.ts https://<preview>.workers.dev [--held-out]
//
// QA_KEY in the environment sends the QA pass, so a run is not held to the per-network daily limit.
// Graded on what was shown (a built-in answer by its description, a recipe by its name), never on wording.
import type { AskAnswer } from "@bludhaven/schema";
import { readerWords } from "../../src/lib/lang";
import { routeSearch } from "../../src/features/search/route";
import { describeDecision, describeHref, describeQuery, offered, overTimeOf, queryOverTime } from "../../src/lib/askFits";
import { answerFits, timeAsked } from "../../src/lib/askFit";
import { mintPass, PASS_COOKIE } from "../../src/ask/pass";
import { freshSearch, loadEnv, stubFetch, type Env } from "../search/harness";
import { ADDRESSES } from "../search/addresses";

export interface FitCase {
  q: string;
  lang: "en" | "es";
  /**
   * builtin: a built-in answer whose description matches `words` (and never `not`); recipe: one of
   * these recipes; answered: anything but a built-in answer matching `not` (a recipe, a written view,
   * or an honest "don't have"); view: a view Ask planned itself, its search matching this.
   */
  want: { builtin?: RegExp; recipe?: string[]; not?: RegExp; view?: RegExp };
}

const HVI = /Heat Vulnerability/;
const WHEN = { recipe: ["change"], not: HVI };

export const FIT_CASES: FitCase[] = [
  { q: "which year had the most no-heat complaint?", lang: "en", want: WHEN },
  { q: "what year had the most evictions", lang: "en", want: { recipe: ["change"] } },
  { q: "which year had the most noise complaint?", lang: "en", want: { recipe: ["change"] } },
  { q: "¿qué año tuvo más quejas por falta de calefacción?", lang: "es", want: WHEN },
  { q: "which month has the most noise complaints", lang: "en", want: { not: /Ranks/ } },
  {
    q: "can I park my car on 1st Ave and E 17th St tomorrow?",
    lang: "en",
    want: { builtin: /alternate side parking/ },
  },
  { q: "¿dónde puedo estacionar en Astoria?", lang: "es", want: { builtin: /alternate side parking/ } },
  { q: "where can I get free food in the Bronx", lang: "en", want: { builtin: /free help/ } },
  { q: "what benefits do I qualify for", lang: "en", want: { builtin: /benefits/ } },
  { q: "is Bushwick safe", lang: "en", want: { builtin: /./ } },
  {
    q: "which neighborhoods have the most noise complaints",
    lang: "en",
    want: { builtin: /noise|nois/i, recipe: ["rate"] },
  },
  { q: "where is summer heat most dangerous", lang: "en", want: { builtin: HVI } },
  {
    q: "which zip codes have the most no heat complaints",
    lang: "en",
    want: { builtin: /heat hot water/, recipe: ["rate"], view: /heat-hot-water/, not: HVI },
  },
  { q: "when are rents cheapest in Astoria", lang: "en", want: { builtin: /cheapest month/ } },
  { q: "how old are the buildings with the most heat complaints", lang: "en", want: { recipe: ["profile_buildings"] } },
  { q: "who lives in Astoria", lang: "en", want: { builtin: /census/ } },
  { q: "how noisy is Bushwick at night", lang: "en", want: { builtin: /night/ } },
  { q: "what's the cheapest neighborhood in brooklyn", lang: "en", want: { builtin: /rent|Ranks/i } },
];

/**
 * Held out: other wordings, written before any run and never tuned against. A drop here against the
 * list above means the pick fits the list's words, not the questions.
 */
export const HELD_FIT_CASES: FitCase[] = [
  { q: "in which year did tenants report the most heat outages", lang: "en", want: WHEN },
  { q: "heat complaints peaked when?", lang: "en", want: WHEN },
  { q: "what was the worst year for rats in the city", lang: "en", want: { recipe: ["change"] } },
  { q: "¿cuándo hubo más desalojos?", lang: "es", want: { recipe: ["change"] } },
  {
    q: "is it legal to park on my street tomorrow morning in Park Slope?",
    lang: "en",
    want: { builtin: /alternate side parking/ },
  },
  { q: "where's the nearest soup kitchen to Harlem", lang: "en", want: { builtin: /free help/ } },
  { q: "does my family qualify for food stamps", lang: "en", want: { builtin: /benefits/ } },
  // The Health Department's summer surface temperature answers "hottest" as well as the heat index.
  {
    q: "what are the hottest neighborhoods in summer",
    lang: "en",
    want: { builtin: /Heat Vulnerability|Health and environment/ },
  },
  {
    q: "which areas get the most 311 heat calls",
    lang: "en",
    want: { builtin: /heat hot water/, recipe: ["rate"], view: /heat-hot-water/, not: HVI },
  },
  { q: "which buildings in Brooklyn have the most open violations", lang: "en", want: { builtin: /buildings/ } },
  { q: "what month is best to sign a lease in Harlem", lang: "en", want: { builtin: /cheapest month/ } },
  {
    q: "are the buildings with bedbugs mostly old ones",
    lang: "en",
    want: { recipe: ["profile_buildings", "compare_buildings"] },
  },
  { q: "¿hay muchas ratas en Bushwick?", lang: "es", want: { builtin: /./ } },
  { q: "who actually lives in Sunset Park", lang: "en", want: { builtin: /census/ } },
  { q: "asthma in Queens", lang: "en", want: { builtin: /Asthma/ } },
  { q: "asthma and truck traffic in Queens", lang: "en", want: { builtin: /Asthma/ } },
];

/** The built-in answers the box offers Ask for a question, as the box and the answer panel find them. */
export async function builtInsOf(text: string, env: Env): Promise<string[]> {
  const search = freshSearch();
  const routeEnv = { boot: env.boot, places: env.places, search, hits: [], active: 0, recipes: true };
  const d = await routeSearch(text, routeEnv);
  if (d.do === "choose" || d.do === "hit" || d.do === "biz" || d.do === "say") return [];
  if (d.do !== "ask") return offered(text, [describeDecision(d, text)]).map((b) => b.words);
  // As the box does: the answer panel's built-in answer, and the map's own reading of the words.
  const map =
    d.rule === "asks-first" || d.rule === "finding"
      ? await routeSearch(text, { ...routeEnv, mapReading: true }).catch(() => undefined)
      : undefined;
  const box =
    map && (map.do === "place" || map.do === "nav") ? [{ ...describeDecision(map, text), reading: true }] : [];
  const { localRoute } = await import("../../src/lib/askLocal");
  let r = await localRoute(d.text, {
    search,
    boot: env.boot,
    routes: { "/compare": 1 } as never,
    onStep: () => {},
  } as never).catch(() => undefined);
  // As the box does: "which year …" offers the ranking's counts year by year.
  const yearly = r?.kind === "query" && timeAsked(text) ? overTimeOf(r.query) : undefined;
  if (yearly) r = { kind: "query", query: yearly };
  const need = r?.kind === "query" && r.query.measures.some((m) => "dataset" in m && m.dataset === "ask");
  // The dataset the reader finds in the words, as the answer panel reads it for the word check.
  const { parseQuestion } = await import("../../src/lib/parse");
  const read = parseQuestion(text, env.places).patch.layers?.find((l) => l !== "boro" && l !== "rent");
  const name = (e: { kind: string; id: string }) => (e.kind === "nta" ? env.places.nta[e.id]?.[0] : undefined);
  const local =
    r && !need
      ? [
          {
            words: r.kind === "query" ? describeQuery(r.query, name) : describeHref(r.href),
            overTime: r.kind === "query" && queryOverTime(r.query),
            ok: r.kind === "query" ? answerFits(text, r.query, read) : !timeAsked(text),
          },
        ]
      : [];
  return offered(text, [...local, ...box]).map((b) => b.words);
}

/** Why a case missed, or undefined when it got what it wants. */
export function gradeFit(
  c: FitCase,
  fits: string[],
  a: Pick<AskAnswer, "fit" | "analysis" | "search">,
): string | undefined {
  const shown = a.fit !== undefined ? fits[a.fit] : undefined;
  if (shown && c.want.not?.test(shown)) return `showed ${shown}`;
  if (shown) return c.want.builtin?.test(shown) ? undefined : `showed ${shown}`;
  const recipe = a.analysis?.result.kind;
  if (recipe && c.want.recipe?.includes(recipe)) return undefined;
  const view = new URLSearchParams(Object.entries(a.search ?? {}).map(([k, v]) => [k, String(v)])).toString();
  if (!recipe && c.want.view?.test(view)) return undefined;
  if (c.want.builtin || c.want.recipe)
    return recipe ? `ran ${recipe}` : `no built-in answer or recipe (offered: ${fits.join(" | ") || "none"})`;
  return undefined;
}

if (import.meta.main) {
  const url = process.argv.slice(2).find((x) => !x.startsWith("--"));
  if (!url || !process.env.PUB_DIR)
    throw new Error("usage: PUB_DIR=<published files> bun apps/web/evals/ask/fits.ts <deployment url> [--held-out]");
  const live = globalThis.fetch;
  stubFetch(process.env.PUB_DIR, ADDRESSES);
  const env = await loadEnv(process.env.PUB_DIR);
  const cases = process.argv.includes("--held-out") ? HELD_FIT_CASES : FIT_CASES;
  const qaPass = process.env.QA_KEY ? await mintPass({ QA_KEY: process.env.QA_KEY }, "qa") : undefined;
  console.log(qaPass ? "with the QA pass" : "without a pass (per-network daily limit applies)");
  let pass = 0;
  for (const c of cases) {
    const text = await readerWords(c.q, c.lang);
    const fits = await builtInsOf(text, env);
    const r = await live(new URL("/api/v1/ask", url), {
      method: "POST",
      headers: { "content-type": "application/json", ...(qaPass ? { cookie: `${PASS_COOKIE}=${qaPass}` } : {}) },
      body: JSON.stringify({ q: text, via: "typed", ...(fits.length ? { fits } : {}) }),
    });
    const a = (await r.json().catch(() => ({}))) as AskAnswer;
    const miss = gradeFit(c, fits, a);
    if (!miss) pass++;
    console.log(
      `${miss ? "MISS" : "ok  "} [${c.lang}] ${c.q}${miss ? `  (${miss}${a.message ? `; said: ${a.message}` : ""})` : ""}`,
    );
  }
  console.log(`${pass}/${cases.length} showed what the question asks for`);
}
