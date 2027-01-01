// Holds one question's model calls to what the ledger reserved for it. Before each call the meter
// adds that call's worst case (every input character a token, the full output allowance) to what
// was spent so far, and stops the question when the sum would pass the reservation; after each call
// it adds what the call really cost. The ledger then settles to `spent()`, which counts every call
// that ran, including those of a loop that failed part way.
import type { RunAI } from "./decide";
import { costOf } from "./budget";

/** Thrown in place of a model call that could take the question past its reservation. */
export class OverBudget extends Error {
  constructor() {
    super("ask: the next model call could pass this question's reservation");
  }
}

type Usage = { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };

/** A call's most possible cost: no more input tokens than characters, and the whole output allowance. */
export function worstCost(model: string, input: Record<string, unknown>): number {
  const chars = JSON.stringify(input).length;
  const out = Number(input.max_completion_tokens ?? input.max_tokens ?? 4096);
  return costOf(model, { in: chars, out: Number.isFinite(out) ? out : 4096 });
}

/** What a reply's token counts cost. A reply without counts (a reused one) cost nothing. */
export function replyCost(model: string, out: unknown): number {
  if (typeof out !== "object" || out === null || !("usage" in out)) return 0;
  const raw: unknown = out.usage;
  if (typeof raw !== "object" || raw === null) return 0;
  const u: Usage = raw;
  return costOf(model, {
    in: u.prompt_tokens ?? 0,
    cached: u.prompt_tokens_details?.cached_tokens ?? 0,
    out: u.completion_tokens ?? 0,
  });
}

export function metered(run: RunAI, budget: number): { run: RunAI; spent: () => number } {
  let spent = 0;
  return {
    run: async (model, input) => {
      if (spent + worstCost(model, input) > budget) throw new OverBudget();
      // A call that fails is still charged by the gateway in the worst case: book it as that.
      let out: unknown;
      try {
        out = await run(model, input);
      } catch (err) {
        spent += worstCost(model, input);
        throw err;
      }
      spent += replyCost(model, out);
      return out;
    },
    spent: () => spent,
  };
}
