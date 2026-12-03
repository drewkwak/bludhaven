// "Why is Sunnyside Yards (North) so expensive?": a question about why a place stands where it does.
// The facts come from our own published data, read on the server (the place's rent and its margin,
// each tract's rent, homes and residents from the census, the counts that stand out there), never
// from the question. The small model gets those facts and writes a short explanation that cites
// them, and says first when a number rests on too few homes to mean much. One call, no tools.
import { acsValue, type AcsSet } from "@bludhaven/schema";
import { json, loadPlace, manifest } from "../features/dossier/data.server";
import type { PlaceKind } from "../features/dossier/types";
import type { RunAI } from "./decide";
import type { Locale } from "../paraglide/runtime.js";
import { aboutFacts, factsOf, plain, standsOut, systemFor } from "./explainFacts";
export { whyPlace } from "./explainFacts";

export interface Explained {
  text: string;
  facts: string[];
  place: { kind: PlaceKind; id: string; name: string };
  usage: { in: number; cached: number; out: number };
}

export async function explain(
  run: RunAI,
  model: string,
  q: string,
  at: { kind: PlaceKind; id: string },
  l: Locale = "en",
): Promise<Explained | undefined> {
  const [v, acsM] = await Promise.all([loadPlace(at.kind, at.id), manifest("acs")]);
  if ("missing" in v) {
    console.warn("ask explain: no place view", at.kind, at.id);
    return undefined;
  }
  const acs = acsM?.files?.set ? await json<AcsSet>(acsM.files.set) : undefined;
  const row = acs && at.kind !== "zip" ? acs[at.kind]?.[at.id] : acs?.zip?.[at.id];
  const census =
    acs && row
      ? {
          pop: acsValue(acs, row, "population"),
          homes: acsValue(acs, row, "housing_units"),
          renters: acsValue(acs, row, "renter_occupied"),
          income: acsValue(acs, row, "median_household_income"),
        }
      : null;
  const facts = factsOf(v, census, l);
  const read = l === "en" ? facts : [...facts, ...standsOut(v)];
  const r = (await run(model, {
    messages: [
      { role: "system", content: systemFor(l) },
      {
        role: "user",
        content: `Question: ${q.slice(0, 300)}\n\n${aboutFacts(l, v.name)}\n${read.map((f) => `- ${f}`).join("\n")}`,
      },
    ],
    // The model reasons before it writes, and reasoning counts against this: at 400 the reasoning used
    // it all and the reply came back empty on staging ("ask explain: empty reply no content").
    max_completion_tokens: 1500,
    reasoning_effort: "low",
  })) as {
    choices?: { message?: { content?: string | null }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
  };
  const text = plain(r.choices?.[0]?.message?.content ?? "");
  if (!text) {
    console.warn("ask explain: empty reply", r.choices?.[0] ? `no content (${r.choices[0].finish_reason ?? "?"})` : "no choices");
    return undefined;
  }
  return {
    text,
    facts,
    place: { ...at, name: v.name },
    usage: {
      in: r.usage?.prompt_tokens ?? 0,
      cached: r.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      out: r.usage?.completion_tokens ?? 0,
    },
  };
}
