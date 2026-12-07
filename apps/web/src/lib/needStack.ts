// Questions a single measure doesn't answer, read before the rest of the route: two boroughs set
// against each other, and questions of need ("which neighborhoods are struggling the most"). Loaded
// on a search, not with the first view.
import type { Decision } from "../features/search/route";
import { m } from "../paraglide/messages.js";

const BOROUGH_WORDS = /\b(manhattan|(?:the )?bronx|brooklyn|queens|staten island)\b/gi;
/** Two or more boroughs set against each other ("Bronx vs Brooklyn", "compare Queens and Brooklyn on rent"). */
export function boroughsCompared(text: string): boolean {
  const named = new Set([...text.matchAll(BOROUGH_WORDS)].map((x) => x[1]?.toLowerCase().replace(/^the /, "")));
  return named.size >= 2 && /\b(vs\.?|versus|compare[ds]?|against)\b/i.test(text);
}

/** "Which neighborhoods are struggling the most", "where should the city focus on housing" (QA-492, QA-493). */
const NEED =
  /\b(struggl\w*|hardest[- ]hit|worst[- ]off|most in need|need (?:help|it) (?:the )?most|(?:city|we|government|mayor) (?:should )?(?:focus|invest|prioriti[sz]e)|focus on housing|housing (?:crisis|priorit\w*)|are (?:the )?(?:worse|worst)(?: off)?|est[aá]n peor|m[aá]s necesitan|m[aá]s afectad[oa]s)\b/i;
/**
 * A question of need that no one measure answers: low income, evictions and housing code violations
 * stacked by neighborhood, each layer open to change, with a note that says it's a starting stack.
 */
export async function needStack(text: string): Promise<Decision | undefined> {
  // About places, never a person's own trouble ("I'm struggling with rent" is the Help layer's).
  if (!NEED.test(text) || /\b(i|i'm|im|my|me|mine|estoy|mi)\b/i.test(text)) return undefined;
  if (
    !/\b(neighbou?rhoods?|areas?|places?|where|which|boroughs?|city|zips?|zip codes|barrios?|d[oó]nde|cu[aá]les|ciudad)\b/i.test(
      text,
    )
  )
    return undefined;
  const boro = /\b(manhattan|(?:the )?bronx|brooklyn|queens|staten island)\b/i.exec(text)?.[1];
  const { readChain } = await import("./chainRead");
  // A measure named ("struggle with rats") is that measure's question, not this one.
  if ((readChain(text, false, "partial")?.chain.steps.length ?? 0) > 0) return undefined;
  const got = readChain(
    `neighborhoods with low income and lots of evictions and lots of housing code violations${boro ? ` in ${boro}` : ""}`,
    false,
  );
  if (!got || got.addOnly) return undefined;
  return {
    rule: "need-stack",
    do: "nav",
    track: { kind: "parse", text },
    note: m.ch_need(),
    patch: { chain: got.chain, sel: [], steps: [], layers: ["rent", "boro"] },
  };
}
