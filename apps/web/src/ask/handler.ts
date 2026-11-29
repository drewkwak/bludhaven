// POST /api/v1/ask. Order of work, cheapest first: answer cache, spend reservation, the decision
// model, then the small model only if needed. Every path ends in the same AskAnswer shape, and every
// failure (cap reached, model down, nothing matched) still answers with the closest datasets.
import { env } from "cloudflare:workers";
import { ASK_MAX_CHARS, type AskAnswer, type AskRequest, type Problem } from "@bludhaven/schema";
import { serverPubFetch } from "../lib/pub.server";
import { askCatalog, findDatasets, type AskCatalog } from "./catalog";
import { compile } from "./compile";
import { decide, DECISION_MODEL, type RunAI } from "./decide";
import { costOf, PRICES } from "./budget";
import { deepLoop, modelLoop, SMALL_MODEL } from "./loop";
import type { AskLedger } from "./ledger";

interface AskEnv {
  AI?: Ai;
  AI_GATEWAY?: string;
  ASK_LEDGER?: DurableObjectNamespace<AskLedger>;
  ASK_MODEL?: string;
}

const problem = (status: number, title: string, detail?: string) =>
  Response.json({ type: "about:blank", title, status, detail } satisfies Problem, { status, headers: { "content-type": "application/problem+json" } });

const REFUSAL_TEXT: Record<string, string> = {
  no_data: "None of our datasets covers that yet.",
  private_person: "Ask covers places, not people, so it can't answer questions about a specific person.",
  advice: "Ask shows public data and doesn't make predictions or give advice, but the datasets below may help.",
  outside_nyc: "Ask only covers New York City.",
  not_data: "Ask answers questions about New York City's public data.",
};

/** Bump when the decision or compile logic changes, so cached answers from the old logic retire. */
const LOGIC = "10";

const norm = (q: string) => q.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function suggestions(cat: AskCatalog, q: string): string[] {
  return findDatasets(cat, q, 3).map((d) => `Show ${d.noun} on the map (${d.name})`);
}

export async function handleAsk(req: Request): Promise<Response> {
  const t0 = Date.now();
  const e = env as unknown as AskEnv;
  let body: AskRequest;
  try { body = (await req.json()) as AskRequest; } catch { return problem(400, "Body must be JSON"); }
  const q = typeof body.q === "string" ? body.q.trim() : "";
  if (!q || q.length > ASK_MAX_CHARS) return problem(400, `A question is 1 to ${ASK_MAX_CHARS} characters`);
  const previous = body.context ? new URLSearchParams(Object.entries(body.context).map(([k, v]) => [k, String(v)])).toString().slice(0, 400) : undefined;

  const cat = await askCatalog(async (p) => (await serverPubFetch(p)).json());
  const ledger = e.ASK_LEDGER?.get(e.ASK_LEDGER.idFromName("global"));
  const deep = body.deep === true;
  const key = `${LOGIC}|${deep ? "deep|" : ""}${cat.version}|${previous ?? ""}|${norm(q)}`;
  const hit = await ledger?.cached(key);
  if (hit) {
    const a = JSON.parse(hit) as AskAnswer;
    return Response.json({ ...a, how: { ...a.how, route: "cache", cost: 0, ms: Date.now() - t0 } });
  }

  const fallback = (message: string, route: AskAnswer["how"]["route"] = "fallback"): AskAnswer => ({
    search: {}, headline: "", assumptions: [], followups: suggestions(cat, q), message, how: { route, models: [], cost: 0, ms: Date.now() - t0 },
  });
  if (!e.AI || !ledger) return Response.json(fallback("Ask isn't set up on this server. Try a neighborhood, a dataset or a year."));

  const sid = /(?:^|;\s*)bh_s=([a-f0-9-]{36})/.exec(req.headers.get("cookie") ?? "")?.[1] ?? crypto.randomUUID();
  const ip = req.headers.get("cf-connecting-ip")?.replace(/^([0-9a-f]*:[0-9a-f]*:[0-9a-f]*:[0-9a-f]*):.*$/i, "$1::/64") ?? "local";
  const headers = { "set-cookie": `bh_s=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400; Secure` };
  const seat = await ledger.reserve(sid, ip);
  if (!seat.ok) {
    const why = seat.reason === "month" ? "Ask has used this month's budget" : seat.reason === "day" ? "Ask has used today's budget" : "You've asked a lot today";
    return Response.json(fallback(`${why}, so it is showing matching datasets instead. Typed questions still work.`), { headers });
  }

  const models: string[] = [];
  let cost = 0;
  const run: RunAI = async (model, input) => {
    models.push(model);
    return e.AI!.run(model as keyof AiModels, input as never, { gateway: { id: e.AI_GATEWAY || "default" } } as never);
  };
  let answer: AskAnswer;
  if (deep) {
    try {
      const small = e.ASK_MODEL && PRICES[e.ASK_MODEL] ? e.ASK_MODEL : SMALL_MODEL;
      const l = await deepLoop(run, cat, q, small);
      for (const u of l.calls) cost += costOf(small, u);
      const how = { route: "model" as const, models: [...models], cost, ms: Date.now() - t0, steps: l.trace };
      if (l.report) {
        const first = l.report.sections[0]!.compiled;
        answer = { search: first.search, headline: first.headline, assumptions: first.assumptions, followups: [], how,
          report: { title: l.report.title, sections: l.report.sections.map((x) => ({ title: x.title, search: x.compiled.search, headline: x.compiled.headline })) } };
      } else if (l.refusal) answer = { ...fallback(l.message ?? REFUSAL_TEXT[l.refusal]!), refusal: l.refusal, how };
      else answer = { ...fallback("The analysis couldn't be put together from our data. These datasets come closest."), how };
    } catch (err) {
      console.error("ask deep failed", String(err));
      answer = { ...fallback("Deep analysis is unavailable right now."), how: { route: "fallback", models, cost, ms: Date.now() - t0 } };
    }
    await ledger.settle(seat.id!, cost);
    if (answer.how.route !== "fallback") await ledger.store(key, JSON.stringify(answer));
    return Response.json(answer, { headers });
  }
  try {
    const d = await decide(run, cat, q, previous);
    cost += costOf(DECISION_MODEL, d.usage);
    if (d.unsure) console.log("ask: decision unsure,", d.unsure);
    if ((env as { ASK_DEBUG?: string }).ASK_DEBUG) console.log("ask: decision", JSON.stringify((d.raw as { answers?: unknown })?.answers));
    let steps = [...d.trace];
    const how = () => ({ models: [...models], cost, ms: Date.now() - t0, steps });
    if (d.refusal) {
      answer = { ...fallback(REFUSAL_TEXT[d.refusal]!), refusal: d.refusal, how: { route: "decision", ...how() } };
    } else {
      const c = d.spec ? compile(cat, d.spec, q) : undefined;
      if (c?.ok) answer = { search: c.search, headline: c.headline, assumptions: c.assumptions, followups: c.followups, how: { route: "decision", ...how() } };
      else {
        const small = e.ASK_MODEL && PRICES[e.ASK_MODEL] ? e.ASK_MODEL : SMALL_MODEL;
        const l = await modelLoop(run, cat, q, previous, small);
        if (l.error) console.log("ask: model loop,", l.error);
        steps = [...steps, ...(l.trace ?? [])];
        for (const u of l.calls) cost += costOf(small, u);
        if (l.compiled) answer = { ...l.compiled, ...(l.message ? { message: l.message } : {}), how: { route: "model", ...how() } };
        else if (l.refusal) answer = { ...fallback(l.message ?? REFUSAL_TEXT[l.refusal]!), refusal: l.refusal, how: { route: "model", ...how() } };
        else answer = { ...fallback("I couldn't match that to our data. These datasets come closest."), how: { route: "model", ...how() } };
      }
    }
  } catch (err) {
    console.error("ask failed", String(err));
    answer = { ...fallback("Ask is unavailable right now. These datasets match your words."), how: { route: "fallback", models, cost, ms: Date.now() - t0 } };
  }
  await ledger.settle(seat.id!, cost);
  if (answer.how.route !== "fallback") await ledger.store(key, JSON.stringify(answer));
  return Response.json(answer, { headers });
}

export async function askStatus(): Promise<Response> {
  const e = env as unknown as AskEnv;
  const ledger = e.ASK_LEDGER?.get(e.ASK_LEDGER.idFromName("global"));
  return Response.json(ledger ? await ledger.status() : { month: 0, today: 0, questions: 0, cap: 0 });
}
