// The golden list for Ask's analysis recipes (ADR 0039): questions people ask that a recipe answers,
// in English and Spanish, each with the recipe call that answers it. The offline test checks every
// expectation is a call the recipes accept; the live runner asks a deployment and grades the
// analysis it returns:
//
//   bun apps/web/evals/ask/recipes.ts https://<preview>.workers.dev
//
// Graded on the recipe and its measures (the place by scope level and id), never on wording.
import type { RecipeMeasure } from "@bludhaven/schema";
import type { RecipeName } from "../../src/ask/recipes";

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
    expect: { recipe: "change", measure: RATS, scope: "MN0603" },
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
    expect: { recipe: "change", measure: RATS, scope: "MN0603" },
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
  const url = process.argv[2];
  if (!url) throw new Error("usage: bun apps/web/evals/ask/recipes.ts <deployment url>");
  let pass = 0;
  for (const c of RECIPE_CASES) {
    const r = await fetch(new URL("/api/v1/ask", url), {
      method: "POST",
      headers: { "content-type": "application/json" },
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
  console.log(`${pass}/${RECIPE_CASES.length} answered with the right recipe`);
}
