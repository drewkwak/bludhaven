// Model replies kept by what the model was shown. The answer cache is keyed by the catalog's version,
// which moves each time any dataset publishes, so a question asked again later the same day missed
// it and waited for the models again. A model shown the same words (the same question, the same
// shortlist of dataset descriptions, the same tool results) gives a reply that can be reused: only
// the answer built from it is made again, from the current data, without a model call.
import type { RunAI } from "./decide";

export interface CallStore {
  cached(key: string): Promise<string | undefined> | string | undefined;
  store(key: string, body: string): Promise<void> | void;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export const callKey = async (model: string, input: Record<string, unknown>) =>
  `call|${model}|${hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(input))))}`;

/**
 * Wraps a model runner so a reply already given to the same input is reused. A reused reply carries
 * no token counts, so it costs nothing. New replies are written only by `keep`, which the caller runs
 * once the answer is good, so a reply that led to a failure is asked again next time.
 */
export function keptCalls(
  store: CallStore,
  run: RunAI,
): { run: RunAI; keep: () => Promise<void>; reused: () => number } {
  const fresh: [string, string][] = [];
  let reused = 0;
  return {
    run: async (model, input) => {
      const k = await callKey(model, input);
      const hit = await Promise.resolve(store.cached(k)).catch(() => undefined);
      if (hit !== undefined) {
        try {
          const out: unknown = JSON.parse(hit);
          reused++;
          return out;
        } catch {
          /* asked again below */
        }
      }
      const out = await run(model, input);
      if (out && typeof out === "object" && !Array.isArray(out)) {
        const { usage: _, ...rest } = out as Record<string, unknown>;
        fresh.push([k, JSON.stringify(rest)]);
      }
      return out;
    },
    keep: async () => {
      await Promise.all(fresh.splice(0).map(([k, v]) => Promise.resolve(store.store(k, v)).catch(() => {})));
    },
    reused: () => reused,
  };
}
