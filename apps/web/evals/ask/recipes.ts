// The golden list for Ask's analysis recipes (ADR 0039): questions people ask that a recipe answers,
// in English and Spanish, each with the recipe call that answers it. The offline test checks every
// expectation is a call the recipes accept; the live runner asks a deployment and grades the
// analysis it returns:
//
//   bun apps/web/evals/ask/recipes.ts https://<preview>.workers.dev [--held-out]
//
// QA_KEY in the environment sends the QA pass, so a run is not held to the per-network daily limit.
//
// Graded on the recipe and its measures (the place by scope level and id), never on wording.
import type { RecipeMeasure } from "@bludhaven/schema";
import type { RecipeName } from "../../src/ask/recipes";
import { mintPass, PASS_COOKIE } from "../../src/ask/pass";

export interface RecipeCase {
  q: string;
  lang: "en" | "es";
  expect: {
    recipe: RecipeName;
    /** For change and rate: any of these measures counts. */
    measure?: RecipeMeasure[];
    condition?: RecipeMeasure[];
    outcome?: RecipeMeasure[];
    /** The scope: "city", a borough number ("3"), or an NTA code. */
    scope?: string;
    mode?: "one" | "top" | "bottom";
  };
}

const HEAT: RecipeMeasure[] = ["hpdcomp.heat-hot-water"];
const RATS: RecipeMeasure[] = ["rodents.active", "rodent.active"];

export const RECIPE_CASES: RecipeCase[] = [
  {
    q: "What is the average age of buildings that get the most no-heat complaints?",
    lang: "en",
    expect: { recipe: "profile_buildings", condition: HEAT, scope: "city" },
  },
  {
    q: "¿qué edad tienen en promedio los edificios con más quejas por falta de calefacción?",
    lang: "es",
    expect: { recipe: "profile_buildings", condition: HEAT, scope: "city" },
  },
  {
    q: "do buildings with lots of heat complaints also have more evictions?",
    lang: "en",
    expect: { recipe: "compare_buildings", condition: HEAT, outcome: ["evict"], scope: "city" },
  },
  {
    q: "are buildings with bedbugs more likely to have hpd violations",
    lang: "en",
    expect: {
      recipe: "compare_buildings",
      condition: ["bedbug.units"],
      outcome: ["hpdviol", "hpdviol.c"],
      scope: "city",
    },
  },
  {
    q: "in brooklyn, do buildings that get sued in housing court have more rats",
    lang: "en",
    expect: { recipe: "compare_buildings", condition: ["litig"], outcome: ["rodent.active"], scope: "3" },
  },
  {
    q: "do buildings with leaks get more mold and pest complaints?",
    lang: "en",
    expect: {
      recipe: "compare_buildings",
      condition: ["hpdcomp.water-leak"],
      outcome: ["hpdcomp.unsanitary-condition"],
      scope: "city",
    },
  },
  {
    q: "are rats getting worse in stuyvesant town?",
    lang: "en",
    expect: { recipe: "change", measure: RATS, scope: "MN0601" },
  },
  {
    q: "is crime going up in the bronx this year",
    lang: "en",
    expect: { recipe: "change", measure: ["nypd.complaints", "nypd.felony"], scope: "2" },
  },
  {
    q: "are no heat complaints rising citywide",
    lang: "en",
    expect: { recipe: "change", measure: HEAT, scope: "city" },
  },
  {
    q: "are traffic crashes falling in queens",
    lang: "en",
    expect: { recipe: "change", measure: ["collisions.crashes"], scope: "4" },
  },
  {
    q: "which neighborhoods have the most shootings per home",
    lang: "en",
    expect: { recipe: "rate", measure: ["shootings"], scope: "city", mode: "top" },
  },
  {
    q: "where in manhattan are pedestrians hurt the most",
    lang: "en",
    expect: { recipe: "rate", measure: ["collisions.pedestrians"], scope: "1", mode: "top" },
  },
  {
    q: "which brooklyn neighborhoods have the fewest hpd violations per home",
    lang: "en",
    expect: { recipe: "rate", measure: ["hpdviol"], scope: "3", mode: "bottom" },
  },
  {
    q: "how many evictions per home in stuyvesant town compared to the city",
    lang: "en",
    expect: { recipe: "rate", measure: ["evict"], scope: "city", mode: "one" },
  },
  {
    q: "¿los edificios con muchas quejas de calefacción tienen más desalojos?",
    lang: "es",
    expect: { recipe: "compare_buildings", condition: HEAT, outcome: ["evict"], scope: "city" },
  },
  {
    q: "¿los edificios con chinches tienen más infracciones de HPD?",
    lang: "es",
    expect: {
      recipe: "compare_buildings",
      condition: ["bedbug.units"],
      outcome: ["hpdviol", "hpdviol.c"],
      scope: "city",
    },
  },
  {
    q: "¿están empeorando las ratas en stuyvesant town?",
    lang: "es",
    expect: { recipe: "change", measure: RATS, scope: "MN0601" },
  },
  {
    q: "¿está subiendo el crimen en el bronx?",
    lang: "es",
    expect: { recipe: "change", measure: ["nypd.complaints", "nypd.felony"], scope: "2" },
  },
  {
    q: "¿qué barrios tienen más tiroteos por vivienda?",
    lang: "es",
    expect: { recipe: "rate", measure: ["shootings"], scope: "city", mode: "top" },
  },
  {
    q: "¿dónde en manhattan atropellan más peatones?",
    lang: "es",
    expect: { recipe: "rate", measure: ["collisions.pedestrians"], scope: "1", mode: "top" },
  },
];

/**
 * Held out: other wordings of the same kinds of question, written after the recipes and routing were
 * tuned on RECIPE_CASES and never tuned against. Run with --held-out; a drop here against the list
 * above means the routing fits the list's words, not the questions.
 */
export const HELD_OUT_CASES: RecipeCase[] = [
  {
    q: "are the buildings with the most evictions older or newer",
    lang: "en",
    expect: { recipe: "profile_buildings", condition: ["evict"], scope: "city" },
  },
  {
    q: "when were the brooklyn buildings with lots of rat violations built",
    lang: "en",
    expect: { recipe: "profile_buildings", condition: ["rodent.active"], scope: "3" },
  },
  {
    q: "¿son viejos los edificios del bronx con más chinches?",
    lang: "es",
    expect: { recipe: "profile_buildings", condition: ["bedbug.units"], scope: "2" },
  },
  {
    q: "is there a link between mold complaints and evictions in a building",
    lang: "en",
    expect: {
      recipe: "compare_buildings",
      condition: ["hpdcomp.unsanitary-condition"],
      outcome: ["evict"],
      scope: "city",
    },
  },
  {
    q: "buildings that get a lot of 311 calls, do they rack up more dob violations too?",
    lang: "en",
    expect: { recipe: "compare_buildings", condition: ["311"], outcome: ["dobviol", "ecb"], scope: "city" },
  },
  {
    q: "in the bronx are landlords taken to housing court also the ones with bedbugs",
    lang: "en",
    expect: {
      recipe: "compare_buildings",
      condition: ["litig", "bedbug.units"],
      outcome: ["bedbug.units", "litig"],
      scope: "2",
    },
  },
  {
    q: "have shootings dropped in brooklyn since last year",
    lang: "en",
    expect: { recipe: "change", measure: ["shootings"], scope: "3" },
  },
  {
    q: "evictions in manhattan, up or down?",
    lang: "en",
    expect: { recipe: "change", measure: ["evict"], scope: "1" },
  },
  {
    q: "is the rat problem in the city getting better",
    lang: "en",
    expect: { recipe: "change", measure: RATS, scope: "city" },
  },
  {
    q: "where in queens do cyclists get hurt the most for the number of homes",
    lang: "en",
    expect: { recipe: "rate", measure: ["collisions.cyclists"], scope: "4", mode: "top" },
  },
  {
    q: "safest neighborhoods in the bronx by felonies per home",
    lang: "en",
    expect: { recipe: "rate", measure: ["nypd.felony"], scope: "2", mode: "bottom" },
  },
  {
    q: "¿hay relación entre las goteras y las quejas de moho en los edificios?",
    lang: "es",
    expect: {
      recipe: "compare_buildings",
      condition: ["hpdcomp.water-leak"],
      outcome: ["hpdcomp.unsanitary-condition"],
      scope: "city",
    },
  },
  {
    q: "¿han bajado los choques de tráfico en brooklyn?",
    lang: "es",
    expect: { recipe: "change", measure: ["collisions.crashes"], scope: "3" },
  },
  {
    q: "¿cuáles barrios de queens tienen menos desalojos por vivienda?",
    lang: "es",
    expect: { recipe: "rate", measure: ["evict"], scope: "4", mode: "bottom" },
  },
  {
    q: "¿en qué parte del bronx hay más quejas de calefacción por vivienda?",
    lang: "es",
    expect: { recipe: "rate", measure: HEAT, scope: "2", mode: "top" },
  },
];

/** The scope a result looked at, as RecipeCase writes it. */
export const scopeKey = (s: { level: string; id?: string }) => (s.level === "city" ? "city" : s.id!.split("+")[0]!);

/** Why an analysis misses a case, or undefined when it passes. */
export function gradeRecipe(
  c: RecipeCase,
  got:
    | {
        kind: string;
        scope: { level: string; id?: string };
        measure?: string;
        condition?: string;
        outcome?: string;
        mode?: string;
        places?: { id: string }[];
      }
    | undefined,
): string | undefined {
  const e = c.expect;
  if (!got) return "no analysis";
  if (got.kind !== e.recipe) return `recipe ${got.kind}`;
  if (e.measure && !e.measure.includes(got.measure as RecipeMeasure)) return `measure ${got.measure}`;
  if (e.condition && !e.condition.includes(got.condition as RecipeMeasure)) return `condition ${got.condition}`;
  if (e.outcome && !e.outcome.includes(got.outcome as RecipeMeasure)) return `outcome ${got.outcome}`;
  if (e.mode && got.mode !== e.mode) return `mode ${got.mode}`;
  if (e.scope && scopeKey(got.scope) !== e.scope && !(got.mode === "one" && e.scope === "city"))
    return `scope ${scopeKey(got.scope)}`;
  return undefined;
}

if (import.meta.main) {
  const url = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!url) throw new Error("usage: bun apps/web/evals/ask/recipes.ts <deployment url> [--held-out]");
  const cases = process.argv.includes("--held-out") ? HELD_OUT_CASES : RECIPE_CASES;
  // With QA_KEY in the environment (bun reads .env), the asks carry the QA pass, which lifts the
  // per-network daily limit. The key itself never leaves this process.
  const qaPass = process.env.QA_KEY ? await mintPass({ QA_KEY: process.env.QA_KEY }, "qa") : undefined;
  console.log(qaPass ? "with the QA pass" : "without a pass (per-network daily limit applies)");
  let pass = 0;
  for (const c of cases) {
    const r = await fetch(new URL("/api/v1/ask", url), {
      method: "POST",
      headers: { "content-type": "application/json", ...(qaPass ? { cookie: `${PASS_COOKIE}=${qaPass}` } : {}) },
      body: JSON.stringify({ q: c.q, via: "typed" }),
    });
    const a = (await r.json().catch(() => ({}))) as {
      analysis?: { result: Parameters<typeof gradeRecipe>[1] };
      message?: string;
    };
    const miss = gradeRecipe(c, a.analysis?.result);
    if (!miss) pass++;
    console.log(
      `${miss ? "MISS" : "ok  "} [${c.lang}] ${c.q}${miss ? `  (${miss}${a.message ? `; said: ${a.message}` : ""})` : ""}`,
    );
  }
  console.log(`${pass}/${cases.length} answered with the right recipe`);
}
