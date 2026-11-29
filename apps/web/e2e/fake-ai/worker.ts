// A stand-in for the Workers AI binding in the end-to-end tests. The app calls env.AI.run(model,
// input, options) exactly as in production; here that is an RPC call to this Worker. It answers
// deterministically from the words of the question, and it enforces the limits the real models
// have, so a request the real service would reject fails here too:
//   - Clef-flash takes at most 255 options per choice question (tier 2 once sent 423).
//   - Muse Ember rejects a forced tool_choice.
import { WorkerEntrypoint } from "cloudflare:workers";

const CLEF_MAX_OPTIONS = 255;

type Question = {
  type: string;
  instructions: string;
  criteria?: Record<string, string>;
};

const STOP = new Set([
  "the",
  "are",
  "and",
  "where",
  "what",
  "how",
  "many",
  "there",
  "most",
  "least",
  "with",
  "this",
  "that",
  "for",
  "show",
  "which",
  "city",
  "new",
  "york",
  "these",
  "none",
  "choose",
  "only",
  "when",
  "question",
  "names",
  "exactly",
  "narrower",
  "record",
  "set",
  "people",
  "say",
  "counts",
]);
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );

function overlap(q: Set<string>, text: string) {
  let n = 0;
  for (const w of words(text))
    if (q.has(w) || q.has(`${w}s`) || q.has(w.replace(/s$/, ""))) n++;
  return n;
}

/** One choice: the option whose text shares the most words with the question, else the first. */
function choose(q: string, id: string, criteria: Record<string, string>) {
  const keys = Object.keys(criteria);
  const qs = words(q);
  let choice = keys[0]!;
  if (id === "kind") {
    choice = /\b(my landlord|who is|who owns)\b/i.test(q)
      ? "private_person"
      : /\b(should i|will .* go up|is it safe)\b/i.test(q)
        ? "advice"
        : /\b(chicago|boston|new jersey|los angeles)\b/i.test(q)
          ? "outside_nyc"
          : /\b(joke|poem|hello)\b/i.test(q)
            ? "not_data"
            : "data";
  } else if (id === "rank") {
    choice = /\b(most|highest|worst|priciest)\b/i.test(q)
      ? "top"
      : /\b(least|lowest|cheapest)\b/i.test(q)
        ? "bottom"
        : "none";
  } else if (id === "lens") {
    choice = /\b(rose|fell|grew|change|changed|since)\b/i.test(q)
      ? "change"
      : "amount";
  } else if (id === "nycha") {
    choice = /\b(nycha|public housing)\b/i.test(q)
      ? /\b(near|around)\b/i.test(q)
        ? "around"
        : "only"
      : "none";
  } else if (
    keys.includes("none") ||
    keys.includes("all") ||
    keys.includes("map")
  ) {
    // dataset, cat, nycha, view: the best word overlap, with "none"/"all"/"map" as the default.
    const fallback = keys.includes("map")
      ? "map"
      : keys.includes("all")
        ? "all"
        : "none";
    let best = 0;
    choice = fallback;
    for (const k of keys) {
      if (k === fallback) continue;
      const s = overlap(qs, `${k.replace(/[-_]/g, " ")} ${criteria[k]}`);
      if (s > best) {
        best = s;
        choice = k;
      }
    }
  }
  const rest = (1 - 0.9) / Math.max(1, keys.length - 1);
  return {
    choice,
    probabilities: Object.fromEntries(
      keys.map((k) => [k, k === choice ? 0.9 : rest]),
    ),
    confidence: 0.9,
  };
}

function clef(input: {
  state?: { question?: string };
  questions?: Record<string, Question>;
}) {
  const q = input.state?.question ?? "";
  const answers: Record<string, unknown> = {};
  for (const [id, question] of Object.entries(input.questions ?? {})) {
    const n = Object.keys(question.criteria ?? {}).length;
    if (question.type === "choice" && n > CLEF_MAX_OPTIONS)
      throw new Error(
        `AiError: 5006: question "${id}" has ${n} options; at most ${CLEF_MAX_OPTIONS} are allowed`,
      );
    answers[id] =
      question.type === "choice"
        ? choose(q, id, question.criteria ?? {})
        : { text: "" };
  }
  return { answers, usage: { prompt_tokens: 400, completion_tokens: 40 } };
}

function muse(input: {
  messages?: { role: string; content?: string | null }[];
  tool_choice?: unknown;
}) {
  if (input.tool_choice && typeof input.tool_choice === "object")
    throw new Error('AiError: 5006: tool_choice must be "auto" or "none"');
  const user =
    [...(input.messages ?? [])].reverse().find((m) => m.role === "user")
      ?.content ?? "";
  // The system prompt lists the datasets one per line ("id: noun, years"); pick the best word match.
  const system =
    input.messages?.find((m) => m.role === "system")?.content ?? "";
  const qs = words(user);
  let dataset = "rent",
    best = 0;
  for (const line of system.split("\n")) {
    const m = /^([a-z0-9-]+): (.+)$/.exec(line);
    if (!m) continue;
    const s = overlap(qs, `${m[1]!.replace(/-/g, " ")} ${m[2]}`);
    if (s > best) {
      best = s;
      dataset = m[1]!;
    }
  }
  const args =
    dataset === "rent"
      ? {
          dataset,
          lens: /since|change/i.test(user) ? "change" : "amount",
          headline: "Median rent in {place}, {period}",
        }
      : { dataset, headline: "{value} {measure} in {place}, {period}" };
  return {
    choices: [
      {
        message: {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: { name: "answer", arguments: JSON.stringify(args) },
            },
          ],
        },
      },
    ],
    usage: { prompt_tokens: 1200, completion_tokens: 60 },
  };
}

export default class FakeAi extends WorkerEntrypoint {
  async run(model: string, input: Record<string, unknown>): Promise<unknown> {
    if (model === "@cf/cloudflare/clef-flash") return clef(input);
    return muse(input);
  }
  async fetch() {
    return new Response("fake AI: call run() over RPC", { status: 404 });
  }
}
