// Spike Ask-3 runner: the 170 cases on each decision-model / small-model pairing, through the same
// decide() and modelLoop() the Ask Worker runs, with the real Workers AI binding and AI Gateway.
//
//   bun apps/web/evals/ask/run.ts --probe                     check which model ids answer (a few tokens each)
//   bun apps/web/evals/ask/run.ts --pairs A,D --limit 10      a quick look
//   bun apps/web/evals/ask/run.ts --pairs all --budget 3      the full spike, stops before $3
//
// Needs the built data in DATA_DIR/bucket/pub (bun pipeline all) and Cloudflare credentials that
// Wrangler can use (wrangler login, or CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID). The gateway id
// comes from AI_GATEWAY (default "bludhaven"). Results go to apps/web/evals/ask/out/ (gitignored).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { askCatalog, type AskCatalog } from "../../src/ask/catalog";
import { compile } from "../../src/ask/compile";
import { decide, DECISION_MODEL, type Decision, type RunAI } from "../../src/ask/decide";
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
  haiku: "anthropic/claude-haiku-5-5",
  glm: "@cf/zai-org/glm-4.7-flash",
};

/** US dollars per million tokens, for models budget.ts does not price yet. Check each against its model page. */
const EXTRA_PRICES: Record<string, { in: number; cached?: number; out: number }> = {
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

interface Pairing { key: string; label: string; decision?: string; small?: string }
const PAIRS: Pairing[] = [
  { key: "A", label: "Clef-flash → Muse Ember (shipped)", decision: MODELS.clefFlash, small: MODELS.muse },
  { key: "B", label: "Clef-flash → Haiku 5.5", decision: MODELS.clefFlash, small: MODELS.haiku },
  { key: "C", label: "Clef → Muse Ember", decision: MODELS.clef, small: MODELS.muse },
  { key: "D", label: "Muse Ember alone", small: MODELS.muse },
  { key: "E", label: "Clef-flash → GLM 4.7 Flash", decision: MODELS.clefFlash, small: MODELS.glm },
  { key: "F", label: "Clef-flash alone (unsure = no answer)", decision: MODELS.clefFlash },
];

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const flag = (name: string) => process.argv.includes(`--${name}`);
const ROOT = join(import.meta.dir, "../../../..");
const PUB = join(ROOT, process.env.DATA_DIR || ".data", "bucket/pub");
const OUT = join(import.meta.dir, "out");
const GATEWAY = process.env.AI_GATEWAY || "bludhaven";

async function binding(): Promise<{ ai: Ai; dispose: () => Promise<void> }> {
  const { getPlatformProxy } = await import("wrangler");
  const configPath = ["apps/web/wrangler.local.jsonc", "apps/web/wrangler.jsonc"].map((p) => join(ROOT, p)).find((p) => { try { readFileSync(p); return true; } catch { return false; } })!;
  const proxy = await getPlatformProxy<{ AI: Ai }>({ configPath, remoteBindings: true } as never);
  return { ai: proxy.env.AI, dispose: proxy.dispose };
}

interface Call { model: string; ms: number; in: number; cached: number; out: number }

/** Every model call actually made, in US dollars (shared decisions count once). */
let spent = 0;

function runner(ai: Ai, calls: Call[], swap: Record<string, string> = {}): RunAI {
  return async (model, input) => {
    const m = swap[model] ?? model;
    const body = m !== model && input.model === "clef-flash" ? { ...input, model: m.split("/").pop() } : input;
    const t = performance.now();
    const r = await ai.run(m as keyof AiModels, body as never, { gateway: { id: GATEWAY, skipCache: true, metadata: { eval: "ask-3" } } } as never);
    const u = ((r ?? {}) as { usage?: Record<string, number | { cached_tokens?: number }> }).usage ?? {};
    const num = (k: string) => (typeof u[k] === "number" ? (u[k] as number) : 0);
    const call: Call = { model: m, ms: performance.now() - t, in: num("input_tokens") || num("prompt_tokens"), cached: (u.prompt_tokens_details as { cached_tokens?: number } | undefined)?.cached_tokens ?? 0, out: num("output_tokens") || num("completion_tokens") };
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
      ? { model: m.split("/").pop(), state: { question: "rent in Bushwick" }, questions: { kind: { type: "choice", instructions: "Is this a data question?", criteria: { yes: "yes", no: "no" } } } }
      : { messages: [{ role: "user", content: "Say ok." }], max_completion_tokens: 8 };
    try {
      const r = await ai.run(m as keyof AiModels, input as never, { gateway: { id: GATEWAY, skipCache: true, metadata: { eval: "ask-3-probe" } } } as never);
      out[m] = `ok ${JSON.stringify(r).slice(0, 160)}`;
    } catch (e) {
      out[m] = `FAILED ${String(e).slice(0, 200)}`;
    }
    console.log(m.padEnd(32), out[m]);
  }
  return out;
}

interface Row { id: string; group: string; q: string; route: string; outcome: Outcome; grade: Grade; ms: number; cost: number; calls: Call[]; unsure?: string }

async function one(ai: Ai, cat: AskCatalog, p: Pairing, c: Case, decisions: Map<string, { d: Decision; calls: Call[] }>): Promise<Row> {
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
        const swap: Record<string, string> = p.decision === DECISION_MODEL ? {} : { [DECISION_MODEL]: p.decision };
        hit = { d: await decide(runner(ai, dc, swap), cat, c.q, c.ctx), calls: dc };
        decisions.set(key, hit);
      }
      d = hit.d;
      calls.push(...hit.calls);
      unsure = d.unsure;
      if (d.refusal) { outcome = { refusal: d.refusal }; route = "decision"; }
      else if (d.spec) {
        const r = compile(cat, d.spec, c.q);
        if (r.ok) { outcome = { search: r.search, headline: r.headline }; route = "decision"; }
        else unsure = `compile: ${r.error}`;
      }
    }
    if (route === "none" && p.small) {
      const l = await modelLoop(runner(ai, calls), cat, c.q, c.ctx, p.small);
      route = "model";
      if (l.compiled) outcome = { search: l.compiled.search, headline: l.compiled.headline };
      else if (l.refusal) outcome = { refusal: l.refusal };
      else outcome = { error: l.error ?? "no answer" };
    } else if (route === "none") outcome = { error: `decision unsure (${unsure})` };
  } catch (e) {
    outcome = { error: String(e).slice(0, 200) };
  }
  // Time: a shared decision counts its own measured time, so every pairing is timed end to end.
  const ms = calls.reduce((s, x) => s + x.ms, 0) || performance.now() - t;
  const cost = calls.reduce((s, x) => s + costOf(x.model, x), 0);
  return { id: c.id, group: c.group, q: c.q, route, outcome, grade: grade(cat, c, outcome), ms, cost, calls, unsure };
}

const pct = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : NaN; };

function summarize(p: Pairing, rows: Row[], cases: Case[]) {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const isRefusal = (r: Row) => !!byId.get(r.id)!.refuse;
  const core = rows.filter((r) => r.group !== "join");
  const answerable = core.filter((r) => !isRefusal(r));
  const refusals = core.filter(isRefusal);
  const share = (xs: Row[]) => (xs.length ? xs.filter((r) => r.grade.ok).length / xs.length : NaN);
  const groups = Object.fromEntries([...new Set(rows.map((r) => r.group))].map((g) => [g, share(rows.filter((r) => r.group === g))]));
  return {
    pair: p.key, label: p.label, n: rows.length,
    answerable: share(answerable), refusals: share(refusals), joins: share(rows.filter((r) => r.group === "join")),
    unbound: rows.filter((r) => r.grade.unboundNumber).length,
    decisionAlone: rows.filter((r) => r.route === "decision").length / rows.length,
    errors: rows.filter((r) => "error" in r.outcome).length,
    costPerQ: rows.reduce((s, r) => s + r.cost, 0) / rows.length, cost: rows.reduce((s, r) => s + r.cost, 0),
    tokensIn: rows.reduce((s, r) => s + r.calls.reduce((a, c) => a + c.in, 0), 0), tokensOut: rows.reduce((s, r) => s + r.calls.reduce((a, c) => a + c.out, 0), 0),
    p50: pct(rows.map((r) => r.ms), 0.5), p95: pct(rows.map((r) => r.ms), 0.95),
    p50model: pct(rows.filter((r) => r.route === "model").map((r) => r.ms), 0.5), groups,
  };
}

async function main() {
  const cat = await askCatalog(async (p) => JSON.parse(readFileSync(join(PUB, p), "utf8")));
  console.log(`catalog ${cat.version}: ${cat.datasets.length} datasets`);
  const valid: Case[] = [];
  const skipped: { id: string; why: string[] }[] = [];
  for (const c of CASES) { const pr = caseProblems(cat, c); if (pr.length) skipped.push({ id: c.id, why: pr }); else valid.push(c); }
  if (skipped.length) console.log(`skipping ${skipped.length} cases the data cannot pose:`, skipped);
  if (flag("check")) return;

  const { ai, dispose } = await binding();
  mkdirSync(OUT, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  try {
    const probed = await probe(ai);
    if (flag("probe")) return;
    const reach = (m?: string) => !m || probed[m]?.startsWith("ok");
    const want = (arg("pairs") ?? "A,D,F").split(",");
    const pairs = PAIRS.filter((p) => want.includes("all") || want.includes(p.key));
    const limit = Number(arg("limit") ?? valid.length);
    const budget = Number(arg("budget") ?? 3);
    const cases = valid.slice(0, limit);
    const decisions = new Map<string, { d: Decision; calls: Call[] }>();
    const summaries: unknown[] = [];
    for (const p of pairs) {
      if (!reach(p.decision) || !reach(p.small)) { summaries.push({ pair: p.key, label: p.label, untested: `model not reachable: ${[p.decision, p.small].filter((m) => m && !reach(m)).join(", ")}` }); continue; }
      const rows: Row[] = [];
      for (const c of cases) {
        if (spent > budget) { console.log(`budget $${budget} reached; stopping`); break; }
        const r = await one(ai, cat, p, c, decisions);
        rows.push(r);
        process.stdout.write(`${p.key} ${r.id} ${r.grade.ok ? "✓" : "✗"} ${r.route} ${Math.round(r.ms)}ms ${r.grade.why.join("; ")}\n`);
      }
      writeFileSync(join(OUT, `${stamp}-${p.key}.json`), JSON.stringify(rows, null, 1));
      const s = summarize(p, rows, cases);
      summaries.push(s);
      console.log(JSON.stringify(s));
    }
    writeFileSync(join(OUT, `${stamp}-summary.json`), JSON.stringify({ catalog: cat.version, cases: cases.length, skipped, probed, summaries, spentEstimate: spent }, null, 1));
    console.log(`\nwrote ${join(OUT, `${stamp}-summary.json`)}; estimated spend $${spent.toFixed(4)} (the AI Gateway log is the real bill)`);
  } finally {
    await dispose();
  }
}

await main();
