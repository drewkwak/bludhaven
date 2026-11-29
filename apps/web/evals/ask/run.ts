// Spike Ask-3 runner: the 170 cases on each decision-model / small-model pairing, through the same
// decide() and modelLoop() the Ask Worker runs, with the real Workers AI binding and AI Gateway.
//
//   bun apps/web/evals/ask/run.ts --probe                     check which model ids answer (a few tokens each)
//   bun apps/web/evals/ask/run.ts --pairs A,D --limit 10      a quick look
//   bun apps/web/evals/ask/run.ts --pairs A --group join      one group's cases only
//   bun apps/web/evals/ask/run.ts --regrade out/<run>-A.json  grade a saved run against today's cases
//   bun apps/web/evals/ask/run.ts --pairs all --budget 3      the full spike, stops before $3
//   bun apps/web/evals/ask/run.ts --pairs A --no-embed        the decision model without the embedding shortlist
//   bun apps/web/evals/ask/run.ts --retrieval                 embeddings only (no language model): does each
//                                                             narrower dataset reach the shortlist, by words and by meaning
//
// Wrangler refuses remote bindings under Bun, so run the bundle under Node:
//   bun build apps/web/evals/ask/run.ts --target=node --external wrangler --outfile apps/web/evals/ask/out/run.mjs
//   node apps/web/evals/ask/out/run.mjs --probe
//
// Needs the built data in DATA_DIR/bucket/pub (bun pipeline all) and Cloudflare credentials that
// Wrangler can use (wrangler login, or CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID). The gateway id
// comes from AI_GATEWAY (default "bludhaven"). Results go to apps/web/evals/ask/out/ (gitignored).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { askCatalog, type AskCatalog } from "../../src/ask/catalog";
import { compile } from "../../src/ask/compile";
import {
  decide,
  DECISION_MODEL,
  shortlist,
  SIM_RULE,
  type Decision,
  type SimRule,
  type RunAI,
} from "../../src/ask/decide";
import {
  cardVectors,
  EMBED_MODEL,
  queryText,
  rank,
  truncate,
  vectorsOf,
  type Embed,
} from "../../src/ask/vectors";
import { modelLoop } from "../../src/ask/loop";
import { PRICES } from "../../src/ask/budget";
import { CASES, type Case } from "./cases";
import { caseProblems, grade, type Grade, type Outcome } from "./grade";

// Model ids to try. The probe reports which ones this account can reach; a pairing whose model
// does not answer is reported as untested, not failed.
const MODELS = {
  clefFlash: DECISION_MODEL,
  clef: "@cf/cloudflare/clef",
  d13ultra: "@cf/liquid/d1.3-ultra",
  jev: "@cf/typesafe/jev",
  muse: "meta/muse-ember-1.0",
  // Through the binding, Anthropic ids take a dot ("claude-haiku-5-5" is a 7003) and speak the Messages API.
  haiku: "anthropic/claude-haiku-5.5",
  glm: "@cf/zai-org/glm-4.7-flash",
};

/** US dollars per million tokens, for models budget.ts does not price yet. Check each against its model page. */
const EXTRA_PRICES: Record<
  string,
  { in: number; cached?: number; out: number }
> = {
  [MODELS.haiku]: { in: 0.1, cached: 0.01, out: 0.5 },
  [MODELS.clef]: { in: 0.15, out: 0 },
};
const price = (m: string) => PRICES[m] ?? EXTRA_PRICES[m];
const costOf = (m: string, u: { in: number; cached?: number; out: number }) => {
  const p = price(m);
  if (!p) return NaN;
  const c = u.cached ?? 0;
  return ((u.in - c) * p.in + c * (p.cached ?? p.in) + u.out * p.out) / 1e6;
};

interface Pairing {
  key: string;
  label: string;
  decision?: string;
  small?: string;
}
const PAIRS: Pairing[] = [
  {
    key: "A",
    label: "Clef-flash → Muse Ember (shipped)",
    decision: MODELS.clefFlash,
    small: MODELS.muse,
  },
  {
    key: "B",
    label: "Clef-flash → Haiku 5.5",
    decision: MODELS.clefFlash,
    small: MODELS.haiku,
  },
  {
    key: "C",
    label: "Clef → Muse Ember",
    decision: MODELS.clef,
    small: MODELS.muse,
  },
  { key: "D", label: "Muse Ember alone", small: MODELS.muse },
  {
    key: "E",
    label: "Clef-flash → GLM 4.7 Flash",
    decision: MODELS.clefFlash,
    small: MODELS.glm,
  },
  {
    key: "F",
    label: "Clef-flash alone (unsure = no answer)",
    decision: MODELS.clefFlash,
  },
];

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(`--${name}`);
// Bun has import.meta.dir; under Node (see the header) the bundle sits in out/, one level down.
const HERE =
  import.meta.dir ?? join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(HERE, "../../../..");
const PUB = join(ROOT, process.env.DATA_DIR || ".data", "bucket/pub");
const OUT = join(HERE, "out");
const GATEWAY = process.env.AI_GATEWAY || "bludhaven";

async function binding(): Promise<{ ai: Ai; dispose: () => Promise<void> }> {
  const { getPlatformProxy } = await import("wrangler");
  const configPath = [
    "apps/web/wrangler.local.jsonc",
    "apps/web/wrangler.jsonc",
  ]
    .map((p) => join(ROOT, p))
    .find((p) => {
      try {
        readFileSync(p);
        return true;
      } catch {
        return false;
      }
    })!;
  const proxy = await getPlatformProxy<{ AI: Ai }>({
    configPath,
    remoteBindings: true,
  } as never);
  return { ai: proxy.env.AI, dispose: proxy.dispose };
}

interface Call {
  model: string;
  ms: number;
  in: number;
  cached: number;
  out: number;
}

/** Every model call actually made, in US dollars (shared decisions count once). */
let spent = 0;

// The loop speaks OpenAI chat completions; Anthropic models behind the binding speak the Messages API.
// Translate both ways, and keep each reply's raw blocks (thinking included) to send back unchanged.
type OaMsg = {
  role: string;
  content?: string | null;
  tool_calls?: { id: string; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
};
type Block = {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
};
const rawById = new Map<string, Block[]>();
function toAnthropic(input: Record<string, unknown>) {
  const msgs = (input.messages as OaMsg[]) ?? [];
  const out: { role: string; content: unknown }[] = [];
  for (const m of msgs) {
    if (m.role === "system") continue;
    if (m.role === "tool") {
      const block = {
        type: "tool_result",
        tool_use_id: m.tool_call_id,
        content: m.content ?? "",
      };
      const last = out[out.length - 1];
      if (
        last?.role === "user" &&
        Array.isArray(last.content) &&
        (last.content as Block[])[0]?.type === "tool_result"
      )
        (last.content as unknown[]).push(block);
      else out.push({ role: "user", content: [block] });
    } else if (m.role === "assistant") {
      const raw = m.tool_calls?.[0] && rawById.get(m.tool_calls[0].id);
      out.push({
        role: "assistant",
        content: raw ?? [
          ...(m.content ? [{ type: "text", text: m.content }] : []),
          ...(m.tool_calls ?? []).map((t) => ({
            type: "tool_use",
            id: t.id,
            name: t.function.name,
            input: JSON.parse(t.function.arguments || "{}"),
          })),
        ],
      });
    } else out.push({ role: m.role, content: m.content ?? "" });
  }
  const tc = input.tool_choice as { function?: { name: string } } | undefined;
  return {
    system:
      msgs
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n") || undefined,
    messages: out,
    max_tokens: input.max_completion_tokens ?? input.max_tokens ?? 1024,
    ...(input.reasoning_effort
      ? { output_config: { effort: input.reasoning_effort } }
      : {}),
    ...(input.tools
      ? {
          tools: (
            input.tools as {
              function: {
                name: string;
                description: string;
                parameters: unknown;
              };
            }[]
          ).map((t) => ({
            name: t.function.name,
            description: t.function.description,
            input_schema: t.function.parameters,
          })),
        }
      : {}),
    ...(tc?.function
      ? { tool_choice: { type: "tool", name: tc.function.name } }
      : {}),
  };
}
function fromAnthropic(r: {
  content?: Block[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
  };
}) {
  const blocks = r.content ?? [];
  const calls = blocks
    .filter((b) => b.type === "tool_use")
    .map((b) => ({
      id: b.id!,
      type: "function",
      function: { name: b.name!, arguments: JSON.stringify(b.input ?? {}) },
    }));
  if (calls[0]) rawById.set(calls[0].id, blocks);
  const text = blocks
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  const cached = r.usage?.cache_read_input_tokens ?? 0;
  return {
    choices: [
      {
        message: {
          role: "assistant",
          content: text || null,
          ...(calls.length ? { tool_calls: calls } : {}),
        },
      },
    ],
    usage: {
      prompt_tokens: (r.usage?.input_tokens ?? 0) + cached,
      completion_tokens: r.usage?.output_tokens ?? 0,
      prompt_tokens_details: { cached_tokens: cached },
    },
  };
}

function runner(
  ai: Ai,
  calls: Call[],
  swap: Record<string, string> = {},
): RunAI {
  return async (model, input) => {
    const m = swap[model] ?? model;
    const swapped =
      m !== model && input.model === "clef-flash"
        ? { ...input, model: m.split("/").pop() }
        : input;
    const anthropic = m.startsWith("anthropic/");
    const body = anthropic ? toAnthropic(swapped) : swapped;
    const t = performance.now();
    const raw = await ai.run(
      m as keyof AiModels,
      body as never,
      {
        gateway: { id: GATEWAY, skipCache: true, metadata: { eval: "ask-3" } },
      } as never,
    );
    const r = anthropic ? fromAnthropic(raw as never) : raw;
    const u =
      (
        (r ?? {}) as {
          usage?: Record<string, number | { cached_tokens?: number }>;
        }
      ).usage ?? {};
    const num = (k: string) =>
      typeof u[k] === "number" ? (u[k] as number) : 0;
    const call: Call = {
      model: m,
      ms: performance.now() - t,
      in: num("input_tokens") || num("prompt_tokens"),
      cached:
        (u.prompt_tokens_details as { cached_tokens?: number } | undefined)
          ?.cached_tokens ?? 0,
      out: num("output_tokens") || num("completion_tokens"),
    };
    calls.push(call);
    spent += costOf(m, call) || 0;
    return r;
  };
}

async function probe(ai: Ai) {
  const out: Record<string, string> = {};
  for (const [k, m] of Object.entries(MODELS)) {
    const isDecision = ["clefFlash", "clef", "d13ultra", "jev"].includes(k);
    const input = isDecision
      ? {
          model: m.split("/").pop(),
          state: { question: "rent in Bushwick" },
          questions: {
            kind: {
              type: "choice",
              instructions: "Is this a data question?",
              criteria: { yes: "yes", no: "no" },
            },
          },
        }
      : m.startsWith("anthropic/")
        ? toAnthropic({
            messages: [{ role: "user", content: "Say ok." }],
            max_completion_tokens: 16,
          })
        : {
            messages: [{ role: "user", content: "Say ok." }],
            max_completion_tokens: 16,
          };
    try {
      const r = await ai.run(
        m as keyof AiModels,
        input as never,
        {
          gateway: {
            id: GATEWAY,
            skipCache: true,
            metadata: { eval: "ask-3-probe" },
          },
        } as never,
      );
      out[m] = `ok ${JSON.stringify(r).slice(0, 160)}`;
    } catch (e) {
      out[m] = `FAILED ${String(e).slice(0, 200)}`;
    }
    console.log(m.padEnd(32), out[m]);
  }
  return out;
}

/** The embedding shortlist through the same gateway, uncached, so a run measures real latency. */
const embedder =
  (ai: Ai): Embed =>
  async (texts) =>
    vectorsOf(
      await ai.run(
        EMBED_MODEL as never,
        { input: texts } as never,
        {
          gateway: {
            id: GATEWAY,
            skipCache: true,
            metadata: { eval: "ask-3" },
          },
        } as never,
      ),
      texts.length,
    );

/** --retrieval: for each case, whether its expected dataset reaches the decision model's list by
 * words alone and with meaning, and how many narrower datasets meaning adds to tier 1 questions.
 * One embedding call per batch of questions: a fraction of a cent. */
async function retrieval(ai: Ai, cat: AskCatalog, cases: Case[]) {
  const embed = embedder(ai);
  const t0 = performance.now();
  const cards = await cardVectors(cat, embed);
  console.log(
    `card vectors: ${cards.ids.length} in ${Math.round(performance.now() - t0)} ms`,
  );
  const qs: Float32Array[] = [];
  for (let i = 0; i < cases.length; i += 96)
    qs.push(
      ...(await embed(cases.slice(i, i + 96).map((c) => queryText(c.q)))).map(
        truncate,
      ),
    );
  const t1 = performance.now();
  await embed([queryText("rats in Bushwick")]);
  console.log(`one query embedding: ${Math.round(performance.now() - t1)} ms`);
  const ids = (e: Case["expect"]) =>
    e?.dataset === undefined ? [] : [e.dataset].flat();
  const rows = cases.map((c, i) => {
    const sims = rank(cards, qs[i]!);
    const want = ids(c.expect);
    const words = shortlist(cat, c.q).list.map((d) => d.id);
    const meaning = shortlist(cat, c.q, sims);
    const top = sims
      .filter(
        ([id]) => meaning.list.some((d) => d.id === id) || !words.includes(id),
      )
      .slice(0, 3)
      .map(([id, s]) => `${id} ${s.toFixed(3)}`);
    return {
      id: c.id,
      group: c.group,
      q: c.q,
      want,
      words: want.some((w) => words.includes(w)),
      meaning: want.some((w) => meaning.list.some((d) => d.id === w)),
      added: meaning.narrow.size,
      top,
    };
  });
  const narrowRows = rows.filter((r) => r.group === "narrow");
  const tier1 = rows.filter((r) => r.group !== "narrow");
  // The sweep: narrow recall against extras added to every other question, per rule. Free: no new calls.
  const all = cases.map((c, i) => ({
    c,
    sims: rank(cards, qs[i]!),
    want: ids(c.expect),
  }));
  for (const min of [0.6, 0.65, 0.7, 0.72, 0.75])
    for (const z of [2, 2.5, 3, 3.5, 4])
      for (const max of [1, 2]) {
        const rule: SimRule = { min, z, max };
        let hit = 0,
          nn = 0,
          extras = 0,
          withExtras = 0;
        for (const { c, sims, want } of all) {
          const m = shortlist(cat, c.q, sims, rule);
          if (c.group === "narrow") {
            nn++;
            if (want.some((w) => m.list.some((d) => d.id === w))) hit++;
          } else {
            const w = shortlist(cat, c.q).narrow.size;
            const add = Math.max(m.narrow.size - w, 0);
            extras += add;
            if (add) withExtras++;
          }
        }
        console.log(
          `sweep min ${min} z ${z} max ${max}: narrow ${hit}/${nn}, others with extras ${withExtras}, extras ${extras}`,
        );
      }
  console.log(
    JSON.stringify(
      {
        rule: SIM_RULE,
        narrow: {
          n: narrowRows.length,
          byWords: narrowRows.filter((r) => r.words).length,
          byMeaning: narrowRows.filter((r) => r.meaning).length,
        },
        others: {
          n: tier1.length,
          lostByMeaning: tier1.filter((r) => r.words && !r.meaning).length,
          withExtras: tier1.filter((r) => r.added > 0).length,
          extras: tier1.reduce((s, r) => s + r.added, 0),
        },
      },
      null,
      1,
    ),
  );
  for (const r of rows)
    if (r.group === "narrow" || r.added > 0)
      console.log(
        `${r.group === "narrow" ? (r.meaning ? "✓" : "✗") : "+" + r.added} ${r.q} → ${r.top.join(", ")}`,
      );
  writeFileSync(
    join(
      OUT,
      `${new Date().toISOString().replace(/[:.]/g, "-")}-retrieval.json`,
    ),
    JSON.stringify(rows, null, 1),
  );
}

interface Row {
  id: string;
  group: string;
  q: string;
  route: string;
  outcome: Outcome;
  grade: Grade;
  ms: number;
  cost: number;
  calls: Call[];
  unsure?: string;
}

async function one(
  ai: Ai,
  cat: AskCatalog,
  p: Pairing,
  c: Case,
  decisions: Map<string, { d: Decision; calls: Call[] }>,
): Promise<Row> {
  const calls: Call[] = [];
  const t = performance.now();
  let outcome: Outcome = { error: "nothing ran" };
  let route = "none";
  let unsure: string | undefined;
  try {
    let d: Decision | undefined;
    if (p.decision) {
      // Pairings that share a decision model share its answers (and its measured time and cost).
      const key = `${p.decision}|${c.id}`;
      let hit = decisions.get(key);
      if (!hit) {
        const dc: Call[] = [];
        const swap: Record<string, string> =
          p.decision === DECISION_MODEL ? {} : { [DECISION_MODEL]: p.decision };
        hit = {
          d: await decide(
            runner(ai, dc, swap),
            cat,
            c.q,
            c.ctx,
            flag("no-embed") ? undefined : embedder(ai),
          ),
          calls: dc,
        };
        decisions.set(key, hit);
      }
      d = hit.d;
      calls.push(...hit.calls);
      unsure = d.unsure;
      if (d.refusal) {
        outcome = { refusal: d.refusal };
        route = "decision";
      } else if (d.spec) {
        const r = compile(cat, d.spec, c.q);
        if (r.ok) {
          outcome = { search: r.search, headline: r.headline };
          route = "decision";
        } else unsure = `compile: ${r.error}`;
      }
    }
    if (route === "none" && p.small) {
      const l = await modelLoop(runner(ai, calls), cat, c.q, c.ctx, p.small);
      route = "model";
      if (l.compiled)
        outcome = { search: l.compiled.search, headline: l.compiled.headline };
      else if (l.refusal) outcome = { refusal: l.refusal };
      else outcome = { error: l.error ?? "no answer" };
    } else if (route === "none")
      outcome = { error: `decision unsure (${unsure})` };
  } catch (e) {
    outcome = { error: String(e).slice(0, 200) };
  }
  // Time: a shared decision counts its own measured time, so every pairing is timed end to end.
  const ms = calls.reduce((s, x) => s + x.ms, 0) || performance.now() - t;
  const cost = calls.reduce((s, x) => s + costOf(x.model, x), 0);
  return {
    id: c.id,
    group: c.group,
    q: c.q,
    route,
    outcome,
    grade: grade(cat, c, outcome),
    ms,
    cost,
    calls,
    unsure,
  };
}

const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : NaN;
};

function summarize(p: Pairing, rows: Row[], cases: Case[]) {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const isRefusal = (r: Row) => !!byId.get(r.id)!.refuse;
  const core = rows.filter((r) => r.group !== "join");
  const answerable = core.filter((r) => !isRefusal(r));
  const refusals = core.filter(isRefusal);
  const share = (xs: Row[]) =>
    xs.length ? xs.filter((r) => r.grade.ok).length / xs.length : NaN;
  const groups = Object.fromEntries(
    [...new Set(rows.map((r) => r.group))].map((g) => [
      g,
      share(rows.filter((r) => r.group === g)),
    ]),
  );
  return {
    pair: p.key,
    label: p.label,
    n: rows.length,
    answerable: share(answerable),
    refusals: share(refusals),
    joins: share(rows.filter((r) => r.group === "join")),
    unbound: rows.filter((r) => r.grade.unboundNumber).length,
    decisionAlone:
      rows.filter((r) => r.route === "decision").length / rows.length,
    errors: rows.filter((r) => "error" in r.outcome).length,
    costPerQ: rows.reduce((s, r) => s + r.cost, 0) / rows.length,
    cost: rows.reduce((s, r) => s + r.cost, 0),
    tokensIn: rows.reduce(
      (s, r) => s + r.calls.reduce((a, c) => a + c.in, 0),
      0,
    ),
    tokensOut: rows.reduce(
      (s, r) => s + r.calls.reduce((a, c) => a + c.out, 0),
      0,
    ),
    p50: pct(
      rows.map((r) => r.ms),
      0.5,
    ),
    p95: pct(
      rows.map((r) => r.ms),
      0.95,
    ),
    p50model: pct(
      rows.filter((r) => r.route === "model").map((r) => r.ms),
      0.5,
    ),
    groups,
  };
}

async function main() {
  const cat = await askCatalog(async (p) =>
    JSON.parse(readFileSync(join(PUB, p), "utf8")),
  );
  console.log(`catalog ${cat.version}: ${cat.datasets.length} datasets`);
  const valid: Case[] = [];
  const skipped: { id: string; why: string[] }[] = [];
  for (const c of CASES) {
    const pr = caseProblems(cat, c);
    if (pr.length) skipped.push({ id: c.id, why: pr });
    else valid.push(c);
  }
  if (skipped.length)
    console.log(
      `skipping ${skipped.length} cases the data cannot pose:`,
      skipped,
    );
  if (flag("check")) return;
  // --regrade out/<run>-A.json: grade a saved run's outcomes against today's cases (no model calls),
  // so runs graded under older cases compare like for like.
  const re = arg("regrade");
  if (re) {
    const rows = JSON.parse(readFileSync(re, "utf8")) as {
      id: string;
      outcome: Outcome;
    }[];
    const byId = new Map(CASES.map((c) => [c.id, c]));
    const groups: Record<string, { n: number; ok: number }> = {};
    const fails: string[] = [];
    for (const r of rows) {
      const c = byId.get(r.id);
      if (!c) continue;
      const g = grade(cat, c, r.outcome);
      const t = (groups[c.group] ??= { n: 0, ok: 0 });
      t.n++;
      if (g.ok) t.ok++;
      else fails.push(`${c.id} ${c.q}: ${g.why.join("; ")}`);
    }
    console.log(
      JSON.stringify(
        {
          groups: Object.fromEntries(
            Object.entries(groups).map(([k, v]) => [k, `${v.ok}/${v.n}`]),
          ),
          fails,
        },
        null,
        2,
      ),
    );
    return;
  }

  const { ai, dispose } = await binding();
  mkdirSync(OUT, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  try {
    if (flag("retrieval")) return await retrieval(ai, cat, valid);
    const probed = await probe(ai);
    if (flag("probe")) return;
    const reach = (m?: string) => !m || probed[m]?.startsWith("ok");
    const want = (arg("pairs") ?? "A,D,F").split(",");
    const pairs = PAIRS.filter(
      (p) => want.includes("all") || want.includes(p.key),
    );
    const limit = Number(arg("limit") ?? valid.length);
    const budget = Number(arg("budget") ?? 3);
    // --group join: only one group's cases, for a quick look at one kind of question.
    const groups = arg("group")?.split(",");
    const cases = valid
      .filter((c) => !groups || groups.includes(c.group))
      .slice(0, limit);
    const decisions = new Map<string, { d: Decision; calls: Call[] }>();
    const summaries: unknown[] = [];
    for (const p of pairs) {
      if (!reach(p.decision) || !reach(p.small)) {
        summaries.push({
          pair: p.key,
          label: p.label,
          untested: `model not reachable: ${[p.decision, p.small].filter((m) => m && !reach(m)).join(", ")}`,
        });
        continue;
      }
      const rows: Row[] = [];
      for (const c of cases) {
        if (spent > budget) {
          console.log(`budget $${budget} reached; stopping`);
          break;
        }
        const r = await one(ai, cat, p, c, decisions);
        rows.push(r);
        process.stdout.write(
          `${p.key} ${r.id} ${r.grade.ok ? "✓" : "✗"} ${r.route} ${Math.round(r.ms)}ms ${r.grade.why.join("; ")}\n`,
        );
      }
      writeFileSync(
        join(OUT, `${stamp}-${p.key}.json`),
        JSON.stringify(rows, null, 1),
      );
      const s = summarize(p, rows, cases);
      summaries.push(s);
      console.log(JSON.stringify(s));
    }
    writeFileSync(
      join(OUT, `${stamp}-summary.json`),
      JSON.stringify(
        {
          catalog: cat.version,
          cases: cases.length,
          skipped,
          probed,
          summaries,
          spentEstimate: spent,
        },
        null,
        1,
      ),
    );
    console.log(
      `\nwrote ${join(OUT, `${stamp}-summary.json`)}; estimated spend $${spent.toFixed(4)} (the AI Gateway log is the real bill)`,
    );
  } finally {
    await dispose();
  }
}

await main();
