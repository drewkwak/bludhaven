// Grades the golden search list: right, wrong while sure of itself, honest about not knowing, or
// left to the written-answer model.
import { parseQuestion } from "../../src/lib/parse";
import type { Case } from "./cases";
import type { Got } from "./answer";
import type { Env } from "./harness";

/** Answers that claim to know: showing one of these for the wrong thing is the worst outcome. */
const CLAIMS = new Set(["chain", "building", "place", "area", "dots", "help", "rank", "compare", "trend", "verdict", "page"]);
/** Honest answers that don't claim: they say what's missing or ask. */
const HONEST = new Set(["unread", "dont-have", "need", "choose"]);

export type Outcome = "right" | "wrong" | "honest" | "model" | "other";
export interface Graded {
  c: Case;
  got: Got;
  outcome: Outcome;
  why?: string;
  half: "dev" | "held";
}

/** The dev half or the held-out half, by a hash of the words (stable as cases are added). */
export function half(q: string): "dev" | "held" {
  let h = 2166136261;
  for (const ch of q.toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 2 ? "held" : "dev";
}

function placeIds(at: string, env: Env): string[] {
  const p = parseQuestion(at, env.places).place;
  if (!p) return [at.toLowerCase()];
  return p.id.split("+");
}

export function grade(c: Case, got: Got, env: Env): Graded {
  const want = c.want.split("|");
  const base = { c, got, half: half(c.q) };
  if (want.includes(got.kind)) {
    // Saying it has no data, or couldn't read the search, needs no subject.
    if (c.about && !HONEST.has(got.kind) && !new RegExp(c.about, "i").test(`${got.subject ?? ""} ${got.place ?? ""}`))
      return {
        ...base,
        outcome: CLAIMS.has(got.kind) ? "wrong" : "other",
        why: `about ${got.subject ?? "nothing"}, wanted /${c.about}/`,
      };
    if (c.at && CLAIMS.has(got.kind) && got.kind !== "help" && got.kind !== "page") {
      const ids = placeIds(c.at, env);
      if (!got.place || !ids.some((id) => got.place!.includes(id)))
        return { ...base, outcome: "wrong", why: `at ${got.place ?? "nowhere"}, wanted ${c.at}` };
    }
    return { ...base, outcome: HONEST.has(got.kind) ? "honest" : "right" };
  }
  if (got.kind === "model") return { ...base, outcome: "model", why: "left to the model" };
  if (CLAIMS.has(got.kind))
    return { ...base, outcome: "wrong", why: `showed ${got.kind} ${got.subject ?? ""}, wanted ${c.want}` };
  if (HONEST.has(got.kind)) return { ...base, outcome: "honest", why: `said ${got.kind}, wanted ${c.want}` };
  return { ...base, outcome: "other", why: `said ${got.kind} (${got.rule}), wanted ${c.want}` };
}

export function score(gs: Graded[]) {
  const n = gs.length || 1;
  const k = (o: Outcome) => gs.filter((g) => g.outcome === o).length;
  return {
    n: gs.length,
    right: k("right") / n,
    wrong: k("wrong") / n,
    honest: k("honest") / n,
    model: k("model") / n,
    other: k("other") / n,
    // Of the searches it didn't answer right, how many it was honest about (not wrong, not a dead end).
    graceful: k("honest") / Math.max(1, n - k("right")),
  };
}
